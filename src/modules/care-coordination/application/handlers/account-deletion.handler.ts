import { EventsHandler, IEventHandler } from '@nestjs/cqrs';
import { AccountDeletionRequested } from '../../../identity/application/events/account.events';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { CareCoordinationFacadePort } from '../facades/care-coordination-facade-port';

@EventsHandler(AccountDeletionRequested)
export class CareCoordinationAccountDeletionHandler implements IEventHandler<AccountDeletionRequested> {
  constructor(private readonly care: CareCoordinationFacadePort) {}

  async handle(event: AccountDeletionRequested): Promise<void> {
    const userId = PrefixedId.tryAnyToUuid(event.payload.userId);
    if (!userId) return;
    await this.care.applyAccountDeletion(userId);
  }
}
