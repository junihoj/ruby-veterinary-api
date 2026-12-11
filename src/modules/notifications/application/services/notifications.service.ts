import { Inject, Injectable, Logger } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../../config/config.types';
import { IntegrationEventPublisher } from '../../../../shared/integration/integration-event-publisher';
import { JobsPort } from '../../../../shared/jobs/jobs.port';
import { UnitOfWork } from '../../../../shared/kernel/unit-of-work';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { AlertRaised } from '../events/alert-raised.event';
import { NotificationDelivered } from '../events/notification-delivered.event';
import {
  NotificationDeliveryPageDto,
  NotificationDeliveryDto,
  SendNotificationInput,
  ListNotificationDeliveriesInput,
} from '../dto/notification.dto';
import {
  TemplateRenderer,
  type RenderedEmail,
} from '../../infrastructure/templates/template-renderer';
import {
  NotificationDeliveryRepository,
  type ClaimedDelivery,
} from '../../infrastructure/repositories/notification-delivery.repository';
import { SuppressionRepository } from '../../infrastructure/repositories/suppression.repository';
import { StaffRecipientRepository } from '../../infrastructure/repositories/staff-recipient.repository';
import { EmailPort } from '../../infrastructure/email/email.port';
import type { TemplateContext } from '../../templates/contexts';
import { isTemplateId } from '../../templates/registry';
import { MetricsService } from '../../../../shared/observability/metrics.service';

export const NOTIFICATION_DELIVERY_JOB = 'notification.deliver';
const SWEEP_INTERVAL_MS = 30_000;
/**
 * Render failures are programming errors, not transport retries. Park them far
 * enough in the future that the due-row sweeper never picks them up again; an
 * admin retry explicitly resets next_attempt_at to now.
 */
const TERMINAL_RENDER_RETRY_AT = new Date('9999-12-31T23:59:59.999Z');

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly renderer: TemplateRenderer,
    private readonly deliveries: NotificationDeliveryRepository,
    private readonly suppressions: SuppressionRepository,
    private readonly staffRecipients: StaffRecipientRepository,
    private readonly email: EmailPort,
    private readonly jobs: JobsPort,
    private readonly events: IntegrationEventPublisher,
    private readonly uow: UnitOfWork,
    private readonly metrics: MetricsService,
  ) {}

  async send(input: SendNotificationInput): Promise<NotificationDeliveryDto> {
    const to = input.to.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      throw new Error(`Invalid notification recipient: ${input.to}`);
    }
    const templateId: string = input.templateId;
    if (!isTemplateId(templateId)) {
      throw new Error(`Unknown notification template: ${templateId}`);
    }

    if (input.eventId) {
      const existing = await this.deliveries.findByEventKey(
        input.eventId,
        input.templateId,
        to,
      );
      if (existing) return this.toDto(existing);
    }

    let rendered: RenderedEmail;
    try {
      rendered = this.renderer.render(input.templateId, input.context);
    } catch (error) {
      // A bad context is a programming error, not a transport retry. Persist a
      // truthful terminal row so the failure is visible to ops/admin without
      // ever handing unrenderable mail to the adapter.
      const row = await this.deliveries.create({
        templateId: input.templateId,
        toAddress: to,
        subject: `Notification failed: ${input.templateId}`,
        context: input.context,
        eventId: input.eventId,
        correlation: input.correlation,
        status: 'failed',
        nextAttemptAt: TERMINAL_RENDER_RETRY_AT,
        lastError:
          error instanceof Error ? error.message : 'Template rendering failed.',
      });
      this.metrics.increment('notification_failed_total', {
        template: input.templateId,
        reason: 'render',
      });
      return this.toDto(row);
    }

    const definition = this.renderer.definition(input.templateId);
    const suppressed =
      definition.marketing && (await this.suppressions.isSuppressed(to));

    if (suppressed) {
      const row = await this.deliveries.create({
        templateId: input.templateId,
        toAddress: to,
        subject: rendered.subject,
        context: input.context,
        eventId: input.eventId,
        correlation: input.correlation,
        status: 'suppressed',
        lastError: 'Address is suppressed for marketing mail.',
      });
      this.metrics.increment('notification_suppressed_total', {
        template: input.templateId,
      });
      await this.publishDelivered(row, 'suppressed', row.lastError, null);
      return this.toDto(row);
    }

    const row = await this.deliveries.create({
      templateId: input.templateId,
      toAddress: to,
      subject: rendered.subject,
      context: input.context,
      eventId: input.eventId,
      correlation: input.correlation,
    });

    await this.enqueue(row.id);
    if (!this.config.jobs.enabled) {
      await this.processDelivery(row.id);
      const updated = await this.deliveries.findById(row.id);
      return this.toDto(updated ?? row);
    }
    return this.toDto(row);
  }

  async processDelivery(deliveryId: string): Promise<void> {
    const claimed = await this.deliveries.claim(
      deliveryId,
      this.config.email.leaseSeconds,
    );
    if (!claimed) return;

    try {
      if (!isTemplateId(claimed.templateId)) {
        throw new Error(`Unknown notification template: ${claimed.templateId}`);
      }
      const definition = this.renderer.definition(claimed.templateId);
      if (
        definition.marketing &&
        (await this.suppressions.isSuppressed(claimed.toAddress))
      ) {
        const reason = 'Address is suppressed for marketing mail.';
        await this.uow.run(async (tx) => {
          await this.deliveries.markSuppressed(claimed.id, reason, tx);
          await this.events.publish(
            new NotificationDelivered(
              {
                deliveryId: PrefixedId.format(
                  'notificationDelivery',
                  claimed.id,
                ),
                templateId: claimed.templateId,
                toAddress: claimed.toAddress,
                status: 'suppressed',
                providerMessageId: null,
                correlationType: claimed.correlationType,
                correlationId: claimed.correlationId,
                error: reason,
              },
              {
                aggregateType: 'NotificationDelivery',
                aggregateId: claimed.id,
              },
            ),
            tx,
          );
        });
        this.metrics.increment('notification_suppressed_total', {
          template: claimed.templateId,
        });
        return;
      }

      const context = claimed.contextJson as TemplateContext;
      const rendered = this.renderer.render(claimed.templateId, context);
      const result = await this.email.send({
        to: claimed.toAddress,
        subject: rendered.subject,
        text: rendered.text,
        html: rendered.html,
        headers: rendered.headers,
      });
      const sentAt = new Date();
      await this.uow.run(async (tx) => {
        await this.deliveries.markSent(
          claimed.id,
          claimed.attempts,
          result.messageId,
          sentAt,
          tx,
        );
        await this.events.publish(
          new NotificationDelivered(
            {
              deliveryId: PrefixedId.format('notificationDelivery', claimed.id),
              templateId: claimed.templateId,
              toAddress: claimed.toAddress,
              status: 'sent',
              providerMessageId: result.messageId,
              correlationType: claimed.correlationType,
              correlationId: claimed.correlationId,
              error: null,
            },
            { aggregateType: 'NotificationDelivery', aggregateId: claimed.id },
          ),
          tx,
        );
      });
      this.metrics.increment('notification_sent_total', {
        template: claimed.templateId,
      });
    } catch (error) {
      await this.fail(claimed, error);
    }
  }

  async retry(deliveryId: string): Promise<NotificationDeliveryDto | null> {
    const row = await this.deliveries.retry(deliveryId);
    if (!row) return null;
    // The repository returns the existing row unchanged for queued/sending/sent
    // terminal states; only a reset row should create another job.
    if (row.status !== 'queued') return this.toDto(row);
    await this.enqueue(row.id);
    if (!this.config.jobs.enabled) {
      await this.processDelivery(row.id);
      const updated = await this.deliveries.findById(row.id);
      return updated ? this.toDto(updated) : null;
    }
    return this.toDto(row);
  }

  async list(
    input: ListNotificationDeliveriesInput,
  ): Promise<NotificationDeliveryPageDto> {
    const { rows, nextCursor } = await this.deliveries.list(input);
    return { data: rows.map((row) => this.toDto(row)), nextCursor };
  }

  async resolveStaffAlertRecipients(): Promise<string[]> {
    return this.staffRecipients.resolveStaffAlertRecipients();
  }

  async countFailuresSince(since: Date): Promise<number> {
    return this.deliveries.countFailuresSince(since);
  }

  async suppressMarketing(address: string, reason: string): Promise<void> {
    await this.suppressions.suppress(address, reason);
  }

  async sweep(): Promise<void> {
    const now = new Date();
    const stale = await this.deliveries.recoverStale(now);
    for (const id of stale) await this.enqueue(id);
    const due = await this.deliveries.findDueIds(now, 50);
    for (const id of due) await this.enqueue(id);
  }

  private async fail(claimed: ClaimedDelivery, error: unknown): Promise<void> {
    const message =
      error instanceof Error ? error.message : 'Unknown email delivery error';
    const dead = claimed.attempts >= this.config.email.maxAttempts;

    if (dead) {
      await this.uow.run(async (tx) => {
        await this.deliveries.markDead(
          claimed.id,
          claimed.attempts,
          message,
          tx,
        );
        await this.events.publish(
          new NotificationDelivered(
            {
              deliveryId: PrefixedId.format('notificationDelivery', claimed.id),
              templateId: claimed.templateId,
              toAddress: claimed.toAddress,
              status: 'dead',
              providerMessageId: null,
              correlationType: claimed.correlationType,
              correlationId: claimed.correlationId,
              error: message,
            },
            { aggregateType: 'NotificationDelivery', aggregateId: claimed.id },
          ),
          tx,
        );
        await this.events.publish(
          new AlertRaised(
            {
              alertType: 'notification_delivery_dead',
              severity: 'warning',
              source: 'notifications',
              deliveryId: PrefixedId.format('notificationDelivery', claimed.id),
              templateId: claimed.templateId,
              correlationType: claimed.correlationType,
              correlationId: claimed.correlationId,
              message,
            },
            { aggregateType: 'NotificationDelivery', aggregateId: claimed.id },
          ),
          tx,
        );
      });
      this.metrics.increment('notification_dead_total', {
        template: claimed.templateId,
      });
      this.logger.error(
        `Email delivery ${claimed.id} moved to dead after ${claimed.attempts} attempts: ${message}`,
      );
      return;
    }

    const nextAttemptAt = new Date(
      Date.now() + this.backoffMs(claimed.attempts),
    );
    await this.deliveries.markFailed(
      claimed.id,
      claimed.attempts,
      nextAttemptAt,
      message,
    );
    this.metrics.increment('notification_failed_total', {
      template: claimed.templateId,
      reason: 'transport',
    });
    await this.enqueue(claimed.id, nextAttemptAt);
  }

  private async enqueue(id: string, startAfter?: Date): Promise<void> {
    await this.jobs.enqueue(
      NOTIFICATION_DELIVERY_JOB,
      { deliveryId: id },
      {
        singletonKey: `notification-delivery:${id}`,
        retryLimit: 0,
        expireInSeconds: 60,
        ...(startAfter ? { startAfter } : {}),
      },
    );
  }

  private backoffMs(attempts: number): number {
    const base = this.config.email.retryBaseMs;
    const cap = this.config.email.retryMaxMs;
    const exponential = Math.min(cap, base * 2 ** Math.max(0, attempts - 1));
    const jitter = Math.floor(Math.random() * exponential * 0.25);
    return Math.min(cap, exponential + jitter);
  }

  private async publishDelivered(
    row: ClaimedDelivery,
    status: 'sent' | 'dead' | 'suppressed',
    error: string | null,
    providerMessageId: string | null,
  ): Promise<void> {
    await this.events.publish(
      new NotificationDelivered(
        {
          deliveryId: PrefixedId.format('notificationDelivery', row.id),
          templateId: row.templateId,
          toAddress: row.toAddress,
          status,
          providerMessageId,
          correlationType: row.correlationType,
          correlationId: row.correlationId,
          error,
        },
        { aggregateType: 'NotificationDelivery', aggregateId: row.id },
      ),
    );
  }

  private toDto(row: ClaimedDelivery): NotificationDeliveryDto {
    return {
      id: PrefixedId.format('notificationDelivery', row.id),
      templateId: row.templateId,
      toAddress: row.toAddress,
      subject: row.subject,
      status: row.status,
      attempts: row.attempts,
      nextAttemptAt: row.nextAttemptAt.toISOString(),
      providerMessageId: row.providerMessageId,
      lastError: row.lastError,
      correlationType: row.correlationType,
      correlationId: row.correlationId,
      eventId: row.eventId,
      createdAt: row.createdAt.toISOString(),
      sentAt: row.sentAt ? row.sentAt.toISOString() : null,
    };
  }
}

export { SWEEP_INTERVAL_MS };
