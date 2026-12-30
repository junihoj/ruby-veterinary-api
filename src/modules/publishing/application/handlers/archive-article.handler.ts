import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { IntegrationEventPublisher } from '../../../../shared/integration/integration-event-publisher';
import { UnitOfWork } from '../../../../shared/kernel/unit-of-work';
import { ArchiveArticleCommand } from '../commands/archive-article.command';
import { ArticlePresenter } from '../dto/article.presenter';
import { ArticleDetailDto } from '../dto/publishing.responses.dto';
import { ArticleUnpublished } from '../events/article-unpublished.event';
import { notFound } from '../errors';
import { ArticleRepository } from '../../infrastructure/repositories/article.repository';

/**
 * POST /articles/{id}/archive - archived is hidden from public reads until
 * restored. Idempotent when already archived; leaving `published` emits one
 * ArticleUnpublished with reason `archived` inside the state transaction.
 */
@CommandHandler(ArchiveArticleCommand)
export class ArchiveArticleHandler implements ICommandHandler<ArchiveArticleCommand> {
  constructor(
    private readonly articles: ArticleRepository,
    private readonly presenter: ArticlePresenter,
    private readonly events: IntegrationEventPublisher,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: ArchiveArticleCommand): Promise<ArticleDetailDto> {
    const id = PrefixedId.tryAnyToUuid(command.id);
    if (!id) throw notFound('Article not found.');
    const article = await this.articles.findAdminById(id);
    if (!article) throw notFound('Article not found.');

    if (article.status === 'archived') {
      return this.presenter.presentRow(article);
    }

    const wasPublished = article.status === 'published';
    const row = await this.uow.run(async (tx) => {
      const updated = await this.articles.updateArticle(
        id,
        { status: 'archived' },
        tx,
      );
      if (wasPublished) {
        await this.events.publish(
          new ArticleUnpublished({
            articleId: PrefixedId.format('article', updated.id),
            reason: 'archived',
          }),
          tx,
        );
      }
      return updated;
    });

    return this.presenter.presentRow(row);
  }
}
