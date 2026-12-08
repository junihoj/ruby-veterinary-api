import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { IntegrationEventPublisher } from '../../../../shared/integration/integration-event-publisher';
import { UnitOfWork } from '../../../../shared/kernel/unit-of-work';
import { ConfirmNewsletterCommand } from '../commands/confirm-newsletter.command';
import { NewsletterSubscriptionDto } from '../dto/publishing.responses.dto';
import { invalidToken } from '../errors';
import { NewsletterSubscribed } from '../events/newsletter-subscribed.event';
import {
  InvalidNewsletterTokenError,
  NewsletterTokenService,
  type VerifiedNewsletterToken,
} from '../../infrastructure/services/newsletter-token.service';
import { NewsletterRepository } from '../../infrastructure/repositories/newsletter.repository';

@CommandHandler(ConfirmNewsletterCommand)
export class ConfirmNewsletterHandler implements ICommandHandler<ConfirmNewsletterCommand> {
  constructor(
    private readonly subscribers: NewsletterRepository,
    private readonly tokens: NewsletterTokenService,
    private readonly events: IntegrationEventPublisher,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(
    command: ConfirmNewsletterCommand,
  ): Promise<NewsletterSubscriptionDto> {
    let claims: VerifiedNewsletterToken;
    try {
      claims = this.tokens.verify(command.token, 'newsletter-confirm');
    } catch (error) {
      if (error instanceof InvalidNewsletterTokenError) throw invalidToken();
      throw error;
    }

    const subscriber = await this.subscribers.findById(claims.sub);
    if (!subscriber) throw invalidToken();
    try {
      this.tokens.verify(command.token, 'newsletter-confirm', {
        subscriberId: subscriber.id,
        email: subscriber.email,
        consentVersion: subscriber.consentedAt.toISOString(),
      });
    } catch (error) {
      if (error instanceof InvalidNewsletterTokenError) throw invalidToken();
      throw error;
    }

    if (subscriber.status === 'confirmed' || subscriber.status === 'active') {
      return { email: subscriber.email, status: 'confirmed' };
    }
    if (subscriber.status !== 'pending') throw invalidToken();

    const row = await this.uow.run(async (tx) => {
      const confirmed = await this.subscribers.confirm(subscriber.id, tx);
      if (!confirmed) throw invalidToken();
      await this.events.publish(
        new NewsletterSubscribed(
          {
            subscriberId: PrefixedId.format(
              'newsletterSubscriber',
              confirmed.id,
            ),
            email: confirmed.email,
            source: confirmed.source,
            unsubscribeUrl: this.tokens.unsubscribeUrl(
              this.tokens.createUnsubscribeToken(confirmed),
            ),
          },
          { aggregateType: 'NewsletterSubscriber', aggregateId: confirmed.id },
        ),
        tx,
      );
      return confirmed;
    });

    return { email: row.email, status: row.status };
  }
}
