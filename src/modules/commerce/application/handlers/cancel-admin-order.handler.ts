import { CommandHandler, ICommandHandler, QueryBus } from '@nestjs/cqrs';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { OrderRepository } from '../../infrastructure/repositories/order.repository';
import { CancelAdminOrderCommand } from '../commands/cancel-admin-order.command';
import { AdminOrderDetailDto } from '../dto/commerce.responses.dto';
import { notFound } from '../errors';
import { GetAdminOrderQuery } from '../queries/get-admin-order.query';
import { CancelOrderService } from '../services/cancel-order.service';

/**
 * POST /admin/orders/{id}/cancel (M11). Unpaid orders release their hold;
 * paid/fulfilling orders go through the refund ledger; fulfilled orders are
 * refused (409 ORDER_NOT_CANCELLABLE). Safe to repeat.
 */
@CommandHandler(CancelAdminOrderCommand)
export class CancelAdminOrderHandler implements ICommandHandler<CancelAdminOrderCommand> {
  constructor(
    private readonly orders: OrderRepository,
    private readonly cancel: CancelOrderService,
    private readonly queries: QueryBus,
  ) {}

  async execute(
    command: CancelAdminOrderCommand,
  ): Promise<AdminOrderDetailDto> {
    const orderId = PrefixedId.tryAnyToUuid(command.orderId);
    if (!orderId) throw notFound('Order not found.');
    const order = await this.orders.findForPayment(orderId);
    if (!order) throw notFound('Order not found.');

    await this.cancel.cancel({
      orderId,
      reason: command.input.reason,
      restock: command.input.restock ?? false,
      requestedBy: command.actorUserId,
      idempotencyKey: null,
    });

    return this.queries.execute(new GetAdminOrderQuery(command.orderId));
  }
}
