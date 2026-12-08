import { EventsHandler, IEventHandler } from '@nestjs/cqrs';
import { NewsletterSubscriptionRequested } from '../../../publishing/application/events/newsletter-subscription-requested.event';
import { NewsletterSubscribed } from '../../../publishing/application/events/newsletter-subscribed.event';
import { NotificationContextFactory } from '../services/notification-context.factory';
import { NotificationEventService } from '../services/notification-event.service';

@EventsHandler(NewsletterSubscriptionRequested)
export class NewsletterSubscriptionRequestedNotificationHandler implements IEventHandler<NewsletterSubscriptionRequested> {
  constructor(
    private readonly events: NotificationEventService,
    private readonly contexts: NotificationContextFactory,
  ) {}

  async handle(event: NewsletterSubscriptionRequested): Promise<void> {
    const payload = event.payload;
    await this.events.send(
      event,
      'newsletter-confirm',
      {
        id: payload.subscriberId,
        email: payload.email,
        name: payload.email,
      },
      this.contexts.newsletterConfirm(payload),
    );
  }
}

@EventsHandler(NewsletterSubscribed)
export class NewsletterSubscribedNotificationHandler implements IEventHandler<NewsletterSubscribed> {
  constructor(
    private readonly events: NotificationEventService,
    private readonly contexts: NotificationContextFactory,
  ) {}

  async handle(event: NewsletterSubscribed): Promise<void> {
    const payload = event.payload;
    await this.events.send(
      event,
      'newsletter-welcome',
      {
        id: payload.subscriberId,
        email: payload.email,
        name: payload.email,
      },
      this.contexts.newsletterWelcome(payload),
    );
  }
}
