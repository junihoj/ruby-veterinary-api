import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { ArticleRepository } from '../../infrastructure/repositories/article.repository';
import { ListArticleRedirectsQuery } from '../queries/list-article-redirects.query';
import { ArticleSlugRedirectDto } from '../dto/publishing.responses.dto';

@QueryHandler(ListArticleRedirectsQuery)
export class ListArticleRedirectsHandler implements IQueryHandler<ListArticleRedirectsQuery> {
  constructor(private readonly articles: ArticleRepository) {}

  execute(): Promise<ArticleSlugRedirectDto[]> {
    return this.articles.listPublishedSlugRedirects();
  }
}
