import { IntegrationEvent } from '../../../../shared/integration/integration-event';

/** Raised only after a pending subscriber confirms the double opt-in. */
export interface NewsletterSubscribedPayload {
  subscriberId: string;
  email: string;
  source: string | null;
  unsubscribeUrl: string;
}

export class NewsletterSubscribed extends IntegrationEvent<NewsletterSubscribedPayload> {
  readonly eventName = 'NewsletterSubscribed';
}
