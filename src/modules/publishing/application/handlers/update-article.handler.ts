import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { Prisma } from '../../../../generated/prisma/client';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { IntegrationEventPublisher } from '../../../../shared/integration/integration-event-publisher';
import { UnitOfWork } from '../../../../shared/kernel/unit-of-work';
import { ClinicContentFacadePort } from '../../../clinic-content/application/facades/clinic-content-facade-port';
import {
  mergeSeoValues,
  resolveAuthor,
  resolveCategory,
  resolveRelated,
  resolveTags,
  toSeoValues,
} from '../article-references';
import { UpdateArticleCommand } from '../commands/update-article.command';
import { ArticlePresenter } from '../dto/article.presenter';
import { ArticleDetailDto } from '../dto/publishing.responses.dto';
import { ArticlePublished } from '../events/article-published.event';
import { ArticleUnpublished } from '../events/article-unpublished.event';
import { notFound } from '../errors';
import { ArticleRepository } from '../../infrastructure/repositories/article.repository';
import { CategoryRepository } from '../../infrastructure/repositories/category.repository';
import { TagRepository } from '../../infrastructure/repositories/tag.repository';

@CommandHandler(UpdateArticleCommand)
export class UpdateArticleHandler implements ICommandHandler<UpdateArticleCommand> {
  constructor(
    private readonly articles: ArticleRepository,
    private readonly categories: CategoryRepository,
    private readonly tags: TagRepository,
    private readonly clinicContent: ClinicContentFacadePort,
    private readonly presenter: ArticlePresenter,
    private readonly events: IntegrationEventPublisher,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: UpdateArticleCommand): Promise<ArticleDetailDto> {
    const id = PrefixedId.tryAnyToUuid(command.id);
    if (!id) throw notFound('Article not found.');
    const article = await this.articles.findAdminById(id);
    if (!article) throw notFound('Article not found.');

    const input = command.input;
    const data: Prisma.ArticleUpdateInput = {};

    if (input.title !== undefined) data.title = input.title;
    if (input.slug !== undefined) data.slug = input.slug;
    if (input.excerpt !== undefined) data.excerpt = input.excerpt;
    if (input.bodyMd !== undefined) data.bodyMd = input.bodyMd;
    if (input.coverObjectKey !== undefined) {
      data.coverObjectKey = input.coverObjectKey;
    }
    if (input.categoryId !== undefined) {
      data.category =
        input.categoryId === null
          ? { disconnect: true }
          : {
              connect: {
                id: await resolveCategory(this.categories, input.categoryId),
              },
            };
    }
    if (input.tagIds !== undefined) {
      const tagIds = await resolveTags(this.tags, input.tagIds);
      data.tags = {
        deleteMany: {},
        ...(tagIds.length
          ? {
              create: tagIds.map((tagId) => ({
                tag: { connect: { id: tagId } },
              })),
            }
          : {}),
      };
    }
    if (input.relatedArticleIds !== undefined) {
      const related = await resolveRelated(
        this.articles,
        input.relatedArticleIds,
        id,
      );
      data.relationsFrom = {
        deleteMany: {},
        ...(related.length
          ? {
              create: related.map((relatedArticleId, weight) => ({
                weight,
                relatedArticle: { connect: { id: relatedArticleId } },
              })),
            }
          : {}),
      };
    }
    if (input.authorProfileId !== undefined) {
      data.authorProfileId = await resolveAuthor(
        this.clinicContent,
        input.authorProfileId,
      );
    }
    if (input.seo !== undefined) {
      data.seoMetadata = article.seoMetadata
        ? { update: mergeSeoValues(article.seoMetadata, input.seo) }
        : { create: toSeoValues(input.seo) };
    }

    let publish = false;
    let unpublish: 'draft' | 'archived' | null = null;
    if (input.status !== undefined) {
      if (input.status === 'published') {
        if (article.status !== 'published') {
          publish = true;
        }
        data.status = 'published';
        if (article.publishedAt === null) data.publishedAt = new Date();
      } else {
        if (article.status === 'published') unpublish = input.status;
        data.status = input.status;
      }
    }

    const row = await this.uow.run(async (tx) => {
      if (input.slug !== undefined && input.slug !== article.slug) {
        await this.articles.updateSlug(id, article.slug, input.slug, tx);
      }
      const updated = await this.articles.updateArticle(id, data, tx);
      if (publish) {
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
      } else if (unpublish) {
        await this.events.publish(
          new ArticleUnpublished({
            articleId: PrefixedId.format('article', updated.id),
            reason: unpublish,
          }),
          tx,
        );
      }
      return updated;
    });

    return this.presenter.presentRow(row);
  }
}
