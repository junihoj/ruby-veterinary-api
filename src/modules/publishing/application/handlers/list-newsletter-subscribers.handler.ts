import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { parseCursor } from '../../../../shared/cross-cutting/pagination';
import { badRequest } from '../errors';
import {
  ListNewsletterSubscribersQuery,
  parseNewsletterFilters,
} from '../queries/newsletter-admin.queries';
import { NewsletterRepository } from '../../infrastructure/repositories/newsletter.repository';
import {
  NewsletterAdminCountsDto,
  NewsletterAdminSubscriberDto,
} from '../dto/publishing.responses.dto';

export interface NewsletterAdminListResult {
  data: NewsletterAdminSubscriberDto[];
  nextCursor: string | null;
  hasMore: boolean;
  counts: NewsletterAdminCountsDto;
}

@QueryHandler(ListNewsletterSubscribersQuery)
export class ListNewsletterSubscribersHandler implements IQueryHandler<ListNewsletterSubscribersQuery> {
  constructor(private readonly subscribers: NewsletterRepository) {}

  async execute(
    query: ListNewsletterSubscribersQuery,
  ): Promise<NewsletterAdminListResult> {
    const filters = parseNewsletterFilters(query.filters, badRequest);
    const cursor = parseCursor(query.cursor);
    let rows: Awaited<ReturnType<NewsletterRepository['listAdmin']>>;
    try {
      rows = await this.subscribers.listAdmin(query.limit, cursor, filters);
    } catch (error) {
      if (error instanceof Error && error.message === 'invalid-cursor') {
        throw badRequest('Invalid cursor.');
      }
      throw error;
    }
    const hasMore = rows.length > query.limit;
    const page = hasMore ? rows.slice(0, query.limit) : rows;
    const last = page[page.length - 1];
    const counts = await this.subscribers.adminCounts(filters);
    return {
      data: page.map((row) => ({
        id: PrefixedId.format('newsletterSubscriber', row.id),
        email: row.email,
        status: row.status,
        source: row.source,
        consentedAt: row.consentedAt.toISOString(),
        confirmedAt: row.confirmedAt?.toISOString() ?? null,
        createdAt: row.createdAt.toISOString(),
      })),
      nextCursor:
        hasMore && last
          ? PrefixedId.format('newsletterSubscriber', last.id)
          : null,
      hasMore,
      counts,
    };
  }
}
