import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../../generated/prisma/client';
import { PrismaService } from '../../../../prisma/prisma.service';
import type {
  AlertSeverity,
  ListAlertsInput,
  RaiseAlertInput,
} from '../../application/alert.types';
import { escalateSeverity } from '../../application/alert.types';

type Db = PrismaService | Prisma.TransactionClient;

const OPEN_STATUSES = ['open', 'acknowledged'];

function toJson(
  payload: Record<string, unknown> | undefined,
): Prisma.InputJsonValue | undefined {
  return payload as Prisma.InputJsonValue | undefined;
}

/**
 * operations.alerts persistence. The partial unique index on open/acknowledged
 * dedupe keys is migration-managed; this repository implements the
 * update-or-insert path and tolerates a concurrent insert losing the race.
 */
@Injectable()
export class AlertRepository {
  constructor(private readonly prisma: PrismaService) {}

  private db(tx?: Prisma.TransactionClient): Db {
    return tx ?? this.prisma;
  }

  findOpenByDedupeKey(dedupeKey: string, tx?: Prisma.TransactionClient) {
    return this.db(tx).alert.findFirst({
      where: { dedupeKey, status: { in: OPEN_STATUSES } },
    });
  }

  create(input: RaiseAlertInput, now: Date, tx?: Prisma.TransactionClient) {
    return this.db(tx).alert.create({
      data: {
        type: input.type,
        severity: input.severity,
        status: 'open',
        title: input.title,
        summary: input.summary,
        sourceType: input.sourceType,
        sourceId: input.sourceId,
        dedupeKey: input.dedupeKey,
        payload: toJson(input.payload),
        repeatCount: 0,
        firstSeenAt: now,
        lastSeenAt: now,
      },
    });
  }

  async repeat(
    id: string,
    input: RaiseAlertInput,
    currentSeverity: string,
    now: Date,
    tx?: Prisma.TransactionClient,
  ) {
    return this.db(tx).alert.update({
      where: { id },
      data: {
        repeatCount: { increment: 1 },
        lastSeenAt: now,
        summary: input.summary,
        severity: escalateSeverity(currentSeverity, input.severity),
        ...(input.payload !== undefined
          ? { payload: toJson(input.payload) }
          : {}),
      },
    });
  }

  findById(id: string, tx?: Prisma.TransactionClient) {
    return this.db(tx).alert.findUnique({ where: { id } });
  }

  async list(input: ListAlertsInput) {
    const where: Prisma.AlertWhereInput = {
      ...(input.status ? { status: input.status } : {}),
      ...(input.type ? { type: input.type } : {}),
      ...(input.severity ? { severity: input.severity } : {}),
      ...(input.from || input.to
        ? {
            createdAt: {
              ...(input.from ? { gte: input.from } : {}),
              ...(input.to ? { lte: input.to } : {}),
            },
          }
        : {}),
    };
    return this.prisma.alert.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: input.limit + 1,
      ...(input.cursor ? { cursor: { id: input.cursor }, skip: 1 } : {}),
    });
  }

  /** open → acknowledged; false when the row was not open. */
  async markAcknowledged(
    id: string,
    actorUserId: string,
    now: Date,
  ): Promise<boolean> {
    const result = await this.prisma.alert.updateMany({
      where: { id, status: 'open' },
      data: {
        status: 'acknowledged',
        acknowledgedBy: actorUserId,
        acknowledgedAt: now,
      },
    });
    return result.count === 1;
  }

  /** open/acknowledged → resolved; false when the row was already resolved. */
  async markResolved(
    id: string,
    actorUserId: string,
    now: Date,
  ): Promise<boolean> {
    const result = await this.prisma.alert.updateMany({
      where: { id, status: { in: OPEN_STATUSES } },
      data: {
        status: 'resolved',
        resolvedBy: actorUserId,
        resolvedAt: now,
      },
    });
    return result.count === 1;
  }

  countsBySeverity(): Promise<Array<{ severity: string; count: number }>> {
    return this.prisma.alert
      .groupBy({
        by: ['severity'],
        where: { status: 'open' },
        _count: { _all: true },
      })
      .then((rows) =>
        rows.map((row) => ({
          severity: row.severity,
          count: row._count._all,
        })),
      );
  }

  static severityOf(value: string): AlertSeverity {
    return value === 'critical' || value === 'warning' ? value : 'info';
  }
}
