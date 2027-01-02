import { AiProviderUnavailable } from '../../modules/ai-assistant/application/events/ai-provider-unavailable.event';
import { ChatMessageReceived } from '../../modules/care-messaging/application/events/chat-message-received.event';
import { ChatSessionExpired } from '../../modules/care-messaging/application/events/chat-session-expired.event';
import { ChatSessionStarted } from '../../modules/care-messaging/application/events/chat-session-started.event';
import { EmergencyDetected } from '../../modules/care-messaging/application/events/emergency-detected.event';
import { HandoffAccepted } from '../../modules/care-messaging/application/events/handoff-accepted.event';
import { HandoffClosed } from '../../modules/care-messaging/application/events/handoff-closed.event';
import { HandoffRequested } from '../../modules/care-messaging/application/events/handoff-requested.event';
import { PrivateDataDetected } from '../../modules/care-messaging/application/events/private-data-detected.event';
import { AppointmentRequested } from '../../modules/care-coordination/application/events/appointment-requested.event';
import { HistoryUploadReceived } from '../../modules/care-coordination/application/events/history-upload-received.event';
import { IntakeComplete } from '../../modules/care-coordination/application/events/intake-complete.event';
import { IntakeSubmitted } from '../../modules/care-coordination/application/events/intake-submitted.event';
import { PaymentFailed } from '../../modules/commerce/application/events/payment-failed.event';
import { PaymentWebhookRejected } from '../../modules/commerce/application/events/payment-webhook-rejected.event';
import { SubscriptionRenewalFailed } from '../../modules/commerce/application/events/subscription-renewal-failed.event';
import { PrescriptionApproved } from '../../modules/pharmacy-authorisation/application/events/prescription-approved.event';
import { PrescriptionQueried } from '../../modules/pharmacy-authorisation/application/events/prescription-queried.event';
import { PrescriptionRejected } from '../../modules/pharmacy-authorisation/application/events/prescription-rejected.event';
import { PrescriptionRequested } from '../../modules/pharmacy-authorisation/application/events/prescription-requested.event';
import { ArticlePublished } from '../../modules/publishing/application/events/article-published.event';
import { ArticleUnpublished } from '../../modules/publishing/application/events/article-unpublished.event';
import { NewsletterSubscribed } from '../../modules/publishing/application/events/newsletter-subscribed.event';
import { NewsletterSubscriptionRequested } from '../../modules/publishing/application/events/newsletter-subscription-requested.event';
import {
  StaffDeactivated,
  StaffInvitationAccepted,
  StaffInvited,
  StaffReactivated,
  StaffRoleGranted,
  StaffRoleRevoked,
} from '../../modules/identity/application/events/staff.events';
import {
  AccountDeletionRequested,
  ClientEmailVerified,
  ClientRegistered,
  DataExportReady,
  EmailVerificationRequested,
  PasswordChanged,
  PasswordResetRequested,
} from '../../modules/identity/application/events/account.events';
import { AlertRaised } from '../../modules/notifications/application/events/alert-raised.event';
import { NotificationDelivered } from '../../modules/notifications/application/events/notification-delivered.event';
import {
  IntegrationEvent,
  IntegrationEventMetadata,
} from './integration-event';
import { OutboxEventDead } from './outbox-event-dead.event';

type EventConstructor = new (
  payload: never,
  metadata?: IntegrationEventMetadata,
) => IntegrationEvent<unknown>;

/**
 * Explicit registry of persisted integration event names.
 *
 * The outbox stores the event name, not a class reference. Adding a new event
 * is a two-line change here; an unknown name is moved to `dead` rather than
 * silently dropped.
 */
export const INTEGRATION_EVENT_TYPES: Readonly<
  Record<string, EventConstructor>
> = {
  AppointmentRequested: AppointmentRequested,
  HistoryUploadReceived: HistoryUploadReceived,
  IntakeComplete: IntakeComplete,
  IntakeSubmitted: IntakeSubmitted,
  PrescriptionApproved: PrescriptionApproved,
  PrescriptionQueried: PrescriptionQueried,
  PrescriptionRejected: PrescriptionRejected,
  PrescriptionRequested: PrescriptionRequested,
  ArticlePublished: ArticlePublished,
  ArticleUnpublished: ArticleUnpublished,
  NewsletterSubscribed: NewsletterSubscribed,
  NewsletterSubscriptionRequested: NewsletterSubscriptionRequested,
  NotificationDelivered: NotificationDelivered,
  AlertRaised: AlertRaised,
  ChatSessionStarted: ChatSessionStarted,
  ChatMessageReceived: ChatMessageReceived,
  EmergencyDetected: EmergencyDetected,
  PrivateDataDetected: PrivateDataDetected,
  HandoffRequested: HandoffRequested,
  HandoffAccepted: HandoffAccepted,
  HandoffClosed: HandoffClosed,
  ChatSessionExpired: ChatSessionExpired,
  PaymentFailed: PaymentFailed,
  PaymentWebhookRejected: PaymentWebhookRejected,
  SubscriptionRenewalFailed: SubscriptionRenewalFailed,
  StaffInvited: StaffInvited,
  StaffInvitationAccepted: StaffInvitationAccepted,
  StaffRoleGranted: StaffRoleGranted,
  StaffRoleRevoked: StaffRoleRevoked,
  StaffDeactivated: StaffDeactivated,
  StaffReactivated: StaffReactivated,
  ClientRegistered: ClientRegistered,
  ClientEmailVerified: ClientEmailVerified,
  EmailVerificationRequested: EmailVerificationRequested,
  PasswordResetRequested: PasswordResetRequested,
  PasswordChanged: PasswordChanged,
  DataExportReady: DataExportReady,
  AccountDeletionRequested: AccountDeletionRequested,
  OutboxEventDead: OutboxEventDead,
  AiProviderUnavailable: AiProviderUnavailable,
};

/**
 * Events that are persisted for the outbox/audit trail but intentionally have
 * no in-process subscriber. Delivery acknowledges them without the "missing
 * handler" warning used to catch accidental wiring gaps.
 */
export const INTEGRATION_EVENTS_WITHOUT_LOCAL_CONSUMERS: ReadonlySet<string> =
  new Set(['ChatSessionStarted', 'ChatMessageReceived']);

export function reconstructIntegrationEvent(
  eventName: string,
  payload: unknown,
  metadata: IntegrationEventMetadata,
): IntegrationEvent<unknown> {
  const EventType = INTEGRATION_EVENT_TYPES[eventName];
  if (!EventType) {
    throw new Error(`Unknown integration event type: ${eventName}`);
  }
  return new EventType(payload as never, metadata);
}
