import { EventsHandler, IEventHandler } from '@nestjs/cqrs';
import {
  DownloadGrantIssued,
  OrderCancelled,
  OrderFulfilmentAdvanced,
  OrderPaymentLinkIssued,
  OrderPlaced,
  OrderRefunded,
  PaymentCaptured,
  SubscriptionActivated,
  SubscriptionCancelled,
  SubscriptionPaused,
} from '../../../commerce/application/events/commerce.events';
import { PaymentFailed } from '../../../commerce/application/events/payment-failed.event';
import { SubscriptionRenewalFailed } from '../../../commerce/application/events/subscription-renewal-failed.event';
import { NotificationContextFactory } from '../services/notification-context.factory';
import { NotificationEventService } from '../services/notification-event.service';

/**
 * M11 commerce notification wiring. Every handler is owner-addressed from the
 * event's user id; payloads carry ids/amounts only and the copy is generated
 * here. A missing owner (deleted account) silently skips.
 */

@EventsHandler(OrderPlaced)
export class OrderPlacedNotificationHandler implements IEventHandler<OrderPlaced> {
  constructor(
    private readonly events: NotificationEventService,
    private readonly contexts: NotificationContextFactory,
  ) {}

  async handle(event: OrderPlaced): Promise<void> {
    const owner = await this.events.user(event.payload.userId);
    if (!owner) return;
    await this.events.send(
      event,
      event.payload.hasRx ? 'order-awaiting-prescription' : 'order-received',
      owner,
      this.contexts.orderPlaced(event.payload, owner.name),
    );
  }
}

@EventsHandler(OrderPaymentLinkIssued)
export class OrderPaymentLinkNotificationHandler implements IEventHandler<OrderPaymentLinkIssued> {
  constructor(
    private readonly events: NotificationEventService,
    private readonly contexts: NotificationContextFactory,
  ) {}

  async handle(event: OrderPaymentLinkIssued): Promise<void> {
    const owner = await this.events.user(event.payload.userId);
    if (!owner) return;
    await this.events.send(
      event,
      'order-payment-link',
      owner,
      this.contexts.orderPaymentLink(event.payload, owner.name),
    );
  }
}

@EventsHandler(PaymentCaptured)
export class PaymentCapturedNotificationHandler implements IEventHandler<PaymentCaptured> {
  constructor(
    private readonly events: NotificationEventService,
    private readonly contexts: NotificationContextFactory,
  ) {}

  async handle(event: PaymentCaptured): Promise<void> {
    const owner = await this.events.user(event.payload.userId);
    if (!owner) return;
    await this.events.send(
      event,
      'order-paid',
      owner,
      this.contexts.orderPaid(event.payload, owner.name),
    );
  }
}

@EventsHandler(PaymentFailed)
export class PaymentFailedNotificationHandler implements IEventHandler<PaymentFailed> {
  constructor(
    private readonly events: NotificationEventService,
    private readonly contexts: NotificationContextFactory,
  ) {}

  async handle(event: PaymentFailed): Promise<void> {
    const owner = await this.events.user(event.payload.userId);
    if (!owner) return;
    await this.events.send(
      event,
      'order-payment-failed',
      owner,
      this.contexts.orderPaymentFailed(event.payload, owner.name),
    );
  }
}

@EventsHandler(OrderFulfilmentAdvanced)
export class OrderFulfilmentAdvancedNotificationHandler implements IEventHandler<OrderFulfilmentAdvanced> {
  constructor(
    private readonly events: NotificationEventService,
    private readonly contexts: NotificationContextFactory,
  ) {}

  async handle(event: OrderFulfilmentAdvanced): Promise<void> {
    const template = templateForTransition(event.payload.to);
    if (!template) return;
    const owner = await this.events.user(event.payload.userId);
    if (!owner) return;
    await this.events.send(
      event,
      template,
      owner,
      this.contexts.orderTransitioned(event.payload, owner.name),
    );
  }
}

@EventsHandler(OrderCancelled)
export class OrderCancelledNotificationHandler implements IEventHandler<OrderCancelled> {
  constructor(
    private readonly events: NotificationEventService,
    private readonly contexts: NotificationContextFactory,
  ) {}

  async handle(event: OrderCancelled): Promise<void> {
    const owner = await this.events.user(event.payload.userId);
    if (!owner) return;
    await this.events.send(
      event,
      'order-cancelled',
      owner,
      this.contexts.orderCancelled(event.payload, owner.name),
    );
  }
}

@EventsHandler(OrderRefunded)
export class OrderRefundedNotificationHandler implements IEventHandler<OrderRefunded> {
  constructor(
    private readonly events: NotificationEventService,
    private readonly contexts: NotificationContextFactory,
  ) {}

  async handle(event: OrderRefunded): Promise<void> {
    const owner = await this.events.user(event.payload.userId);
    if (!owner) return;
    await this.events.send(
      event,
      'order-refunded',
      owner,
      this.contexts.orderRefunded(event.payload, owner.name),
    );
  }
}

@EventsHandler(DownloadGrantIssued)
export class DownloadGrantIssuedNotificationHandler implements IEventHandler<DownloadGrantIssued> {
  constructor(
    private readonly events: NotificationEventService,
    private readonly contexts: NotificationContextFactory,
  ) {}

  async handle(event: DownloadGrantIssued): Promise<void> {
    const owner = await this.events.user(event.payload.userId);
    if (!owner) return;
    await this.events.send(
      event,
      'download-ready',
      owner,
      this.contexts.downloadReady(event.payload, owner.name),
    );
  }
}

@EventsHandler(SubscriptionActivated)
export class SubscriptionActivatedNotificationHandler implements IEventHandler<SubscriptionActivated> {
  constructor(
    private readonly events: NotificationEventService,
    private readonly contexts: NotificationContextFactory,
  ) {}

  async handle(event: SubscriptionActivated): Promise<void> {
    const owner = await this.events.user(event.payload.userId);
    if (!owner) return;
    await this.events.send(
      event,
      'subscription-activated',
      owner,
      this.contexts.subscriptionActivated(event.payload, owner.name),
    );
  }
}

@EventsHandler(SubscriptionRenewalFailed)
export class SubscriptionRenewalFailedNotificationHandler implements IEventHandler<SubscriptionRenewalFailed> {
  constructor(
    private readonly events: NotificationEventService,
    private readonly contexts: NotificationContextFactory,
  ) {}

  async handle(event: SubscriptionRenewalFailed): Promise<void> {
    const owner = await this.events.user(event.payload.userId);
    if (!owner) return;
    await this.events.send(
      event,
      'subscription-renewal-failed',
      owner,
      this.contexts.subscriptionRenewalFailed(event.payload, owner.name),
    );
  }
}

@EventsHandler(SubscriptionPaused)
export class SubscriptionPausedNotificationHandler implements IEventHandler<SubscriptionPaused> {
  constructor(
    private readonly events: NotificationEventService,
    private readonly contexts: NotificationContextFactory,
  ) {}

  async handle(event: SubscriptionPaused): Promise<void> {
    const owner = await this.events.user(event.payload.userId);
    if (!owner) return;
    await this.events.send(
      event,
      'subscription-paused',
      owner,
      this.contexts.subscriptionPaused(event.payload, owner.name),
    );
  }
}

@EventsHandler(SubscriptionCancelled)
export class SubscriptionCancelledNotificationHandler implements IEventHandler<SubscriptionCancelled> {
  constructor(
    private readonly events: NotificationEventService,
    private readonly contexts: NotificationContextFactory,
  ) {}

  async handle(event: SubscriptionCancelled): Promise<void> {
    const owner = await this.events.user(event.payload.userId);
    if (!owner) return;
    await this.events.send(
      event,
      'subscription-cancelled',
      owner,
      this.contexts.subscriptionCancelled(event.payload, owner.name),
    );
  }
}

function templateForTransition(
  to: string,
):
  | 'order-shipped'
  | 'order-ready-for-pickup'
  | 'order-picked-up'
  | 'order-delivered'
  | null {
  if (to === 'shipped') return 'order-shipped';
  if (to === 'ready_for_pickup') return 'order-ready-for-pickup';
  if (to === 'picked_up') return 'order-picked-up';
  if (to === 'delivered') return 'order-delivered';
  return null;
}
