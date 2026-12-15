import { EventsHandler, IEventHandler } from '@nestjs/cqrs';
import { AccountDeletionRequested } from '../../../identity/application/events/account.events';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { PharmacyFacadePort } from '../facades/pharmacy-facade-port';

@EventsHandler(AccountDeletionRequested)
export class PharmacyAccountDeletionHandler implements IEventHandler<AccountDeletionRequested> {
  constructor(private readonly pharmacy: PharmacyFacadePort) {}

  async handle(event: AccountDeletionRequested): Promise<void> {
    const userId = PrefixedId.tryAnyToUuid(event.payload.userId);
    if (!userId) return;
    await this.pharmacy.applyAccountDeletion(userId);
  }
}
