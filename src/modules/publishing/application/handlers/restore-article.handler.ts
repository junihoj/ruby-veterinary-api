import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { UnitOfWork } from '../../../../shared/kernel/unit-of-work';
import { RestoreArticleCommand } from '../commands/restore-article.command';
import { ArticlePresenter } from '../dto/article.presenter';
import { ArticleDetailDto } from '../dto/publishing.responses.dto';
import { conflict, notFound } from '../errors';
import { ArticleRepository } from '../../infrastructure/repositories/article.repository';

/**
 * POST /articles/{id}/restore - archived -> draft. Never auto-publishes and
 * emits no publish event; slug history rows are untouched. A draft is an
 * idempotent no-op; a published article is a 409 STATE_CONFLICT.
 */
@CommandHandler(RestoreArticleCommand)
export class RestoreArticleHandler implements ICommandHandler<RestoreArticleCommand> {
  constructor(
    private readonly articles: ArticleRepository,
    private readonly presenter: ArticlePresenter,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: RestoreArticleCommand): Promise<ArticleDetailDto> {
    const id = PrefixedId.tryAnyToUuid(command.id);
    if (!id) throw notFound('Article not found.');
    const article = await this.articles.findAdminById(id);
    if (!article) throw notFound('Article not found.');

    if (article.status === 'draft') {
      return this.presenter.presentRow(article);
    }
    if (article.status !== 'archived') {
      throw conflict(
        'STATE_CONFLICT',
        'Only an archived article can be restored.',
      );
    }

    const row = await this.uow.run((tx) =>
      this.articles.updateArticle(id, { status: 'draft' }, tx),
    );
    return this.presenter.presentRow(row);
  }
}
