import { EventsHandler, IEventHandler } from '@nestjs/cqrs';
import { AccountDeletionRequested } from '../../../identity/application/events/account.events';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { CommerceFacadePort } from '../facades/commerce-facade-port';

@EventsHandler(AccountDeletionRequested)
export class CommerceAccountDeletionHandler implements IEventHandler<AccountDeletionRequested> {
  constructor(private readonly commerce: CommerceFacadePort) {}

  async handle(event: AccountDeletionRequested): Promise<void> {
    const userId = PrefixedId.tryAnyToUuid(event.payload.userId);
    if (!userId) return;
    await this.commerce.applyAccountDeletion(userId);
  }
}
