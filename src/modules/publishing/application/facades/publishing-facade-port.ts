import { ArchiveArticleCommand } from '../commands/archive-article.command';
import { DeleteArticleCommand } from '../commands/delete-article.command';
import { RestoreArticleCommand } from '../commands/restore-article.command';
import { DeleteCategoryCommand } from '../commands/delete-category.command';
import { DeleteTagCommand } from '../commands/delete-tag.command';
import { ConfirmNewsletterCommand } from '../commands/confirm-newsletter.command';
import { CreateArticleCommand } from '../commands/create-article.command';
import { CreateCategoryCommand } from '../commands/create-category.command';
import { CreateTagCommand } from '../commands/create-tag.command';
import { PublishArticleCommand } from '../commands/publish-article.command';
import { UnpublishArticleCommand } from '../commands/unpublish-article.command';
import { SubscribeNewsletterCommand } from '../commands/subscribe-newsletter.command';
import { UnsubscribeNewsletterCommand } from '../commands/unsubscribe-newsletter.command';
import { UpdateArticleCommand } from '../commands/update-article.command';
import { UpdateCategoryCommand } from '../commands/update-category.command';
import { UpdateTagCommand } from '../commands/update-tag.command';
import {
  ArticleDetailDto,
  ArticleSlugRedirectDto,
  ArticleSummaryDto,
  CategoryDto,
  GetArticleResult,
  NewsletterActionDto,
  NewsletterSubscriptionDto,
  TagDto,
} from '../dto/publishing.responses.dto';
import {
  ExportNewsletterSubscribersQuery,
  ListNewsletterSubscribersQuery,
} from '../queries/newsletter-admin.queries';
import type { NewsletterCsvResult } from '../handlers/export-newsletter-subscribers.handler';
import type { NewsletterAdminListResult } from '../handlers/list-newsletter-subscribers.handler';
import { ListArticleRedirectsQuery } from '../queries/list-article-redirects.query';
import { GetAdminArticleQuery } from '../queries/get-admin-article.query';
import { GetArticleQuery } from '../queries/get-article.query';
import { ListAdminArticlesQuery } from '../queries/list-admin-articles.query';
import { ListArticlesQuery } from '../queries/list-articles.query';
import { ListCategoriesQuery } from '../queries/list-categories.query';
import { ListTagsQuery } from '../queries/list-tags.query';

export interface PagedResult<T> {
  data: T[];
  nextCursor: string | null;
  hasMore: boolean;
}

/**
 * Public API of the Publishing context (§6.1). Controllers depend only on
 * this port, bound to the concrete facade with `useExisting` (§3).
 */
export interface NewsletterExportState {
  status: string;
  source: string | null;
  consentedAt: string;
  confirmedAt: string | null;
  createdAt: string;
}
export abstract class PublishingFacadePort {
  abstract createArticle(
    command: CreateArticleCommand,
  ): Promise<ArticleDetailDto>;
  abstract updateArticle(
    command: UpdateArticleCommand,
  ): Promise<ArticleDetailDto>;
  abstract publishArticle(
    command: PublishArticleCommand,
  ): Promise<ArticleDetailDto>;
  abstract unpublishArticle(
    command: UnpublishArticleCommand,
  ): Promise<ArticleDetailDto>;
  abstract archiveArticle(
    command: ArchiveArticleCommand,
  ): Promise<ArticleDetailDto>;
  abstract restoreArticle(
    command: RestoreArticleCommand,
  ): Promise<ArticleDetailDto>;
  abstract listArticles(
    query: ListArticlesQuery,
  ): Promise<PagedResult<ArticleSummaryDto>>;
  abstract getArticle(query: GetArticleQuery): Promise<GetArticleResult>;
  abstract listArticleRedirects(
    query: ListArticleRedirectsQuery,
  ): Promise<ArticleSlugRedirectDto[]>;
  abstract deleteArticle(command: DeleteArticleCommand): Promise<void>;
  abstract listAdminArticles(
    query: ListAdminArticlesQuery,
  ): Promise<PagedResult<ArticleSummaryDto>>;
  abstract getAdminArticle(
    query: GetAdminArticleQuery,
  ): Promise<ArticleDetailDto>;

  abstract createCategory(command: CreateCategoryCommand): Promise<CategoryDto>;
  abstract updateCategory(command: UpdateCategoryCommand): Promise<CategoryDto>;
  abstract deleteCategory(command: DeleteCategoryCommand): Promise<void>;
  abstract listCategories(query: ListCategoriesQuery): Promise<CategoryDto[]>;

  abstract createTag(command: CreateTagCommand): Promise<TagDto>;
  abstract updateTag(command: UpdateTagCommand): Promise<TagDto>;
  abstract deleteTag(command: DeleteTagCommand): Promise<void>;
  abstract listTags(query: ListTagsQuery): Promise<TagDto[]>;

  abstract subscribeNewsletter(
    command: SubscribeNewsletterCommand,
  ): Promise<NewsletterSubscriptionDto>;
  abstract confirmNewsletter(
    command: ConfirmNewsletterCommand,
  ): Promise<NewsletterSubscriptionDto>;
  abstract unsubscribeNewsletter(
    command: UnsubscribeNewsletterCommand,
  ): Promise<NewsletterActionDto>;

  abstract listNewsletterSubscribers(
    query: ListNewsletterSubscribersQuery,
  ): Promise<NewsletterAdminListResult>;
  abstract exportNewsletterSubscribers(
    query: ExportNewsletterSubscribersQuery,
  ): Promise<NewsletterCsvResult>;

  /** M10 dashboard: pending + confirmed subscribers. */
  abstract getNewsletterCounts(): Promise<{
    pending: number;
    confirmed: number;
  }>;

  /** M14 privacy: export newsletter state and suppress on account deletion. */
  abstract getNewsletterSubscription(
    email: string,
  ): Promise<NewsletterExportState | null>;
  abstract suppressNewsletterForEmail(email: string): Promise<void>;
}
