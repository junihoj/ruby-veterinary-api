import { Injectable } from '@nestjs/common';
import { EventBus } from '@nestjs/cqrs';
import { IntegrationEvent } from './integration-event';
import { IntegrationEventPublisher } from './integration-event-publisher';

/**
 * In-process adapter over @nestjs/cqrs EventBus (§6.2). Kept for unit tests and
 * synchronous adapters; production writes use OutboxEventPublisher.
 */
@Injectable()
export class InProcessEventPublisher extends IntegrationEventPublisher {
  constructor(private readonly eventBus: EventBus) {
    super();
  }

  publish(event: IntegrationEvent<unknown>): Promise<void> {
    return this.eventBus.publish(event) as Promise<void>;
  }

  publishAll(events: IntegrationEvent<unknown>[]): Promise<void> {
    return this.eventBus.publishAll(events) as Promise<void>;
  }
}
