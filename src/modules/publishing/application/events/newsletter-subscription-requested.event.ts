import { IntegrationEvent } from '../../../../shared/integration/integration-event';

/** Triggers the double opt-in confirmation email; not a subscription yet. */
export interface NewsletterSubscriptionRequestedPayload {
  subscriberId: string;
  email: string;
  source: string | null;
  confirmationUrl: string;
  unsubscribeUrl: string;
  consentVersion: string;
}

export class NewsletterSubscriptionRequested extends IntegrationEvent<NewsletterSubscriptionRequestedPayload> {
  readonly eventName = 'NewsletterSubscriptionRequested';
}
