import { Global, Module } from '@nestjs/common';
import { DiscoveryModule } from '@nestjs/core';
import { UnitOfWork } from '../kernel/unit-of-work';
import { ObservabilityModule } from '../observability/observability.module';
import { EventConsumptionService } from './event-consumption.service';
import { EventDeliveryService } from './event-delivery.service';
import { IntegrationEventPublisher } from './integration-event-publisher';
import { OutboxDispatcher } from './outbox-dispatcher';
import { OutboxEventPublisher } from './outbox-event-publisher';

/**
 * Owns the transactional outbox and its dispatcher. Global so publishing
 * contexts do not each bind their own adapter (and accidentally bypass the
 * outbox).
 */
@Global()
@Module({
  imports: [DiscoveryModule, ObservabilityModule],
  providers: [
    OutboxEventPublisher,
    { provide: IntegrationEventPublisher, useExisting: OutboxEventPublisher },
    EventConsumptionService,
    EventDeliveryService,
    OutboxDispatcher,
    UnitOfWork,
  ],
  exports: [
    IntegrationEventPublisher,
    OutboxEventPublisher,
    EventConsumptionService,
    EventDeliveryService,
    OutboxDispatcher,
    UnitOfWork,
  ],
})
export class IntegrationModule {}
