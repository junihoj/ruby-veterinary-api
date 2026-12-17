import { EventsHandler, IEventHandler } from '@nestjs/cqrs';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { AppointmentRequested } from '../../../care-coordination/application/events/appointment-requested.event';
import { HistoryUploadReceived } from '../../../care-coordination/application/events/history-upload-received.event';
import { IntakeSubmitted } from '../../../care-coordination/application/events/intake-submitted.event';
import { EmergencyDetected } from '../../../care-messaging/application/events/emergency-detected.event';
import { HandoffRequested } from '../../../care-messaging/application/events/handoff-requested.event';
import { PrivateDataDetected } from '../../../care-messaging/application/events/private-data-detected.event';
import { PaymentFailed } from '../../../commerce/application/events/payment-failed.event';
import { AiProviderUnavailable } from '../../../ai-assistant/application/events/ai-provider-unavailable.event';
import { PaymentWebhookRejected } from '../../../commerce/application/events/payment-webhook-rejected.event';
import { SubscriptionRenewalFailed } from '../../../commerce/application/events/subscription-renewal-failed.event';
import { AlertRaised } from '../../../notifications/application/events/alert-raised.event';
import { OutboxEventDead } from '../../../../shared/integration/outbox-event-dead.event';
import { AlertService } from '../alert.service';

/**
 * Every event-driven alert producer. Operations owns alert state; business
 * contexts only emit their facts. The outbox consumption guard makes a
 * replayed source event a no-op before it reaches `AlertService.raise`.
 *
 * `source_id` is always the bare UUID even when the event carries a prefixed
 * id, because it is matched against owning tables (for example the form-alert
 * ledger).
 */

function bareId(value: string): string {
  return PrefixedId.tryAnyToUuid(value) ?? value;
}

@EventsHandler(AppointmentRequested)
export class AppointmentRequestedAlertHandler implements IEventHandler<AppointmentRequested> {
  constructor(private readonly alerts: AlertService) {}

  async handle(event: AppointmentRequested): Promise<void> {
    const p = event.payload;
    await this.alerts.raise({
      type: 'form_appointment_request',
      severity: 'info',
      title: `Appointment request: ${p.petName}`,
      summary: `A new appointment request for ${p.petName} (${p.urgency}) is awaiting triage.`,
      sourceType: 'appointment_request',
      sourceId: bareId(p.appointmentRequestId),
      dedupeKey: `form:appointment_request:${bareId(p.appointmentRequestId)}`,
      payload: {
        appointmentRequestId: p.appointmentRequestId,
        urgency: p.urgency,
      },
    });
  }
}

@EventsHandler(IntakeSubmitted)
export class IntakeSubmittedAlertHandler implements IEventHandler<IntakeSubmitted> {
  constructor(private readonly alerts: AlertService) {}

  async handle(event: IntakeSubmitted): Promise<void> {
    const p = event.payload;
    await this.alerts.raise({
      type: 'form_intake_submission',
      severity: 'info',
      title: 'New intake submission',
      summary: `Intake submission from ${p.contactName} is awaiting triage.`,
      sourceType: 'intake_submission',
      sourceId: bareId(p.intakeSubmissionId),
      dedupeKey: `form:intake_submission:${bareId(p.intakeSubmissionId)}`,
      payload: { intakeSubmissionId: p.intakeSubmissionId },
    });
  }
}

@EventsHandler(HistoryUploadReceived)
export class HistoryUploadReceivedAlertHandler implements IEventHandler<HistoryUploadReceived> {
  constructor(private readonly alerts: AlertService) {}

  async handle(event: HistoryUploadReceived): Promise<void> {
    const p = event.payload;
    await this.alerts.raise({
      type: 'form_history_upload',
      severity: 'info',
      title: 'History upload ready for review',
      summary: 'A finalised history upload is awaiting staff review.',
      sourceType: 'history_upload',
      sourceId: bareId(p.historyUploadId),
      dedupeKey: `form:history_upload:${bareId(p.historyUploadId)}`,
      payload: {
        historyUploadId: p.historyUploadId,
        ...(p.sourceType ? { sourceType: p.sourceType } : {}),
        ...(p.sourceId ? { sourceId: p.sourceId } : {}),
      },
    });
  }
}

@EventsHandler(EmergencyDetected)
export class EmergencyDetectedAlertHandler implements IEventHandler<EmergencyDetected> {
  constructor(private readonly alerts: AlertService) {}

  async handle(event: EmergencyDetected): Promise<void> {
    const p = event.payload;
    await this.alerts.raise({
      type: 'bot_emergency',
      severity: 'critical',
      title: 'Possible pet emergency in chat',
      summary:
        'The chat classifier detected a possible emergency. Review the conversation immediately.',
      sourceType: 'conversation',
      sourceId: p.conversationId,
      dedupeKey: `bot:emergency:${p.conversationId}`,
      payload: { conversationId: p.conversationId, messageId: p.messageId },
    });
  }
}

@EventsHandler(PrivateDataDetected)
export class PrivateDataDetectedAlertHandler implements IEventHandler<PrivateDataDetected> {
  constructor(private readonly alerts: AlertService) {}

  async handle(event: PrivateDataDetected): Promise<void> {
    const p = event.payload;
    await this.alerts.raise({
      type: 'bot_private_data',
      severity: 'warning',
      title: 'Private data request in chat',
      summary:
        'A visitor asked for private account or pet data. Staff follow-up is required.',
      sourceType: 'conversation',
      sourceId: p.conversationId,
      dedupeKey: `bot:private_data:${p.conversationId}`,
      payload: { conversationId: p.conversationId, messageId: p.messageId },
    });
  }
}

@EventsHandler(HandoffRequested)
export class HandoffRequestedAlertHandler implements IEventHandler<HandoffRequested> {
  constructor(private readonly alerts: AlertService) {}

  async handle(event: HandoffRequested): Promise<void> {
    const p = event.payload;
    await this.alerts.raise({
      type: 'bot_handoff',
      severity: 'warning',
      title: 'Visitor waiting for staff',
      summary: 'A chat visitor requested a human handoff and is waiting.',
      sourceType: 'handoff',
      sourceId: p.handoffId,
      dedupeKey: `handoff:${p.handoffId}`,
      payload: {
        handoffId: p.handoffId,
        conversationId: p.conversationId,
        provider: p.provider,
        reason: p.reason,
      },
    });
  }
}

@EventsHandler(PaymentFailed)
export class PaymentFailedAlertHandler implements IEventHandler<PaymentFailed> {
  constructor(private readonly alerts: AlertService) {}

  async handle(event: PaymentFailed): Promise<void> {
    const p = event.payload;
    await this.alerts.raise({
      type: 'payment_failed',
      severity: 'warning',
      title: 'Payment failed',
      summary: `A payment failed (${p.failureCode}) and its order was cancelled.`,
      sourceType: 'payment',
      sourceId: p.paymentId,
      dedupeKey: `payment:${p.paymentId}`,
      payload: {
        paymentId: p.paymentId,
        orderId: p.orderId,
        failureCode: p.failureCode,
      },
    });
  }
}

@EventsHandler(PaymentWebhookRejected)
export class PaymentWebhookRejectedAlertHandler implements IEventHandler<PaymentWebhookRejected> {
  constructor(private readonly alerts: AlertService) {}

  async handle(event: PaymentWebhookRejected): Promise<void> {
    const p = event.payload;
    await this.alerts.raise({
      type: 'payment_webhook_rejected',
      severity: 'warning',
      title: 'Payment webhook rejected',
      summary: `A payment webhook failed signature verification: ${p.reason}.`,
      sourceType: 'payment_webhook',
      sourceId: p.hourBucket,
      dedupeKey: `payment_webhook_rejected:${p.hourBucket}`,
      payload: { hourBucket: p.hourBucket, reason: p.reason },
    });
  }
}

@EventsHandler(SubscriptionRenewalFailed)
export class SubscriptionRenewalFailedAlertHandler implements IEventHandler<SubscriptionRenewalFailed> {
  constructor(private readonly alerts: AlertService) {}

  async handle(event: SubscriptionRenewalFailed): Promise<void> {
    const p = event.payload;
    await this.alerts.raise({
      type: 'subscription_renewal_failed',
      severity: 'warning',
      title: 'Subscription renewal failed',
      summary: `Auto-refill could not be served: ${p.reason}.`,
      sourceType: 'subscription',
      sourceId: p.subscriptionId,
      dedupeKey: `subscription_renewal:${p.subscriptionId}:${p.period}`,
      payload: {
        subscriptionId: p.subscriptionId,
        period: p.period,
        reason: p.reason,
      },
    });
  }
}

@EventsHandler(OutboxEventDead)
export class OutboxEventDeadAlertHandler implements IEventHandler<OutboxEventDead> {
  constructor(private readonly alerts: AlertService) {}

  async handle(event: OutboxEventDead): Promise<void> {
    const p = event.payload;
    await this.alerts.raise({
      type: 'outbox_dead',
      severity: 'critical',
      title: 'Outbox event moved to dead',
      summary: `${p.eventName} exhausted ${p.attempts} delivery attempts.`,
      sourceType: 'outbox_event',
      sourceId: p.eventId,
      dedupeKey: `outbox_dead:${p.eventId}`,
      payload: {
        eventId: p.eventId,
        eventName: p.eventName,
        attempts: p.attempts,
        lastError: p.lastError,
        deadAt: p.deadAt,
      },
    });
  }
}

@EventsHandler(AlertRaised)
export class AlertRaisedAlertHandler implements IEventHandler<AlertRaised> {
  constructor(private readonly alerts: AlertService) {}

  async handle(event: AlertRaised): Promise<void> {
    const p = event.payload;
    // Self-origin alerts are already persisted by `AlertService.raise`.
    if (p.alertId || p.source === 'operations') return;
    if (p.alertType === 'notification_delivery_dead' && p.deliveryId) {
      await this.alerts.raise({
        type: 'notification_dead',
        severity: 'warning',
        title: 'Email delivery moved to dead',
        summary: `Email delivery ${p.deliveryId} (${p.templateId}) exhausted its retries.`,
        sourceType: 'notification_delivery',
        sourceId: p.deliveryId,
        dedupeKey: `notification_dead:${p.deliveryId}`,
        payload: {
          deliveryId: p.deliveryId,
          templateId: p.templateId,
          correlationType: p.correlationType ?? null,
          correlationId: p.correlationId ?? null,
          message: (p.message ?? '').slice(0, 500),
        },
      });
    }
  }
}

@EventsHandler(AiProviderUnavailable)
export class AiProviderUnavailableAlertHandler implements IEventHandler<AiProviderUnavailable> {
  constructor(private readonly alerts: AlertService) {}

  async handle(event: AiProviderUnavailable): Promise<void> {
    const p = event.payload;
    await this.alerts.raise({
      type: 'ai_provider_unavailable',
      severity: 'warning',
      title: 'AI assistant provider unavailable',
      summary: `The AI assistant failed and returned the safe fallback: ${p.reason}.`,
      sourceType: 'ai_assistant',
      sourceId: p.hourBucket,
      dedupeKey: `ai_provider_unavailable:${p.hourBucket}`,
      payload: { hourBucket: p.hourBucket, reason: p.reason },
    });
  }
}
