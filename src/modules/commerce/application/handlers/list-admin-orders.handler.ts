import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { ListAdminOrdersQuery } from '../queries/list-admin-orders.query';
import { AdminOrderSummaryDto } from '../dto/commerce.responses.dto';
import {
  toAdminOrderSummary,
  type AdminOrderRow,
} from '../dto/commerce-admin.mapper';
import { OrderRepository } from '../../infrastructure/repositories/order.repository';
import type { PagedResult } from '../facades/commerce-facade-port';

/** GET /admin/orders (M11) — newest first, keyset paginated. */
@QueryHandler(ListAdminOrdersQuery)
export class ListAdminOrdersHandler implements IQueryHandler<ListAdminOrdersQuery> {
  constructor(private readonly orders: OrderRepository) {}

  async execute(
    query: ListAdminOrdersQuery,
  ): Promise<PagedResult<AdminOrderSummaryDto>> {
    const rows = await this.orders.listAdmin({
      ...query.filters,
      from: query.filters.from ? new Date(query.filters.from) : undefined,
      to: query.filters.to ? new Date(query.filters.to) : undefined,
      limit: query.limit,
      cursor: query.cursor,
    });
    const hasMore = rows.length > query.limit;
    const page = hasMore ? rows.slice(0, query.limit) : rows;
    return {
      data: page.map((row) =>
        toAdminOrderSummary(row as unknown as AdminOrderRow),
      ),
      nextCursor: hasMore ? page[page.length - 1].id : null,
      hasMore,
    };
  }
}
