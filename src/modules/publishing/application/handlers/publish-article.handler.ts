import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { IntegrationEventPublisher } from '../../../../shared/integration/integration-event-publisher';
import { UnitOfWork } from '../../../../shared/kernel/unit-of-work';
import { PublishArticleCommand } from '../commands/publish-article.command';
import { ArticlePresenter } from '../dto/article.presenter';
import { ArticleDetailDto } from '../dto/publishing.responses.dto';
import { ArticlePublished } from '../events/article-published.event';
import { conflict, notFound } from '../errors';
import { ArticleRepository } from '../../infrastructure/repositories/article.repository';
import { ArticleMediaService } from '../services/article-media.service';

@CommandHandler(PublishArticleCommand)
export class PublishArticleHandler implements ICommandHandler<PublishArticleCommand> {
  constructor(
    private readonly articles: ArticleRepository,
    private readonly presenter: ArticlePresenter,
    private readonly events: IntegrationEventPublisher,
    private readonly uow: UnitOfWork,
    private readonly media: ArticleMediaService,
  ) {}

  async execute(command: PublishArticleCommand): Promise<ArticleDetailDto> {
    const id = PrefixedId.tryAnyToUuid(command.id);
    if (!id) throw notFound('Article not found.');
    const article = await this.articles.findAdminById(id);
    if (!article) throw notFound('Article not found.');

    // Idempotent: repeated publish is a successful no-op with no event.
    if (article.status === 'published') {
      return this.presenter.presentRow(article);
    }
    if (article.status === 'archived') {
      throw conflict(
        'STATE_CONFLICT',
        'Restore an archived article before publishing it.',
      );
    }

    await this.media.assertPublishable(id);

    const row = await this.uow.run(async (tx) => {
      const updated = await this.articles.updateArticle(
        id,
        {
          status: 'published',
          ...(article.publishedAt === null ? { publishedAt: new Date() } : {}),
        },
        tx,
      );
      await this.events.publish(
        new ArticlePublished({
          articleId: PrefixedId.format('article', updated.id),
          authorId: updated.authorProfileId
            ? PrefixedId.format('staffProfile', updated.authorProfileId)
            : null,
          categoryId: updated.categoryId
            ? PrefixedId.format('category', updated.categoryId)
            : null,
          categorySlug: updated.category?.slug ?? null,
          slug: updated.slug,
        }),
        tx,
      );
      return updated;
    });

    return this.presenter.presentRow(row);
  }
}
