import { EventsHandler, IEventHandler } from '@nestjs/cqrs';
import { AccountDeletionRequested } from '../../../identity/application/events/account.events';
import { IdentityFacadePort } from '../../../identity/application/facades/identity-facade-port';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { NewsletterRepository } from '../../infrastructure/repositories/newsletter.repository';

@EventsHandler(AccountDeletionRequested)
export class PublishingAccountDeletionHandler implements IEventHandler<AccountDeletionRequested> {
  constructor(
    private readonly identity: IdentityFacadePort,
    private readonly newsletter: NewsletterRepository,
  ) {}

  async handle(event: AccountDeletionRequested): Promise<void> {
    const userId = PrefixedId.tryAnyToUuid(event.payload.userId);
    if (!userId) return;
    const user = await this.identity.getUserById(userId);
    if (!user) return;
    await this.newsletter.suppressByEmail(user.email);
  }
}
