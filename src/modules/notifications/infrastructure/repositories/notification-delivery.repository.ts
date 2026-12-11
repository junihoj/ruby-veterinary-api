import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../../generated/prisma/client';
import { PrismaService } from '../../../../prisma/prisma.service';
import type { TemplateContext, TemplateId } from '../../templates/contexts';
import type {
  ListNotificationDeliveriesInput,
  NotificationCorrelation,
} from '../../application/dto/notification.dto';

export interface CreateDeliveryInput {
  templateId: TemplateId;
  toAddress: string;
  subject: string;
  context: TemplateContext;
  eventId?: string;
  correlation?: NotificationCorrelation;
  status?: 'queued' | 'failed' | 'suppressed';
  lastError?: string;
  /** Terminal failures set a future retry time so the sweeper leaves them alone. */
  nextAttemptAt?: Date;
}

export interface ClaimedDelivery {
  id: string;
  templateId: string;
  toAddress: string;
  subject: string;
  status: string;
  attempts: number;
  nextAttemptAt: Date;
  providerMessageId: string | null;
  lastError: string | null;
  correlationType: string | null;
  correlationId: string | null;
  eventId: string | null;
  contextJson: unknown;
  createdAt: Date;
  sentAt: Date | null;
}

const deliverySelect = {
  id: true,
  templateId: true,
  toAddress: true,
  subject: true,
  status: true,
  attempts: true,
  nextAttemptAt: true,
  providerMessageId: true,
  lastError: true,
  correlationType: true,
  correlationId: true,
  eventId: true,
  contextJson: true,
  createdAt: true,
  sentAt: true,
} satisfies Prisma.NotificationDeliverySelect;

@Injectable()
export class NotificationDeliveryRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findByEventKey(
    eventId: string,
    templateId: TemplateId,
    toAddress: string,
  ): Promise<ClaimedDelivery | null> {
    return this.prisma.notificationDelivery.findUnique({
      where: {
        eventId_templateId_toAddress: {
          eventId,
          templateId,
          toAddress: toAddress.toLowerCase(),
        },
      },
      select: deliverySelect,
    });
  }

  async create(input: CreateDeliveryInput): Promise<ClaimedDelivery> {
    return this.prisma.notificationDelivery.create({
      data: {
        templateId: input.templateId,
        toAddress: input.toAddress.toLowerCase(),
        subject: input.subject,
        status: input.status ?? 'queued',
        attempts: 0,
        nextAttemptAt: input.nextAttemptAt ?? new Date(),
        contextJson: JSON.parse(
          JSON.stringify(input.context),
        ) as Prisma.InputJsonValue,
        ...(input.eventId ? { eventId: input.eventId } : {}),
        ...(input.correlation
          ? {
              correlationType: input.correlation.type,
              correlationId: input.correlation.id,
            }
          : {}),
        ...(input.lastError ? { lastError: input.lastError } : {}),
      },
      select: deliverySelect,
    });
  }

  async findById(id: string): Promise<ClaimedDelivery | null> {
    return this.prisma.notificationDelivery.findUnique({
      where: { id },
      select: deliverySelect,
    });
  }

  /**
   * Atomically claims a due delivery. The lease is written into next_attempt_at
   * so a process that dies mid-send leaves the row reclaimable.
   */
  async claim(
    id: string,
    leaseSeconds: number,
  ): Promise<ClaimedDelivery | null> {
    const rows = await this.prisma.$queryRaw<ClaimedDelivery[]>`
      UPDATE notifications.deliveries
      SET status = 'sending',
          attempts = attempts + 1,
          next_attempt_at = now() + (${leaseSeconds} * interval '1 second')
      WHERE id = ${id}::uuid
        AND status IN ('queued', 'failed')
        AND next_attempt_at <= now()
      RETURNING
        id,
        template_id AS "templateId",
        to_address AS "toAddress",
        subject,
        status,
        attempts,
        next_attempt_at AS "nextAttemptAt",
        provider_message_id AS "providerMessageId",
        last_error AS "lastError",
        correlation_type AS "correlationType",
        correlation_id AS "correlationId",
        event_id AS "eventId",
        context_json AS "contextJson",
        created_at AS "createdAt",
        sent_at AS "sentAt"
    `;
    return rows[0] ?? null;
  }

  async markSent(
    id: string,
    attempts: number,
    providerMessageId: string,
    sentAt: Date,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const db = tx ?? this.prisma;
    await db.notificationDelivery.update({
      where: { id },
      data: {
        status: 'sent',
        attempts,
        providerMessageId,
        sentAt,
        lastError: null,
      },
    });
  }

  async markFailed(
    id: string,
    attempts: number,
    nextAttemptAt: Date,
    lastError: string,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const db = tx ?? this.prisma;
    await db.notificationDelivery.update({
      where: { id },
      data: {
        status: 'failed',
        attempts,
        nextAttemptAt,
        lastError: lastError.slice(0, 4000),
      },
    });
  }

  async markDead(
    id: string,
    attempts: number,
    lastError: string,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const db = tx ?? this.prisma;
    await db.notificationDelivery.update({
      where: { id },
      data: {
        status: 'dead',
        attempts,
        lastError: lastError.slice(0, 4000),
      },
    });
  }

  async markSuppressed(
    id: string,
    reason: string,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const db = tx ?? this.prisma;
    await db.notificationDelivery.update({
      where: { id },
      data: {
        status: 'suppressed',
        lastError: reason.slice(0, 4000),
      },
    });
  }

  async retry(id: string): Promise<ClaimedDelivery | null> {
    const existing = await this.findById(id);
    if (!existing) return null;
    if (!['failed', 'dead', 'suppressed'].includes(existing.status)) {
      return existing;
    }
    return this.prisma.notificationDelivery.update({
      where: { id },
      data: {
        status: 'queued',
        attempts: 0,
        nextAttemptAt: new Date(),
        lastError: null,
        providerMessageId: null,
        sentAt: null,
      },
      select: deliverySelect,
    });
  }

  async list(
    input: ListNotificationDeliveriesInput,
  ): Promise<{ rows: ClaimedDelivery[]; nextCursor: string | null }> {
    const where: Prisma.NotificationDeliveryWhereInput = {
      ...(input.status ? { status: input.status } : {}),
      ...(input.templateId ? { templateId: input.templateId } : {}),
      ...(input.correlationType
        ? { correlationType: input.correlationType }
        : {}),
      ...(input.correlationId ? { correlationId: input.correlationId } : {}),
      ...(input.createdFrom || input.createdTo
        ? {
            createdAt: {
              ...(input.createdFrom ? { gte: input.createdFrom } : {}),
              ...(input.createdTo ? { lte: input.createdTo } : {}),
            },
          }
        : {}),
    };
    const rows = await this.prisma.notificationDelivery.findMany({
      where,
      select: deliverySelect,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: input.limit + 1,
      ...(input.cursor ? { cursor: { id: input.cursor }, skip: 1 } : {}),
    });
    const hasMore = rows.length > input.limit;
    const page = hasMore ? rows.slice(0, input.limit) : rows;
    return {
      rows: page,
      nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null,
    };
  }

  /** Dashboard: failed/dead deliveries created since the cutoff. */
  async countFailuresSince(since: Date): Promise<number> {
    return this.prisma.notificationDelivery.count({
      where: {
        status: { in: ['failed', 'dead'] },
        createdAt: { gte: since },
      },
    });
  }

  async findDueIds(now: Date, limit: number): Promise<string[]> {
    const rows = await this.prisma.notificationDelivery.findMany({
      where: {
        status: { in: ['queued', 'failed'] },
        nextAttemptAt: { lte: now },
      },
      select: { id: true },
      orderBy: { nextAttemptAt: 'asc' },
      take: limit,
    });
    return rows.map((row) => row.id);
  }

  async recoverStale(now: Date): Promise<string[]> {
    const rows = await this.prisma.$queryRaw<Array<{ id: string }>>`
      UPDATE notifications.deliveries
      SET status = 'failed',
          next_attempt_at = ${now},
          last_error = 'Delivery lease expired.'
      WHERE status = 'sending'
        AND next_attempt_at <= ${now}
      RETURNING id
    `;
    return rows.map((row) => row.id);
  }
}
