import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { IntegrationEventPublisher } from '../../../../shared/integration/integration-event-publisher';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { SubscriptionRepository } from '../../infrastructure/repositories/subscription.repository';
import { CancelSubscriptionCommand } from '../commands/cancel-subscription.command';
import { SubscriptionCancelled } from '../events/commerce.events';

/**
 * DELETE /subscriptions/{id} (M3b/M11): cancellation stops future orders;
 * existing orders are unaffected. The contract documents 204 only — an
 * unknown or foreign id is a 204 no-op (never a 404: without a GET-by-id
 * there is nothing to leak, and the caller's list remains the source of
 * truth). A real cancellation emits `SubscriptionCancelled`.
 */
@CommandHandler(CancelSubscriptionCommand)
export class CancelSubscriptionHandler implements ICommandHandler<CancelSubscriptionCommand> {
  constructor(
    private readonly subscriptions: SubscriptionRepository,
    private readonly events: IntegrationEventPublisher,
  ) {}

  async execute(command: CancelSubscriptionCommand): Promise<void> {
    const subscriptionId = PrefixedId.tryAnyToUuid(command.subscriptionId);
    if (!subscriptionId) return; // malformed id → documented 204 no-op
    const cancelled = await this.subscriptions.updateOwned(
      command.userId,
      subscriptionId,
      {
        status: 'cancelled',
        cancelReason: null,
        cancelledAt: new Date(),
      },
    );
    if (!cancelled) return;

    await this.events
      .publish(
        new SubscriptionCancelled(
          {
            subscriptionId: PrefixedId.format('subscription', subscriptionId),
            userId: PrefixedId.format('user', command.userId),
            reason: 'owner_cancelled',
          },
          { aggregateType: 'Subscription', aggregateId: subscriptionId },
        ),
      )
      .catch(() => {
        // The outbox is durable; the cancellation already committed.
      });
  }
}
