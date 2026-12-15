import { NewsletterAdminFilters } from '../../infrastructure/repositories/newsletter.repository';

export interface RawNewsletterFilters {
  status?: string;
  q?: string;
  source?: string;
  from?: string;
  to?: string;
}

export class ListNewsletterSubscribersQuery {
  constructor(
    public readonly limit: number,
    public readonly cursor?: string,
    public readonly filters: RawNewsletterFilters = {},
  ) {}
}

export class ExportNewsletterSubscribersQuery {
  constructor(public readonly filters: RawNewsletterFilters = {}) {}
}

export function parseNewsletterFilters(
  raw: RawNewsletterFilters,
  badRequest: (message: string) => Error,
): NewsletterAdminFilters {
  const filters: NewsletterAdminFilters = {};
  if (raw.status !== undefined && raw.status !== '') {
    if (!['pending', 'confirmed', 'unsubscribed'].includes(raw.status)) {
      throw badRequest('Invalid status filter.');
    }
    filters.status = raw.status;
  }
  if (raw.q !== undefined && raw.q.trim() !== '') {
    filters.q = raw.q.trim();
  }
  if (raw.source !== undefined && raw.source.trim() !== '') {
    filters.source = raw.source.trim();
  }
  if (raw.from !== undefined && raw.from !== '') {
    const from = new Date(raw.from);
    if (Number.isNaN(from.getTime())) throw badRequest('Invalid from date.');
    filters.from = from;
  }
  if (raw.to !== undefined && raw.to !== '') {
    const to = new Date(raw.to);
    if (Number.isNaN(to.getTime())) throw badRequest('Invalid to date.');
    filters.to = to;
  }
  if (
    filters.from &&
    filters.to &&
    filters.from.getTime() > filters.to.getTime()
  ) {
    throw badRequest('from must not be after to.');
  }
  return filters;
}
