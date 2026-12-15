import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { badRequest } from '../errors';
import {
  ExportNewsletterSubscribersQuery,
  parseNewsletterFilters,
} from '../queries/newsletter-admin.queries';
import { NewsletterRepository } from '../../infrastructure/repositories/newsletter.repository';

export interface NewsletterCsvResult {
  csv: string;
  rowCount: number;
  filters: {
    status?: string;
    q?: string;
    source?: string;
    from?: string;
    to?: string;
  };
}

export function csvCell(value: string | null | undefined): string {
  let text = value ?? '';
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

@QueryHandler(ExportNewsletterSubscribersQuery)
export class ExportNewsletterSubscribersHandler implements IQueryHandler<ExportNewsletterSubscribersQuery> {
  constructor(private readonly subscribers: NewsletterRepository) {}

  async execute(
    query: ExportNewsletterSubscribersQuery,
  ): Promise<NewsletterCsvResult> {
    const filters = parseNewsletterFilters(query.filters, badRequest);
    const rows = await this.subscribers.listAdminAll(filters);

    const lines = [
      'email,status,source,consented_at,confirmed_at,created_at',
      ...rows.map((row) =>
        [
          csvCell(row.email),
          csvCell(row.status),
          csvCell(row.source),
          csvCell(row.consentedAt.toISOString()),
          csvCell(row.confirmedAt?.toISOString() ?? ''),
          csvCell(row.createdAt.toISOString()),
        ].join(','),
      ),
    ];

    return {
      csv: `${lines.join('\r\n')}\r\n`,
      rowCount: rows.length,
      filters: {
        ...(query.filters.status ? { status: query.filters.status } : {}),
        ...(query.filters.q ? { q: query.filters.q } : {}),
        ...(query.filters.source ? { source: query.filters.source } : {}),
        ...(query.filters.from ? { from: query.filters.from } : {}),
        ...(query.filters.to ? { to: query.filters.to } : {}),
      },
    };
  }
}
