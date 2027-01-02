import { Injectable, Logger } from '@nestjs/common';
import { DiscoveryService } from '@nestjs/core';

// @nestjs/cqrs does not export its metadata key; this is the stable value from
// the decorator implementation.
const EVENTS_HANDLER_METADATA = '__eventsHandler__';
import { IntegrationEvent } from './integration-event';
import { EventConsumptionService } from './event-consumption.service';
import { INTEGRATION_EVENTS_WITHOUT_LOCAL_CONSUMERS } from './event-registry';

interface EventHandlerInstance {
  handle(event: IntegrationEvent<unknown>): Promise<void> | void;
}

/**
 * Delivers a reconstructed outbox event to every registered @EventsHandler and
 * awaits each handler. Using DiscoveryService (instead of EventBus.publish)
 * gives the outbox a success/failure signal and lets the consumption guard run
 * around the actual handler.
 */
@Injectable()
export class EventDeliveryService {
  private readonly logger = new Logger(EventDeliveryService.name);

  constructor(
    private readonly discovery: DiscoveryService,
    private readonly consumption: EventConsumptionService,
  ) {}

  async deliver(event: IntegrationEvent<unknown>): Promise<number> {
    const handlers = this.handlersFor(event);
    if (handlers.length === 0) {
      if (!INTEGRATION_EVENTS_WITHOUT_LOCAL_CONSUMERS.has(event.eventName)) {
        this.logger.warn(`No integration-event handler for ${event.eventName}`);
      }
      return 0;
    }

    for (const { name, handler } of handlers) {
      await this.consumption.once(event.eventId, name, async () => {
        await handler.handle(event);
      });
    }
    return handlers.length;
  }

  private handlersFor(
    event: IntegrationEvent<unknown>,
  ): Array<{ name: string; handler: EventHandlerInstance }> {
    const result: Array<{ name: string; handler: EventHandlerInstance }> = [];
    for (const wrapper of this.discovery.getProviders()) {
      const metatype = wrapper.metatype as
        { new (...args: never[]): unknown; name?: string } | undefined;
      const instance = wrapper.instance as EventHandlerInstance | null;
      if (!metatype || !instance || typeof instance.handle !== 'function') {
        continue;
      }
      const events = Reflect.getMetadata(EVENTS_HANDLER_METADATA, metatype) as
        Array<new (...args: never[]) => unknown> | undefined;
      if (!events || !events.some((eventType) => event instanceof eventType)) {
        continue;
      }
      result.push({
        name: metatype.name ?? instance.constructor.name,
        handler: instance,
      });
    }
    return result;
  }
}
