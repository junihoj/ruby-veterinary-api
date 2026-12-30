import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { IntegrationEventPublisher } from '../../../../shared/integration/integration-event-publisher';
import { UnitOfWork } from '../../../../shared/kernel/unit-of-work';
import { UnpublishArticleCommand } from '../commands/unpublish-article.command';
import { ArticlePresenter } from '../dto/article.presenter';
import { ArticleDetailDto } from '../dto/publishing.responses.dto';
import { ArticleUnpublished } from '../events/article-unpublished.event';
import { conflict, notFound } from '../errors';
import { ArticleRepository } from '../../infrastructure/repositories/article.repository';

@CommandHandler(UnpublishArticleCommand)
export class UnpublishArticleHandler implements ICommandHandler<UnpublishArticleCommand> {
  constructor(
    private readonly articles: ArticleRepository,
    private readonly presenter: ArticlePresenter,
    private readonly events: IntegrationEventPublisher,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: UnpublishArticleCommand): Promise<ArticleDetailDto> {
    const id = PrefixedId.tryAnyToUuid(command.id);
    if (!id) throw notFound('Article not found.');
    const article = await this.articles.findAdminById(id);
    if (!article) throw notFound('Article not found.');

    if (article.status === 'archived') {
      throw conflict(
        'STATE_CONFLICT',
        'Restore an archived article before changing its publication state.',
      );
    }
    // Idempotent: a draft is already not published.
    if (article.status !== 'published') {
      return this.presenter.presentRow(article);
    }

    const row = await this.uow.run(async (tx) => {
      const updated = await this.articles.updateArticle(
        id,
        { status: 'draft' },
        tx,
      );
      await this.events.publish(
        new ArticleUnpublished({
          articleId: PrefixedId.format('article', updated.id),
          reason: 'draft',
        }),
        tx,
      );
      return updated;
    });

    return this.presenter.presentRow(row);
  }
}
