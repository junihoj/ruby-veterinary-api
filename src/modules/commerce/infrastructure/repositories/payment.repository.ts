import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../../generated/prisma/client';
import { PrismaService } from '../../../../prisma/prisma.service';
import { appendStockMovement } from './stock-ledger';

export interface PaymentRow {
  id: string;
  orderId: string;
  userId: string;
  gateway: string;
  gatewayPaymentRef: string;
  status: string;
  amount: string;
  currency: string;
  authorizationCode: string | null;
  refundedAmount: string;
}

export interface CaptureResult {
  captured: boolean;
  grantIds: string[];
  productIds: string[];
}

/**
 * Payment lifecycle writes (commerce.md payments). All transitions are
 * conditional (`pending → …` only), so duplicate or late webhook events are
 * no-ops. `confirmCapture` is the shared capture path used by the webhook and
 * durable subscription renewals.
 */
@Injectable()
export class PaymentRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findByGatewayRef(
    gatewayPaymentRef: string,
  ): Promise<PaymentRow | null> {
    if (!gatewayPaymentRef) return null;
    const row = await this.prisma.payment.findFirst({
      where: { gatewayPaymentRef },
      select: {
        id: true,
        orderId: true,
        gateway: true,
        gatewayPaymentRef: true,
        status: true,
        amount: true,
        currency: true,
        authorizationCode: true,
        refundedAmount: true,
        order: { select: { userId: true } },
      },
    });
    return row
      ? {
          id: row.id,
          orderId: row.orderId,
          userId: row.order.userId,
          gateway: row.gateway,
          gatewayPaymentRef: row.gatewayPaymentRef,
          status: row.status,
          amount: row.amount.toString(),
          currency: row.currency,
          authorizationCode: row.authorizationCode,
          refundedAmount: row.refundedAmount.toString(),
        }
      : null;
  }

  async findPendingByOrder(orderId: string) {
    return this.prisma.payment.findFirst({
      where: { orderId, status: 'pending' },
      select: {
        id: true,
        amount: true,
        currency: true,
        gatewayPaymentRef: true,
      },
    });
  }

  async findById(paymentId: string) {
    const row = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      include: { order: { select: { id: true, userId: true } } },
    });
    return row ? { ...row, amount: row.amount.toString() } : null;
  }

  async listByOrder(orderId: string) {
    return this.prisma.payment.findMany({
      where: { orderId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
  }

  /** M11: creates the pending row for an issued hosted-checkout session. */
  async createPendingWithSession(input: {
    orderId: string;
    gateway: string;
    gatewayPaymentRef: string;
    amount: string;
    currency: string;
    checkoutUrl: string;
    idempotencyKey?: string | null;
  }): Promise<string> {
    const row = await this.prisma.payment.create({
      data: {
        orderId: input.orderId,
        gateway: input.gateway,
        gatewayPaymentRef: input.gatewayPaymentRef,
        status: 'pending',
        amount: input.amount,
        currency: input.currency,
        checkoutUrl: input.checkoutUrl,
        ...(input.idempotencyKey
          ? { idempotencyKey: input.idempotencyKey }
          : {}),
      },
      select: { id: true },
    });
    return row.id;
  }

  async findCapturedByOrder(orderId: string) {
    return this.prisma.payment.findFirst({
      where: { orderId, status: { in: ['captured', 'partially_refunded'] } },
      select: {
        id: true,
        amount: true,
        currency: true,
        refundedAmount: true,
        gatewayPaymentRef: true,
        status: true,
        authorizationCode: true,
        gateway: true,
      },
    });
  }

  async setCheckoutUrl(paymentId: string, checkoutUrl: string): Promise<void> {
    await this.prisma.payment.updateMany({
      where: { id: paymentId },
      data: { checkoutUrl },
    });
  }

  /**
   * `payment_succeeded`: pending → captured, reserved stock settles, one
   * download grant per paid downloadable line, a digital fulfilment completes
   * immediately, and the order (pending_payment | awaiting_payment) becomes
   * paid. Returns false when the payment was not pending (already processed).
   */
  async confirmCapture(
    paymentId: string,
    orderId: string,
    options: {
      providerEventId?: string | null;
      authorizationCode?: string | null;
    } = {},
  ): Promise<CaptureResult> {
    return this.prisma.$transaction(async (tx) => {
      const claimed = await tx.payment.updateMany({
        where: { id: paymentId, status: 'pending' },
        data: {
          status: 'captured',
          capturedAt: new Date(),
          ...(options.providerEventId
            ? { providerEventId: options.providerEventId }
            : {}),
          ...(options.authorizationCode
            ? { authorizationCode: options.authorizationCode }
            : {}),
        },
      });
      if (claimed.count === 0) {
        return { captured: false, grantIds: [], productIds: [] };
      }

      await tx.order.updateMany({
        where: {
          id: orderId,
          status: { in: ['pending_payment', 'awaiting_payment'] },
        },
        data: {
          status: 'paid',
          paidAt: new Date(),
          reservationExpiresAt: null,
        },
      });

      const items = await tx.orderItem.findMany({
        where: { orderId },
        include: {
          components: true,
          product: {
            select: {
              isDownloadable: true,
              downloadFiles: {
                where: { deletedAt: null },
                select: { id: true },
                take: 1,
              },
            },
          },
        },
      });

      // Settle stock exactly where it was reserved: component variants for
      // composite lines, the line variant otherwise. Each settlement appends a
      // `sale` movement so the ledger reconciles to on-hand stock (M12).
      for (const item of items) {
        if (item.components.length > 0) {
          for (const component of item.components) {
            const units = component.quantity * item.quantity;
            const updated = await tx.$queryRaw<
              Array<{ stock_quantity: number }>
            >`
              UPDATE commerce.product_variants
                 SET stock_quantity = stock_quantity - ${units},
                     stock_reserved = GREATEST(stock_reserved - ${units}, 0)
               WHERE id = ${component.variantId}::uuid
                 AND stock_reserved >= ${units}
               RETURNING stock_quantity`;
            if (updated[0]) {
              await appendStockMovement(tx, {
                variantId: component.variantId,
                delta: -units,
                resultingQuantity: updated[0].stock_quantity,
                reasonCode: 'sale',
              });
            }
          }
        } else if (item.variantId) {
          const updated = await tx.$queryRaw<Array<{ stock_quantity: number }>>`
            UPDATE commerce.product_variants
               SET stock_quantity = stock_quantity - ${item.quantity},
                   stock_reserved = GREATEST(stock_reserved - ${item.quantity}, 0)
             WHERE id = ${item.variantId}::uuid
               AND stock_reserved >= ${item.quantity}
             RETURNING stock_quantity`;
          if (updated[0]) {
            await appendStockMovement(tx, {
              variantId: item.variantId,
              delta: -item.quantity,
              resultingQuantity: updated[0].stock_quantity,
              reasonCode: 'sale',
            });
          }
        }
      }

      const grantItems = items.filter(
        (item) =>
          item.product.isDownloadable && item.product.downloadFiles.length > 0,
      );
      if (grantItems.length > 0) {
        await tx.productDownloadGrant.createMany({
          data: grantItems.map((item) => ({
            orderItemId: item.id,
            productId: item.productId,
          })),
          skipDuplicates: true,
        });
      }
      const grants = grantItems.length
        ? await tx.productDownloadGrant.findMany({
            where: { orderItem: { orderId } },
            select: { id: true, productId: true },
          })
        : [];

      // Digital fulfilment completes automatically at capture and records the
      // same transition history as a staff action (M11).
      const digital = await tx.fulfilment.findFirst({
        where: { orderId, method: 'digital' },
      });
      if (digital && digital.status !== 'delivered') {
        await tx.fulfilment.update({
          where: { id: digital.id },
          data: { status: 'delivered', completedAt: new Date() },
        });
        await tx.fulfilmentEvent.create({
          data: {
            fulfilmentId: digital.id,
            orderId,
            fromStatus: digital.status,
            toStatus: 'delivered',
            metadata: { automatic: true, reason: 'payment_captured' },
          },
        });
        await tx.order.updateMany({
          where: { id: orderId, status: 'paid' },
          data: { status: 'fulfilled' },
        });
      }

      return {
        captured: true,
        grantIds: grants.map((grant) => grant.id),
        productIds: grants.map((grant) => grant.productId),
      };
    });
  }

  /**
   * `payment_failed`: pending → failed, order cancelled, reservation released
   * honestly for both plain variants and composite components.
   */
  async failPending(
    paymentId: string,
    orderId: string,
    failureCode: string,
    failureReason: string | null = null,
  ): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const claimed = await tx.payment.updateMany({
        where: { id: paymentId, status: 'pending' },
        data: {
          status: 'failed',
          failureCode,
          ...(failureReason ? { failureReason } : {}),
        },
      });
      if (claimed.count === 0) return false;

      const order = await tx.order.updateMany({
        where: {
          id: orderId,
          status: { in: ['pending_payment', 'awaiting_payment'] },
        },
        data: {
          status: 'cancelled',
          cancelledAt: new Date(),
          cancelReason: failureCode,
          reservationExpiresAt: null,
        },
      });
      if (order.count > 0) {
        await this.releaseReservations(tx, orderId);
      }
      return true;
    });
  }

  /**
   * Cancels a held or awaiting-payment order and releases its reservation.
   * Does not call the provider; when a captured payment exists the caller must
   * route it through the refund ledger. Returns the captured payment id (if
   * any) so the caller can refund.
   */
  async cancelOrder(
    orderId: string,
    reason: string,
    statuses: string[] = [
      'pending_payment',
      'awaiting_prescription',
      'awaiting_payment',
    ],
    restock = false,
  ): Promise<{ cancelled: boolean; capturedPaymentId: string | null }> {
    return this.prisma.$transaction(async (tx) => {
      const captured = await tx.payment.findFirst({
        where: { orderId, status: { in: ['captured', 'partially_refunded'] } },
        select: { id: true },
      });
      const claimed = await tx.order.updateMany({
        where: { id: orderId, status: { in: statuses } },
        data: {
          status: 'cancelled',
          cancelledAt: new Date(),
          cancelReason: reason,
          reservationExpiresAt: null,
        },
      });
      if (claimed.count === 0)
        return { cancelled: false, capturedPaymentId: null };

      if (captured) {
        // Capture already settled stock; a refund/restock decision is handled
        // by the refund ledger. Never double-release here.
        await tx.fulfilment.updateMany({
          where: {
            orderId,
            status: { notIn: ['delivered', 'picked_up', 'cancelled'] },
          },
          data: {
            status: 'cancelled',
            cancelledAt: new Date(),
            cancelReason: reason,
          },
        });
        return { cancelled: true, capturedPaymentId: captured.id };
      }

      await tx.payment.updateMany({
        where: { orderId, status: 'pending' },
        data: { status: 'failed', failureCode: reason },
      });
      // Restocking is only relevant when the goods left the clinic. Before
      // capture the stock is *reserved*, so cancellation always releases it.
      void restock;
      await this.releaseReservations(tx, orderId);
      return { cancelled: true, capturedPaymentId: null };
    });
  }

  /** Claims `awaiting_prescription → awaiting_payment` (idempotent). */
  async markAwaitingPayment(
    orderId: string,
    reservationExpiresAt: Date,
  ): Promise<boolean> {
    const claimed = await this.prisma.order.updateMany({
      where: { id: orderId, status: 'awaiting_prescription' },
      data: { status: 'awaiting_payment', reservationExpiresAt },
    });
    return claimed.count > 0;
  }

  /** An order that was captured before approval (legacy) flips straight to paid. */
  async releaseCapturedHeldOrder(orderId: string): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const captured = await tx.payment.findFirst({
        where: { orderId, status: 'captured' },
        select: { id: true },
      });
      if (!captured) return false;
      const claimed = await tx.order.updateMany({
        where: { id: orderId, status: 'awaiting_prescription' },
        data: { status: 'paid', paidAt: new Date() },
      });
      return claimed.count > 0;
    });
  }

  /** Records the provider authorization captured from a successful payment. */
  async recordAuthorization(
    paymentId: string,
    authorizationCode: string,
  ): Promise<void> {
    await this.prisma.payment.updateMany({
      where: { id: paymentId },
      data: { authorizationCode },
    });
  }

  /** Orders whose payment/reservation window has elapsed (M11 expiry scan). */
  async listExpiredOrders(now: Date, limit = 100) {
    return this.prisma.order.findMany({
      where: {
        status: { in: ['pending_payment', 'awaiting_payment'] },
        reservationExpiresAt: { lte: now },
      },
      select: {
        id: true,
        userId: true,
        hasRxLines: true,
        status: true,
      },
      orderBy: { reservationExpiresAt: 'asc' },
      take: limit,
    });
  }

  /** Order payment session retry scan: awaiting payment with no pending row. */
  async listAwaitingPaymentWithoutSession(limit = 50) {
    return this.prisma.order.findMany({
      where: {
        status: 'awaiting_payment',
        payments: { none: { status: 'pending' } },
      },
      select: { id: true, userId: true },
      orderBy: { updatedAt: 'asc' },
      take: limit,
    });
  }

  /** Stale pending payments for provider reconciliation (M11 hourly job). */
  async listPendingForReconciliation(olderThan: Date, limit = 100) {
    return this.prisma.payment.findMany({
      where: { status: 'pending', createdAt: { lte: olderThan } },
      select: {
        id: true,
        orderId: true,
        gateway: true,
        gatewayPaymentRef: true,
        amount: true,
        currency: true,
      },
      orderBy: { createdAt: 'asc' },
      take: limit,
    });
  }

  private async releaseReservations(
    tx: Prisma.TransactionClient,
    orderId: string,
  ): Promise<void> {
    const items = await tx.orderItem.findMany({
      where: { orderId },
      select: {
        variantId: true,
        quantity: true,
        components: { select: { variantId: true, quantity: true } },
      },
    });
    for (const item of items) {
      if (item.components.length > 0) {
        for (const component of item.components) {
          const units = component.quantity * item.quantity;
          await tx.$executeRaw`
            UPDATE commerce.product_variants
               SET stock_reserved = GREATEST(stock_reserved - ${units}, 0)
             WHERE id = ${component.variantId}::uuid
               AND stock_reserved >= ${units}`;
        }
      } else if (item.variantId) {
        await tx.$executeRaw`
          UPDATE commerce.product_variants
             SET stock_reserved = GREATEST(stock_reserved - ${item.quantity}, 0)
           WHERE id = ${item.variantId}::uuid
             AND stock_reserved >= ${item.quantity}`;
      }
    }
  }
}
