import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { ListFulfilmentsQuery } from '../queries/list-fulfilments.query';
import { FulfilmentQueueItemDto } from '../dto/commerce.responses.dto';
import {
  toFulfilmentQueueItem,
  type FulfilmentQueueRow,
} from '../dto/commerce-admin.mapper';
import { FulfilmentRepository } from '../../infrastructure/repositories/fulfilment.repository';
import type { PagedResult } from '../facades/commerce-facade-port';

/** GET /admin/fulfilments (M11) — staff queue with composite pick lists. */
@QueryHandler(ListFulfilmentsQuery)
export class ListFulfilmentsHandler implements IQueryHandler<ListFulfilmentsQuery> {
  constructor(private readonly fulfilments: FulfilmentRepository) {}

  async execute(
    query: ListFulfilmentsQuery,
  ): Promise<PagedResult<FulfilmentQueueItemDto>> {
    const rows = await this.fulfilments.list({
      ...query.filters,
      limit: query.limit,
      cursor: query.cursor,
    });
    const hasMore = rows.length > query.limit;
    const page = hasMore ? rows.slice(0, query.limit) : rows;
    const data = await Promise.all(
      page.map(async (row) =>
        toFulfilmentQueueItem(
          row as unknown as FulfilmentQueueRow,
          await this.fulfilments.itemsForOrder(row.orderId),
        ),
      ),
    );
    return {
      data,
      nextCursor: hasMore ? page[page.length - 1].id : null,
      hasMore,
    };
  }
}
