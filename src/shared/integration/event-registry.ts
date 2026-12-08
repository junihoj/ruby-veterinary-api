import { AppointmentRequested } from '../../modules/care-coordination/application/events/appointment-requested.event';
import { HistoryUploadReceived } from '../../modules/care-coordination/application/events/history-upload-received.event';
import { IntakeComplete } from '../../modules/care-coordination/application/events/intake-complete.event';
import { IntakeSubmitted } from '../../modules/care-coordination/application/events/intake-submitted.event';
import { PrescriptionApproved } from '../../modules/pharmacy-authorisation/application/events/prescription-approved.event';
import { PrescriptionQueried } from '../../modules/pharmacy-authorisation/application/events/prescription-queried.event';
import { PrescriptionRejected } from '../../modules/pharmacy-authorisation/application/events/prescription-rejected.event';
import { PrescriptionRequested } from '../../modules/pharmacy-authorisation/application/events/prescription-requested.event';
import { ArticlePublished } from '../../modules/publishing/application/events/article-published.event';
import { ArticleUnpublished } from '../../modules/publishing/application/events/article-unpublished.event';
import { NewsletterSubscribed } from '../../modules/publishing/application/events/newsletter-subscribed.event';
import { NewsletterSubscriptionRequested } from '../../modules/publishing/application/events/newsletter-subscription-requested.event';
import { AlertRaised } from '../../modules/notifications/application/events/alert-raised.event';
import { NotificationDelivered } from '../../modules/notifications/application/events/notification-delivered.event';
import {
  IntegrationEvent,
  IntegrationEventMetadata,
} from './integration-event';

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
};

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
