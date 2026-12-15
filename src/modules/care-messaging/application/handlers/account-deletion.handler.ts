import { EventsHandler, IEventHandler } from '@nestjs/cqrs';
import { AccountDeletionRequested } from '../../../identity/application/events/account.events';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { CareMessagingFacadePort } from '../facades/care-messaging-facade-port';

@EventsHandler(AccountDeletionRequested)
export class CareMessagingAccountDeletionHandler implements IEventHandler<AccountDeletionRequested> {
  constructor(private readonly messaging: CareMessagingFacadePort) {}

  async handle(event: AccountDeletionRequested): Promise<void> {
    const userId = PrefixedId.tryAnyToUuid(event.payload.userId);
    if (!userId) return;
    await this.messaging.applyAccountDeletion(userId);
  }
}
