import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { PharmacyFacadePort } from '../../../pharmacy-authorisation/application/facades/pharmacy-facade-port';
import { GetAdminOrderQuery } from '../queries/get-admin-order.query';
import { AdminOrderDetailDto } from '../dto/commerce.responses.dto';
import { toAdminOrderDetail } from '../dto/commerce-admin.mapper';
import { notFound } from '../errors';
import { OrderRepository } from '../../infrastructure/repositories/order.repository';

/** GET /admin/orders/{id} (M11) — full staff detail incl. pharmacy status. */
@QueryHandler(GetAdminOrderQuery)
export class GetAdminOrderHandler implements IQueryHandler<GetAdminOrderQuery> {
  constructor(
    private readonly orders: OrderRepository,
    private readonly pharmacy: PharmacyFacadePort,
  ) {}

  async execute(query: GetAdminOrderQuery): Promise<AdminOrderDetailDto> {
    const orderId = PrefixedId.tryAnyToUuid(query.orderId);
    const row = orderId ? await this.orders.findAdminDetail(orderId) : null;
    if (!orderId || !row) throw notFound('Order not found.');

    let prescriptionStatus: string | null = null;
    try {
      prescriptionStatus = await this.pharmacy.getOrderStatus(orderId);
    } catch {
      // Pharmacy read failure must not hide an order from staff.
    }
    return toAdminOrderDetail(row, prescriptionStatus);
  }
}
