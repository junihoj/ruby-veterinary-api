import { QueryHandler, IQueryHandler } from '@nestjs/cqrs';
import { ListServicesQuery } from '../queries/list-services.query';
import { ServiceRepository } from '../../infrastructure/repositories/service.repository';
import { ServiceSummaryDto } from '../dto/clinic-content.dto';
import { parseCursor } from '../../../../shared/cross-cutting/pagination';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { ObjectStoragePort } from '../../../../shared/storage/object-storage.port';
import { presentImage } from '../dto/image-presenter';

@QueryHandler(ListServicesQuery)
export class ListServicesHandler implements IQueryHandler<ListServicesQuery> {
  constructor(
    private readonly services: ServiceRepository,
    private readonly storage: ObjectStoragePort,
  ) {}

  async execute(query: ListServicesQuery): Promise<{
    data: ServiceSummaryDto[];
    nextCursor: string | null;
    hasMore: boolean;
  }> {
    const rows = await this.services.findPublished(
      query.limit,
      parseCursor(query.cursor),
    );
    const hasMore = rows.length > query.limit;
    const page = hasMore ? rows.slice(0, query.limit) : rows;

    const data = await Promise.all(
      page.map(async (row) => ({
        id: PrefixedId.format('service', row.id),
        name: row.name,
        slug: row.slug,
        summary: row.summary,
        baselinePrice: row.baselinePrice ? String(row.baselinePrice) : null,
        currency: row.currency,
        category: row.category,
        featured: row.featured,
        image: await presentImage(this.storage, {
          key: row.imageObjectKey,
          widthPx: row.imageWidthPx,
          heightPx: row.imageHeightPx,
          altText: row.imageAltText,
          decorative: row.imageDecorative,
          status: row.imageStatus,
          renditions: row.imageRenditions,
        }),
      })),
    );

    return {
      data,
      nextCursor: hasMore
        ? PrefixedId.format('service', page[page.length - 1].id)
        : null,
      hasMore,
    };
  }
}
