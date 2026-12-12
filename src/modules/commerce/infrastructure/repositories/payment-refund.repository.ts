import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../../generated/prisma/client';
import { PrismaService } from '../../../../prisma/prisma.service';
import { appendStockMovement } from './stock-ledger';

export interface RefundRow {
  id: string;
  paymentId: string;
  orderId: string;
  amount: string;
  reason: string;
  status: string;
  providerRef: string | null;
  requestedBy: string;
  idempotencyKey: string | null;
  failureReason: string | null;
  createdAt: Date;
  processedAt: Date | null;
}

function toRow(row: {
  id: string;
  paymentId: string;
  orderId: string;
  amount: unknown;
  reason: string;
  status: string;
  providerRef: string | null;
  requestedBy: string;
  idempotencyKey: string | null;
  failureReason: string | null;
  createdAt: Date;
  processedAt: Date | null;
}): RefundRow {
  return { ...row, amount: String(row.amount) };
}

/**
 * `commerce.payment_refunds` ledger (M11). Every refund row is created
 * `pending`, then converged by the API response or a provider webhook. Totals
 * (`payments.refunded_amount`, `orders.refunded_total`, order/payment status)
 * are updated in the same transaction as the row, so reads never see a
 * half-applied refund.
 */
@Injectable()
export class PaymentRefundRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findByIdempotencyKey(key: string): Promise<RefundRow | null> {
    const row = await this.prisma.paymentRefund.findUnique({
      where: { idempotencyKey: key },
    });
    return row ? toRow(row) : null;
  }

  async findByProviderRef(providerRef: string): Promise<RefundRow | null> {
    const row = await this.prisma.paymentRefund.findFirst({
      where: { providerRef },
    });
    return row ? toRow(row) : null;
  }

  async listByOrder(orderId: string): Promise<RefundRow[]> {
    const rows = await this.prisma.paymentRefund.findMany({
      where: { orderId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return rows.map(toRow);
  }

  async findPendingByPayment(paymentId: string): Promise<RefundRow | null> {
    const row = await this.prisma.paymentRefund.findFirst({
      where: { paymentId, status: 'pending' },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return row ? toRow(row) : null;
  }

  async pendingTotal(paymentId: string): Promise<number> {
    const result = await this.prisma.paymentRefund.aggregate({
      where: { paymentId, status: 'pending' },
      _sum: { amount: true },
    });
    return Number(result._sum.amount ?? 0);
  }

  async create(input: {
    paymentId: string;
    orderId: string;
    amount: string;
    reason: string;
    requestedBy: string;
    idempotencyKey: string | null;
  }): Promise<RefundRow> {
    const row = await this.prisma.paymentRefund.create({ data: input });
    return toRow(row);
  }

  /** Pending → succeeded. Converges payment and order totals atomically. */
  async markSucceeded(
    refundId: string,
    providerRef: string,
    restock: boolean,
  ): Promise<{ refund: RefundRow; full: boolean } | null> {
    return this.prisma.$transaction(async (tx) => {
      const claimed = await tx.paymentRefund.updateMany({
        where: { id: refundId, status: 'pending' },
        data: {
          status: 'succeeded',
          providerRef,
          processedAt: new Date(),
        },
      });
      if (claimed.count === 0) return null;

      const refund = await tx.paymentRefund.findUniqueOrThrow({
        where: { id: refundId },
      });
      const amount = Number(refund.amount);

      const payment = await tx.payment.update({
        where: { id: refund.paymentId },
        data: { refundedAmount: { increment: amount } },
      });
      const refundedAmount = Number(payment.refundedAmount);
      const paymentAmount = Number(payment.amount);
      const full = refundedAmount >= paymentAmount;

      await tx.payment.update({
        where: { id: payment.id },
        data: { status: full ? 'refunded' : 'partially_refunded' },
      });
      await tx.order.update({
        where: { id: refund.orderId },
        data: {
          refundedTotal: { increment: amount },
          ...(full ? { status: 'refunded' } : {}),
        },
      });

      if (restock) {
        await this.restockOrder(tx, refund.orderId, refund.requestedBy);
      }
      return { refund: toRow(refund), full };
    });
  }

  async markFailed(refundId: string, failureReason: string): Promise<boolean> {
    const result = await this.prisma.paymentRefund.updateMany({
      where: { id: refundId, status: 'pending' },
      data: {
        status: 'failed',
        failureReason,
        processedAt: new Date(),
      },
    });
    return result.count > 0;
  }

  /** Explicit restock for returned physical goods (never automatic). */
  private async restockOrder(
    tx: Prisma.TransactionClient,
    orderId: string,
    actorUserId: string,
  ): Promise<void> {
    const items = await tx.orderItem.findMany({
      where: { orderId },
      select: {
        variantId: true,
        quantity: true,
        components: { select: { variantId: true, quantity: true } },
        product: { select: { isVirtual: true, isDownloadable: true } },
      },
    });
    for (const item of items) {
      if (item.product.isVirtual || item.product.isDownloadable) continue;
      if (item.components.length > 0) {
        for (const component of item.components) {
          const units = component.quantity * item.quantity;
          const updated = await tx.$queryRaw<Array<{ stock_quantity: number }>>`
            UPDATE commerce.product_variants
               SET stock_quantity = stock_quantity + ${units}
             WHERE id = ${component.variantId}::uuid
             RETURNING stock_quantity`;
          if (updated[0]) {
            await appendStockMovement(tx, {
              variantId: component.variantId,
              delta: units,
              resultingQuantity: updated[0].stock_quantity,
              reasonCode: 'return',
              actorUserId,
            });
          }
        }
      } else if (item.variantId) {
        const updated = await tx.$queryRaw<Array<{ stock_quantity: number }>>`
          UPDATE commerce.product_variants
             SET stock_quantity = stock_quantity + ${item.quantity}
           WHERE id = ${item.variantId}::uuid
           RETURNING stock_quantity`;
        if (updated[0]) {
          await appendStockMovement(tx, {
            variantId: item.variantId,
            delta: item.quantity,
            resultingQuantity: updated[0].stock_quantity,
            reasonCode: 'return',
            actorUserId,
          });
        }
      }
    }
  }
}
