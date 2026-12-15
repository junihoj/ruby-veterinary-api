import { EventsHandler, IEventHandler } from '@nestjs/cqrs';
import { AccountDeletionRequested } from '../../../identity/application/events/account.events';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { ClientRecordsFacadePort } from '../facades/client-records-facade-port';

@EventsHandler(AccountDeletionRequested)
export class ClientRecordsAccountDeletionHandler implements IEventHandler<AccountDeletionRequested> {
  constructor(private readonly clients: ClientRecordsFacadePort) {}

  async handle(event: AccountDeletionRequested): Promise<void> {
    const userId = PrefixedId.tryAnyToUuid(event.payload.userId);
    if (!userId) return;
    await this.clients.applyAccountDeletion(userId);
  }
}
