import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { SubscriptionRepository } from '../../infrastructure/repositories/subscription.repository';
import { toSubscriptionDto } from '../dto/commerce.mapper';
import { SubscriptionDto } from '../dto/commerce.responses.dto';
import { notFound, unprocessable } from '../errors';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { firstDueDate } from '../subscription-schedule';
import { UpdateSubscriptionCommand } from '../commands/update-subscription.command';

/**
 * PATCH /subscriptions/{id} (M3b/M11): pause, resume (active), or cancel. A
 * cancel stores the optional reason; resuming requires a stored authorization
 * and schedules a fresh future order (never a catch-up storm). Unknown or
 * foreign ids are 404.
 */
@CommandHandler(UpdateSubscriptionCommand)
export class UpdateSubscriptionHandler implements ICommandHandler<UpdateSubscriptionCommand> {
  constructor(private readonly subscriptions: SubscriptionRepository) {}

  async execute(command: UpdateSubscriptionCommand): Promise<SubscriptionDto> {
    const subscriptionId = PrefixedId.tryAnyToUuid(command.subscriptionId);
    if (!subscriptionId) throw notFound('Subscription not found.');

    const existing = await this.subscriptions.findOwned(
      command.userId,
      subscriptionId,
    );
    if (!existing) throw notFound('Subscription not found.');

    const now = new Date();
    let data: Parameters<SubscriptionRepository['updateOwned']>[2];
    if (command.input.status === 'active') {
      if (!existing.authorizationRef) {
        throw unprocessable(
          'PAYMENT_METHOD_REQUIRED',
          'Resuming auto-refill requires a stored payment method.',
        );
      }
      data = {
        status: 'active',
        cancelReason: null,
        pausedAt: null,
        nextOrderAt: firstDueDate(existing.frequency, now),
        nextRetryAt: null,
        renewalAttempts: 0,
        lastFailureReason: null,
      };
    } else if (command.input.status === 'cancelled') {
      data = {
        status: 'cancelled',
        cancelReason: command.input.cancelReason ?? null,
        cancelledAt: now,
      };
    } else {
      data = {
        status: 'paused',
        cancelReason: null,
        pausedAt: now,
        nextRetryAt: null,
      };
    }

    const updated = await this.subscriptions.updateOwned(
      command.userId,
      subscriptionId,
      data,
    );
    if (!updated) throw notFound('Subscription not found.');

    const row = await this.subscriptions.findOwned(
      command.userId,
      subscriptionId,
    );
    if (!row) throw notFound('Subscription not found.');
    return toSubscriptionDto(row);
  }
}
