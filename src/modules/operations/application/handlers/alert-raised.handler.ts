import { Logger } from '@nestjs/common';
import { EventsHandler, IEventHandler } from '@nestjs/cqrs';
import { AlertRaised } from '../../../notifications/application/events/alert-raised.event';

/**
 * Thin M9 operations consumer so `AlertRaised` has a durable handler. M10 owns
 * the real alert dashboard, ownership, and escalation policy.
 */
@EventsHandler(AlertRaised)
export class AlertRaisedHandler implements IEventHandler<AlertRaised> {
  private readonly logger = new Logger(AlertRaisedHandler.name);

  handle(event: AlertRaised): void {
    const payload = event.payload;
    this.logger.warn(
      `[${payload.alertType}] ${payload.message} ` +
        `(delivery=${payload.deliveryId}, template=${payload.templateId})`,
    );
  }
}
