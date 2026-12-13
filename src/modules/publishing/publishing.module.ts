import { Module } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import { StorageModule } from '../../shared/storage/storage.module';
import { ClinicContentModule } from '../clinic-content/clinic-content.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ArticlePresenter } from './application/dto/article.presenter';
import { ConfirmNewsletterHandler } from './application/handlers/confirm-newsletter.handler';
import { CreateArticleHandler } from './application/handlers/create-article.handler';
import { CreateCategoryHandler } from './application/handlers/create-category.handler';
import { CreateTagHandler } from './application/handlers/create-tag.handler';
import { GetAdminArticleHandler } from './application/handlers/get-admin-article.handler';
import { GetArticleHandler } from './application/handlers/get-article.handler';
import { ListAdminArticlesHandler } from './application/handlers/list-admin-articles.handler';
import { ListArticlesHandler } from './application/handlers/list-articles.handler';
import { ListCategoriesHandler } from './application/handlers/list-categories.handler';
import { ListTagsHandler } from './application/handlers/list-tags.handler';
import { PublishArticleHandler } from './application/handlers/publish-article.handler';
import { UnpublishArticleHandler } from './application/handlers/unpublish-article.handler';
import { ArticleMediaCleanupJob } from './application/jobs/article-media-cleanup.job';
import { ArticleMediaService } from './application/services/article-media.service';
import { SubscribeNewsletterHandler } from './application/handlers/subscribe-newsletter.handler';
import { UnsubscribeNewsletterHandler } from './application/handlers/unsubscribe-newsletter.handler';
import { UpdateArticleHandler } from './application/handlers/update-article.handler';
import { UpdateCategoryHandler } from './application/handlers/update-category.handler';
import { UpdateTagHandler } from './application/handlers/update-tag.handler';
import { PublishingFacade } from './application/facades/publishing-facade';
import { PublishingFacadePort } from './application/facades/publishing-facade-port';
import { ArticleRepository } from './infrastructure/repositories/article.repository';
import { ArticleImageRepository } from './infrastructure/repositories/article-image.repository';
import { CategoryRepository } from './infrastructure/repositories/category.repository';
import { NewsletterRepository } from './infrastructure/repositories/newsletter.repository';
import { NewsletterTokenService } from './infrastructure/services/newsletter-token.service';
import { TagRepository } from './infrastructure/repositories/tag.repository';
import { AdminArticlesController } from './presentation/admin-articles.controller';
import { AdminArticleImagesController } from './presentation/admin-article-images.controller';
import { ArticlesController } from './presentation/articles.controller';
import { CategoriesController } from './presentation/categories.controller';
import { NewsletterController } from './presentation/newsletter.controller';
import { TagsController } from './presentation/tags.controller';

const HANDLERS = [
  CreateArticleHandler,
  UpdateArticleHandler,
  PublishArticleHandler,
  UnpublishArticleHandler,
  ListArticlesHandler,
  GetArticleHandler,
  ListAdminArticlesHandler,
  GetAdminArticleHandler,
  CreateCategoryHandler,
  UpdateCategoryHandler,
  ListCategoriesHandler,
  CreateTagHandler,
  UpdateTagHandler,
  ListTagsHandler,
  SubscribeNewsletterHandler,
  ConfirmNewsletterHandler,
  UnsubscribeNewsletterHandler,
];

/**
 * Publishing bounded context (schema: publishing) — M7 content path:
 * public article/taxonomy reads, staff authoring with draft reads, SEO
 * metadata, related feed, newsletter capture, and the three publishing
 * integration events.
 */
@Module({
  imports: [
    CqrsModule,
    ClinicContentModule,
    StorageModule,
    NotificationsModule,
  ],
  controllers: [
    ArticlesController,
    AdminArticlesController,
    AdminArticleImagesController,
    CategoriesController,
    TagsController,
    NewsletterController,
  ],
  providers: [
    ArticleRepository,
    ArticleImageRepository,
    ArticleMediaService,
    ArticleMediaCleanupJob,
    CategoryRepository,
    TagRepository,
    NewsletterRepository,
    NewsletterTokenService,
    ArticlePresenter,
    ...HANDLERS,
    PublishingFacade,
    { provide: PublishingFacadePort, useExisting: PublishingFacade },
  ],
  exports: [PublishingFacadePort],
})
export class PublishingModule {}
