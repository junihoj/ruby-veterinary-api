import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { PrefixedId } from '../../../shared/kernel/domain/prefixed-id';
import { IntegrationEventPublisher } from '../../../shared/integration/integration-event-publisher';
import { AlertRaised } from '../../notifications/application/events/alert-raised.event';
import {
  type AlertDto,
  type AlertPageDto,
  type ListAlertsInput,
  type RaiseAlertInput,
  type RaiseAlertResult,
} from './alert.types';
import { AlertRepository } from '../infrastructure/repositories/alert.repository';

type AlertRow = Awaited<ReturnType<AlertRepository['findById']>>;

@Injectable()
export class AlertService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly alerts: AlertRepository,
    private readonly events: IntegrationEventPublisher,
  ) {}

  /**
   * One write path for alert state: dedupe-aware create or repeat, with the
   * persisted row and its `AlertRaised` outbox event committing together.
   */
  async raise(input: RaiseAlertInput): Promise<RaiseAlertResult> {
    const now = new Date();
    const result = await this.prisma.$transaction(async (tx) => {
      const existing = await this.alerts.findOpenByDedupeKey(
        input.dedupeKey,
        tx,
      );

      if (existing) {
        const row = await this.alerts.repeat(
          existing.id,
          input,
          existing.severity,
          now,
          tx,
        );
        return { row, repeated: true };
      }

      let row: NonNullable<AlertRow>;
      try {
        row = await this.alerts.create(input, now, tx);
      } catch (error) {
        // A concurrent producer won the partial unique index race; treat the
        // losing caller as a repeat instead of surfacing a 500.
        if (!isUniqueViolation(error)) throw error;
        const winner = await this.alerts.findOpenByDedupeKey(
          input.dedupeKey,
          tx,
        );
        if (!winner) throw error;
        row = await this.alerts.repeat(
          winner.id,
          input,
          winner.severity,
          now,
          tx,
        );
        return { row, repeated: true };
      }

      await this.events.publish(
        new AlertRaised(
          {
            alertId: PrefixedId.format('alert', row.id),
            type: row.type,
            severity: row.severity as RaiseAlertInput['severity'],
            sourceType: row.sourceType,
            sourceId: row.sourceId,
            title: row.title,
            summary: row.summary,
            source: 'operations',
          },
          { aggregateType: 'Alert', aggregateId: row.id },
        ),
        tx,
      );
      return { row, repeated: false };
    });

    return {
      alert: this.toDto(result.row),
      repeated: result.repeated,
    };
  }

  async list(input: ListAlertsInput): Promise<AlertPageDto> {
    const rows = await this.alerts.list(input);
    const hasMore = rows.length > input.limit;
    const page = hasMore ? rows.slice(0, input.limit) : rows;
    const last = page[page.length - 1];
    return {
      data: page.map((row) => this.toDto(row)),
      nextCursor: hasMore && last ? PrefixedId.format('alert', last.id) : null,
      hasMore,
    };
  }

  async get(id: string): Promise<AlertDto> {
    const row = await this.alerts.findById(id);
    if (!row) throw notFound();
    return this.toDto(row);
  }

  async acknowledge(id: string, actorUserId: string): Promise<AlertDto> {
    const row = await this.alerts.findById(id);
    if (!row) throw notFound();
    if (row.status === 'resolved') throw alreadyResolved();

    const changed = await this.alerts.markAcknowledged(
      id,
      actorUserId,
      new Date(),
    );
    if (!changed) {
      // Idempotent repeat, or a concurrent resolve won the race.
      const current = await this.alerts.findById(id);
      if (!current) throw notFound();
      if (current.status === 'resolved') throw alreadyResolved();
      return this.toDto(current);
    }
    return this.get(id);
  }

  async resolve(id: string, actorUserId: string): Promise<AlertDto> {
    const row = await this.alerts.findById(id);
    if (!row) throw notFound();
    if (row.status === 'resolved') return this.toDto(row);

    const changed = await this.alerts.markResolved(id, actorUserId, new Date());
    if (!changed) {
      const current = await this.alerts.findById(id);
      if (!current) throw notFound();
      return this.toDto(current);
    }
    return this.get(id);
  }

  async countOpenBySeverity(): Promise<Record<string, number>> {
    const counts = await this.alerts.countsBySeverity();
    const result: Record<string, number> = {
      info: 0,
      warning: 0,
      critical: 0,
    };
    for (const entry of counts) {
      result[entry.severity] = entry.count;
    }
    return result;
  }

  private toDto(row: NonNullable<AlertRow>): AlertDto {
    return {
      id: PrefixedId.format('alert', row.id),
      type: row.type,
      severity: row.severity,
      status: row.status,
      title: row.title,
      summary: row.summary,
      sourceType: row.sourceType,
      sourceId: row.sourceId,
      payload: row.payload ?? undefined,
      repeatCount: row.repeatCount,
      firstSeenAt: row.firstSeenAt.toISOString(),
      lastSeenAt: row.lastSeenAt.toISOString(),
      createdAt: row.createdAt.toISOString(),
      acknowledgedBy: row.acknowledgedBy
        ? PrefixedId.format('user', row.acknowledgedBy)
        : null,
      acknowledgedAt: row.acknowledgedAt
        ? row.acknowledgedAt.toISOString()
        : null,
      resolvedBy: row.resolvedBy
        ? PrefixedId.format('user', row.resolvedBy)
        : null,
      resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
    };
  }
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: string }).code === 'P2002'
  );
}

function notFound(): HttpException {
  return new HttpException(
    { code: 'ALERT_NOT_FOUND', message: 'Alert not found.' },
    HttpStatus.NOT_FOUND,
  );
}

function alreadyResolved(): HttpException {
  return new HttpException(
    {
      code: 'ALERT_ALREADY_RESOLVED',
      message: 'Alert has already been resolved.',
    },
    HttpStatus.CONFLICT,
  );
}
