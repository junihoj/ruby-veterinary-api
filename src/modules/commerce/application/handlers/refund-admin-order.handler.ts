import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { OrderRepository } from '../../infrastructure/repositories/order.repository';
import { RefundAdminOrderCommand } from '../commands/refund-admin-order.command';
import { OrderRefundDto } from '../dto/commerce.responses.dto';
import { notFound } from '../errors';
import { RefundService } from '../services/refund.service';

/**
 * POST /admin/orders/{id}/refunds (M11). Amount omitted refunds the full
 * remaining captured balance; the ledger row and totals converge only on a
 * confirmed provider refund. `Idempotency-Key` makes retries safe.
 */
@CommandHandler(RefundAdminOrderCommand)
export class RefundAdminOrderHandler implements ICommandHandler<RefundAdminOrderCommand> {
  constructor(
    private readonly orders: OrderRepository,
    private readonly refunds: RefundService,
  ) {}

  async execute(command: RefundAdminOrderCommand): Promise<OrderRefundDto> {
    const orderId = PrefixedId.tryAnyToUuid(command.orderId);
    if (!orderId) throw notFound('Order not found.');
    const order = await this.orders.findForPayment(orderId);
    if (!order) throw notFound('Order not found.');

    return this.refunds.request({
      orderId,
      amount: command.input.amount,
      reason: command.input.reason,
      restock: command.input.restock ?? false,
      requestedBy: command.actorUserId,
      idempotencyKey: command.idempotencyKey,
    });
  }
}
