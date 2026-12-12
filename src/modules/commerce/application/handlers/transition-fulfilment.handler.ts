import { Logger } from '@nestjs/common';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { IntegrationEventPublisher } from '../../../../shared/integration/integration-event-publisher';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { FulfilmentRepository } from '../../infrastructure/repositories/fulfilment.repository';
import { TransitionFulfilmentCommand } from '../commands/transition-fulfilment.command';
import { FulfilmentTransitionDto } from '../dto/commerce.responses.dto';
import { toFulfilmentQueueItem } from '../dto/commerce-admin.mapper';
import {
  OrderFulfilled,
  OrderFulfilmentAdvanced,
} from '../events/commerce.events';
import { notFound, stateConflict } from '../errors';

/**
 * POST /admin/fulfilments/{id}/transitions (M11). Validates the method-specific
 * state machine, writes the transition + one append-only event row in one
 * transaction, moves the order to `fulfilling`/`fulfilled`, and publishes
 * `OrderFulfilmentAdvanced` (+ `OrderFulfilled` when every fulfilment is done).
 */
@CommandHandler(TransitionFulfilmentCommand)
export class TransitionFulfilmentHandler implements ICommandHandler<TransitionFulfilmentCommand> {
  private readonly logger = new Logger(TransitionFulfilmentHandler.name);

  constructor(
    private readonly fulfilments: FulfilmentRepository,
    private readonly events: IntegrationEventPublisher,
  ) {}

  async execute(
    command: TransitionFulfilmentCommand,
  ): Promise<FulfilmentTransitionDto> {
    const fulfilmentId = PrefixedId.tryAnyToUuid(command.fulfilmentId);
    if (!fulfilmentId) throw notFound('Fulfilment not found.');

    const result = await this.fulfilments.transition({
      fulfilmentId,
      to: command.input.to,
      actorUserId: command.actorUserId,
      carrier: command.input.carrier,
      trackingNumber: command.input.trackingNumber,
      trackingUrl: command.input.trackingUrl,
      collectedBy: command.input.collectedBy,
      pickupVerified: command.input.pickupVerified,
      note: command.input.note,
    });
    if (!result) {
      throw stateConflict(
        'INVALID_FULFILMENT_TRANSITION',
        'The fulfilment changed while you were updating it. Refresh and try again.',
      );
    }

    const row = await this.fulfilments.findById(fulfilmentId);
    if (!row) throw notFound('Fulfilment not found.');
    const items = await this.fulfilments.itemsForOrder(row.orderId);
    const userId = row.order.userId;

    await this.publish(
      new OrderFulfilmentAdvanced(
        {
          orderId: PrefixedId.format('order', result.orderId),
          fulfilmentId: PrefixedId.format('fulfilment', result.fulfilmentId),
          userId: PrefixedId.format('user', userId),
          from: result.from,
          to: result.to,
          method: result.method,
        },
        { aggregateType: 'Order', aggregateId: result.orderId },
      ),
    );
    if (result.orderFulfilled) {
      await this.publish(
        new OrderFulfilled(
          {
            orderId: PrefixedId.format('order', result.orderId),
            userId: PrefixedId.format('user', userId),
            method: result.method,
          },
          { aggregateType: 'Order', aggregateId: result.orderId },
        ),
      );
    }

    return {
      ...toFulfilmentQueueItem(row, items),
      fromStatus: result.from,
    } satisfies FulfilmentTransitionDto;
  }

  private async publish(
    event: OrderFulfilmentAdvanced | OrderFulfilled,
  ): Promise<void> {
    try {
      await this.events.publish(event);
    } catch (error) {
      this.logger.error(
        `Failed to publish ${event.eventName}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
