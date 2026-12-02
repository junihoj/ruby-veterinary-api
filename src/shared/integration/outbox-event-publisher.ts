import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { MetricsService } from '../observability/metrics.service';
import {
  IntegrationEventPublisher,
  OutboxTransaction,
} from './integration-event-publisher';
import { IntegrationEvent } from './integration-event';

/**
 * Transactional outbox adapter. The business write and the outbox row must be
 * passed the same Prisma transaction; `publish` never dispatches directly.
 */
@Injectable()
export class OutboxEventPublisher extends IntegrationEventPublisher {
  constructor(
    private readonly prisma: PrismaService,
    private readonly metrics: MetricsService,
  ) {
    super();
  }

  async publish(
    event: IntegrationEvent<unknown>,
    tx?: OutboxTransaction,
  ): Promise<void> {
    await this.publishAll([event], tx);
  }

  async publishAll(
    events: IntegrationEvent<unknown>[],
    tx?: OutboxTransaction,
  ): Promise<void> {
    if (events.length === 0) return;
    const db = tx ?? this.prisma;
    await db.outboxEvent.createMany({
      data: events.map((event) => ({
        eventName: event.eventName,
        aggregateType: event.aggregateType ?? event.eventName,
        aggregateId: event.aggregateId ?? extractAggregateId(event.payload),
        payload: event.payload as Prisma.InputJsonValue,
        occurredAt: event.occurredAt,
      })),
    });
    this.metrics.increment(
      'outbox_enqueued_total',
      {
        event: events.length === 1 ? events[0].eventName : 'batch',
      },
      events.length,
    );
  }
}

function extractAggregateId(payload: unknown): string | undefined {
  if (!payload || typeof payload !== 'object') return undefined;
  const record = payload as Record<string, unknown>;
  for (const key of [
    'id',
    'appointmentRequestId',
    'intakeSubmissionId',
    'historyUploadId',
    'prescriptionRequestId',
    'articleId',
    'subscriptionId',
    'orderId',
  ]) {
    const value = record[key];
    if (typeof value === 'string' && value.length > 0) return value;
  }
  return undefined;
}
