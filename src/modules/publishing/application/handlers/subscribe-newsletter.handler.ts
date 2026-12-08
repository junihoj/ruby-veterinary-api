import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { Prisma } from '../../../../generated/prisma/client';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { IntegrationEventPublisher } from '../../../../shared/integration/integration-event-publisher';
import { UnitOfWork } from '../../../../shared/kernel/unit-of-work';
import { SubscribeNewsletterCommand } from '../commands/subscribe-newsletter.command';
import { NewsletterSubscriptionDto } from '../dto/publishing.responses.dto';
import { NewsletterSubscriptionRequested } from '../events/newsletter-subscription-requested.event';
import { NewsletterTokenService } from '../../infrastructure/services/newsletter-token.service';
import { NewsletterRepository } from '../../infrastructure/repositories/newsletter.repository';

/**
 * Public newsletter capture (M9 double opt-in). Capturing an address only
 * creates/refreshes a `pending` row and emits a confirmation request;
 * `NewsletterSubscribed` belongs to the confirm handler.
 */
@CommandHandler(SubscribeNewsletterCommand)
export class SubscribeNewsletterHandler implements ICommandHandler<SubscribeNewsletterCommand> {
  constructor(
    private readonly subscribers: NewsletterRepository,
    private readonly tokens: NewsletterTokenService,
    private readonly events: IntegrationEventPublisher,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(
    command: SubscribeNewsletterCommand,
  ): Promise<NewsletterSubscriptionDto> {
    const email = command.input.email.trim().toLowerCase();
    const source = command.input.source ?? null;
    const existing = await this.subscribers.findByEmail(email);

    if (existing) {
      if (existing.status === 'confirmed' || existing.status === 'active') {
        return { email: existing.email, status: 'confirmed' };
      }

      if (existing.status === 'pending') {
        const row = await this.uow.run(async (tx) => {
          const updated = await this.subscribers.touchPending(
            existing.id,
            source,
            tx,
          );
          await this.requestConfirmation(updated, tx);
          return updated;
        });
        return { email: row.email, status: row.status };
      }

      const row = await this.uow.run(async (tx) => {
        const reactivated = await this.subscribers.reactivate(
          existing.id,
          source,
          tx,
        );
        await this.requestConfirmation(reactivated, tx);
        return reactivated;
      });
      return { email: row.email, status: row.status };
    }

    try {
      const row = await this.uow.run(async (tx) => {
        const created = await this.subscribers.create(
          {
            email,
            status: 'pending',
            consentedAt: new Date(),
            source,
          },
          tx,
        );
        await this.requestConfirmation(created, tx);
        return created;
      });
      return { email: row.email, status: row.status };
    } catch (error) {
      // Concurrent duplicate: the unique email constraint wins; return the
      // row that landed first without creating a second event.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const row = await this.subscribers.findByEmail(email);
        if (row) return { email: row.email, status: row.status };
      }
      throw error;
    }
  }

  private requestConfirmation(
    row: {
      id: string;
      email: string;
      consentedAt: Date;
      source: string | null;
    },
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    const confirmToken = this.tokens.createConfirmToken(row);
    const unsubscribeToken = this.tokens.createUnsubscribeToken(row);
    return this.events.publish(
      new NewsletterSubscriptionRequested({
        subscriberId: PrefixedId.format('newsletterSubscriber', row.id),
        email: row.email,
        source: row.source,
        confirmationUrl: this.tokens.confirmUrl(confirmToken),
        unsubscribeUrl: this.tokens.unsubscribeUrl(unsubscribeToken),
        consentVersion: row.consentedAt.toISOString(),
      }),
      tx,
    );
  }
}
