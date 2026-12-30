import { Injectable } from '@nestjs/common';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import {
  NewsletterExportState,
  PagedResult,
  PublishingFacadePort,
} from './publishing-facade-port';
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
import { NewsletterRepository } from '../../infrastructure/repositories/newsletter.repository';

/**
 * Publishing facade (§3): thin delegation to the command/query buses.
 * Handlers own the behaviour; controllers see only this port.
 */
@Injectable()
export class PublishingFacade extends PublishingFacadePort {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
    private readonly newsletter: NewsletterRepository,
  ) {
    super();
  }

  createArticle(command: CreateArticleCommand): Promise<ArticleDetailDto> {
    return this.commands.execute(command);
  }

  updateArticle(command: UpdateArticleCommand): Promise<ArticleDetailDto> {
    return this.commands.execute(command);
  }

  unpublishArticle(
    command: UnpublishArticleCommand,
  ): Promise<ArticleDetailDto> {
    return this.commands.execute(command);
  }

  publishArticle(command: PublishArticleCommand): Promise<ArticleDetailDto> {
    return this.commands.execute(command);
  }

  archiveArticle(command: ArchiveArticleCommand): Promise<ArticleDetailDto> {
    return this.commands.execute(command);
  }

  restoreArticle(command: RestoreArticleCommand): Promise<ArticleDetailDto> {
    return this.commands.execute(command);
  }

  listArticles(
    query: ListArticlesQuery,
  ): Promise<PagedResult<ArticleSummaryDto>> {
    return this.queries.execute(query);
  }

  getArticle(query: GetArticleQuery): Promise<GetArticleResult> {
    return this.queries.execute(query);
  }

  listArticleRedirects(
    query: ListArticleRedirectsQuery,
  ): Promise<ArticleSlugRedirectDto[]> {
    return this.queries.execute(query);
  }

  deleteArticle(command: DeleteArticleCommand): Promise<void> {
    return this.commands.execute(command);
  }

  listAdminArticles(
    query: ListAdminArticlesQuery,
  ): Promise<PagedResult<ArticleSummaryDto>> {
    return this.queries.execute(query);
  }

  getAdminArticle(query: GetAdminArticleQuery): Promise<ArticleDetailDto> {
    return this.queries.execute(query);
  }

  createCategory(command: CreateCategoryCommand): Promise<CategoryDto> {
    return this.commands.execute(command);
  }

  updateCategory(command: UpdateCategoryCommand): Promise<CategoryDto> {
    return this.commands.execute(command);
  }

  deleteCategory(command: DeleteCategoryCommand): Promise<void> {
    return this.commands.execute(command);
  }

  listCategories(query: ListCategoriesQuery): Promise<CategoryDto[]> {
    return this.queries.execute(query);
  }

  createTag(command: CreateTagCommand): Promise<TagDto> {
    return this.commands.execute(command);
  }

  updateTag(command: UpdateTagCommand): Promise<TagDto> {
    return this.commands.execute(command);
  }

  deleteTag(command: DeleteTagCommand): Promise<void> {
    return this.commands.execute(command);
  }

  listTags(query: ListTagsQuery): Promise<TagDto[]> {
    return this.queries.execute(query);
  }

  subscribeNewsletter(
    command: SubscribeNewsletterCommand,
  ): Promise<NewsletterSubscriptionDto> {
    return this.commands.execute(command);
  }

  confirmNewsletter(
    command: ConfirmNewsletterCommand,
  ): Promise<NewsletterSubscriptionDto> {
    return this.commands.execute(command);
  }

  unsubscribeNewsletter(
    command: UnsubscribeNewsletterCommand,
  ): Promise<NewsletterActionDto> {
    return this.commands.execute(command);
  }

  listNewsletterSubscribers(
    query: ListNewsletterSubscribersQuery,
  ): Promise<NewsletterAdminListResult> {
    return this.queries.execute(query);
  }

  exportNewsletterSubscribers(
    query: ExportNewsletterSubscribersQuery,
  ): Promise<NewsletterCsvResult> {
    return this.queries.execute(query);
  }

  getNewsletterCounts(): Promise<{ pending: number; confirmed: number }> {
    return this.newsletter.getCounts();
  }

  getNewsletterSubscription(
    email: string,
  ): Promise<NewsletterExportState | null> {
    return this.newsletter.exportByEmail(email);
  }

  async suppressNewsletterForEmail(email: string): Promise<void> {
    await this.newsletter.suppressByEmail(email);
  }
}
