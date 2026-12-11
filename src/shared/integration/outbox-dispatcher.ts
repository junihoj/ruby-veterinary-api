import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../config/config.types';
import { PrismaService } from '../../prisma/prisma.service';
import { MetricsService } from '../observability/metrics.service';
import { EventDeliveryService } from './event-delivery.service';
import { reconstructIntegrationEvent } from './event-registry';

const OUTBOX_DEAD_EVENT = 'OutboxEventDead';

interface ClaimedEvent {
  id: string;
  eventName: string;
  payload: unknown;
  occurredAt: Date;
  attempts: number;
}

/**
 * Drains operations.outbox_events.
 *
 * Rows are claimed with UPDATE ... FOR UPDATE SKIP LOCKED, so multiple API
 * instances can run the dispatcher safely. A claim also sets a five-minute
 * lease in `available_at`, so a process that dies mid-delivery leaves the row
 * reclaimable instead of stuck in `processing`. Handlers are awaited; failures
 * back off exponentially and eventually move to `dead` instead of blocking the
 * queue forever.
 */
@Injectable()
export class OutboxDispatcher implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OutboxDispatcher.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly delivery: EventDeliveryService,
    private readonly metrics: MetricsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  onModuleInit(): void {
    const { pollMs } = this.config.jobs;
    if (pollMs <= 0) return;
    this.timer = setInterval(() => {
      void this.dispatchOnce().catch((error) => {
        this.logger.error('Outbox dispatch pass failed', error);
      });
    }, pollMs);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async dispatchOnce(): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    try {
      const rows = await this.claim();
      if (rows.length === 0) return 0;

      for (const row of rows) {
        try {
          const event = reconstructIntegrationEvent(
            row.eventName,
            row.payload,
            {
              eventId: row.id,
              occurredAt: new Date(row.occurredAt),
            },
          );
          await this.delivery.deliver(event);
          await this.prisma.outboxEvent.update({
            where: { id: row.id },
            data: {
              status: 'processed',
              processedAt: new Date(),
              lastError: null,
            },
          });
          this.metrics.increment('outbox_processed_total', {
            event: row.eventName,
          });
        } catch (error) {
          await this.fail(row, error);
        }
      }

      const [pending, oldest] = await Promise.all([
        this.prisma.outboxEvent.count({ where: { status: 'pending' } }),
        this.prisma.outboxEvent.findFirst({
          where: { status: 'pending' },
          orderBy: { occurredAt: 'asc' },
          select: { occurredAt: true },
        }),
      ]);
      this.metrics.gauge('outbox_pending_events', pending);
      this.metrics.gauge(
        'outbox_oldest_pending_seconds',
        oldest
          ? Math.max(0, (Date.now() - oldest.occurredAt.getTime()) / 1000)
          : 0,
      );
      return rows.length;
    } finally {
      this.running = false;
    }
  }

  private claim(): Promise<ClaimedEvent[]> {
    const { batchSize } = this.config.jobs;
    return this.prisma.$queryRaw<ClaimedEvent[]>`
      UPDATE operations.outbox_events
      SET status = 'processing',
          available_at = now() + interval '5 minutes'
      WHERE id IN (
        SELECT id
        FROM operations.outbox_events
        WHERE status IN ('pending', 'processing')
          AND available_at <= now()
        ORDER BY occurred_at
        LIMIT ${batchSize}
        FOR UPDATE SKIP LOCKED
      )
      RETURNING
        id,
        event_name AS "eventName",
        payload,
        occurred_at AS "occurredAt",
        attempts
    `;
  }

  private async fail(row: ClaimedEvent, error: unknown): Promise<void> {
    const attempts = row.attempts + 1;
    const dead = attempts >= this.config.jobs.maxAttempts;
    const message =
      error instanceof Error ? error.message : 'Unknown outbox dispatch error';
    const backoffMs = Math.min(60_000, 1_000 * 2 ** Math.min(attempts, 6));

    await this.prisma.outboxEvent.update({
      where: { id: row.id },
      data: {
        status: dead ? 'dead' : 'pending',
        attempts,
        lastError: message.slice(0, 4000),
        availableAt: dead ? new Date() : new Date(Date.now() + backoffMs),
      },
    });

    if (dead && row.eventName !== OUTBOX_DEAD_EVENT) {
      // Emit a durable dead-letter signal so Operations can raise `outbox_dead`.
      // Guarded by the event name so a poisoned dead-letter cannot recurse.
      await this.prisma.outboxEvent
        .create({
          data: {
            eventName: OUTBOX_DEAD_EVENT,
            aggregateType: 'OutboxEvent',
            aggregateId: row.id,
            payload: {
              eventId: row.id,
              eventName: row.eventName,
              attempts,
              lastError: message.slice(0, 500),
              deadAt: new Date().toISOString(),
            },
            occurredAt: new Date(),
          },
        })
        .catch((insertError: unknown) => {
          this.logger.error(
            `Failed to record OutboxEventDead for ${row.id}`,
            insertError,
          );
        });
    }

    this.metrics.increment(dead ? 'outbox_dead_total' : 'outbox_retry_total', {
      event: row.eventName,
    });
    this.logger.warn(
      `Outbox ${row.id} (${row.eventName}) failed attempt ${attempts}` +
        (dead ? ' and moved to dead' : ''),
    );
  }
}
