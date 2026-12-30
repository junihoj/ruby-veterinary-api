import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { Prisma } from '../../../../generated/prisma/client';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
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
import { notFound } from '../errors';
import { ArticleRepository } from '../../infrastructure/repositories/article.repository';
import { CategoryRepository } from '../../infrastructure/repositories/category.repository';
import { TagRepository } from '../../infrastructure/repositories/tag.repository';

/**
 * PATCH /articles/{id} - content/metadata edits only. Publication state is
 * owned by the dedicated publish/unpublish/archive/restore commands so a
 * content:write grant can never move an article through publish gates.
 */
@CommandHandler(UpdateArticleCommand)
export class UpdateArticleHandler implements ICommandHandler<UpdateArticleCommand> {
  constructor(
    private readonly articles: ArticleRepository,
    private readonly categories: CategoryRepository,
    private readonly tags: TagRepository,
    private readonly clinicContent: ClinicContentFacadePort,
    private readonly presenter: ArticlePresenter,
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

    const row = await this.uow.run(async (tx) => {
      if (input.slug !== undefined && input.slug !== article.slug) {
        await this.articles.updateSlug(id, article.slug, input.slug, tx);
      }
      return this.articles.updateArticle(id, data, tx);
    });

    return this.presenter.presentRow(row);
  }
}
