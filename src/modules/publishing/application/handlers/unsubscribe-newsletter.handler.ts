import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { UnitOfWork } from '../../../../shared/kernel/unit-of-work';
import { NotificationsFacadePort } from '../../../notifications/application/facades/notifications-facade-port';
import { UnsubscribeNewsletterCommand } from '../commands/unsubscribe-newsletter.command';
import { NewsletterActionDto } from '../dto/publishing.responses.dto';
import {
  InvalidNewsletterTokenError,
  NewsletterTokenService,
  type VerifiedNewsletterToken,
} from '../../infrastructure/services/newsletter-token.service';
import { NewsletterRepository } from '../../infrastructure/repositories/newsletter.repository';

@CommandHandler(UnsubscribeNewsletterCommand)
export class UnsubscribeNewsletterHandler implements ICommandHandler<UnsubscribeNewsletterCommand> {
  constructor(
    private readonly subscribers: NewsletterRepository,
    private readonly tokens: NewsletterTokenService,
    private readonly notifications: NotificationsFacadePort,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(
    command: UnsubscribeNewsletterCommand,
  ): Promise<NewsletterActionDto> {
    let claims: VerifiedNewsletterToken;
    try {
      claims = this.tokens.verify(command.token, 'newsletter-unsubscribe');
    } catch {
      return { status: 'unsubscribed' };
    }

    const subscriber = await this.subscribers.findById(claims.sub);
    if (!subscriber) return { status: 'unsubscribed' };
    try {
      this.tokens.verify(command.token, 'newsletter-unsubscribe', {
        subscriberId: subscriber.id,
        email: subscriber.email,
        consentVersion: subscriber.consentedAt.toISOString(),
      });
    } catch (error) {
      if (error instanceof InvalidNewsletterTokenError) {
        return { status: 'unsubscribed' };
      }
      throw error;
    }

    if (subscriber.status !== 'unsubscribed') {
      await this.uow.run(async (tx) => {
        await this.subscribers.unsubscribe(subscriber.id, tx);
      });
    }
    // Upsert unconditionally: a previous unsubscribe may have updated the
    // subscriber row and then failed to write the suppression. Re-running the
    // link must still guarantee marketing mail stops.
    await this.notifications.suppressMarketing(
      subscriber.email,
      'newsletter_unsubscribe',
    );
    return { status: 'unsubscribed' };
  }
}
