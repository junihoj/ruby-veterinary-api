import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../prisma/prisma.service';

/**
 * Commerce privacy reads/actions (M14): data-export section (orders,
 * subscriptions, payments/refunds, download grants; no card data) and
 * retention-aware account deletion (cancel subscriptions, revoke grants,
 * retain financial records).
 */
@Injectable()
export class CommerceAccountDataRepository {
  constructor(private readonly prisma: PrismaService) {}

  async exportByUserId(userId: string) {
    const [orders, subscriptions, grants] = await Promise.all([
      this.prisma.order.findMany({
        where: { userId },
        orderBy: [{ placedAt: 'desc' }, { id: 'desc' }],
        include: {
          items: {
            include: {
              product: { select: { name: true, slug: true } },
              variant: { select: { name: true } },
            },
          },
          fulfilments: {
            include: {
              events: { orderBy: [{ createdAt: 'asc' }] },
            },
          },
          payments: { orderBy: [{ createdAt: 'asc' }] },
          refunds: { orderBy: [{ createdAt: 'asc' }] },
        },
      }),
      this.prisma.subscription.findMany({
        where: { userId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include: {
          product: { select: { name: true, slug: true } },
          variant: { select: { name: true } },
        },
      }),
      this.prisma.productDownloadGrant.findMany({
        where: { orderItem: { order: { userId } } },
        orderBy: [{ createdAt: 'asc' }],
      }),
    ]);

    return {
      orders: orders.map((order) => ({
        id: order.id,
        status: order.status,
        currency: order.currency,
        subtotal: Number(order.subtotal),
        taxTotal: Number(order.taxTotal),
        shippingTotal: Number(order.shippingTotal),
        grandTotal: Number(order.grandTotal),
        refundedTotal: Number(order.refundedTotal),
        fulfilmentMethod: order.fulfilmentMethod,
        shippingAddress: order.shippingAddressJson,
        hasRxLines: order.hasRxLines,
        placedAt: order.placedAt.toISOString(),
        paidAt: order.paidAt?.toISOString() ?? null,
        cancelledAt: order.cancelledAt?.toISOString() ?? null,
        cancelReason: order.cancelReason,
        items: order.items.map((item) => ({
          id: item.id,
          productId: item.productId,
          productName: item.product.name,
          variantId: item.variantId,
          variantName: item.variant?.name ?? null,
          quantity: item.quantity,
          unitPrice: Number(item.unitPrice),
          lineTotal: Number(item.lineTotal),
          petId: item.petId,
        })),
        fulfilments: order.fulfilments.map((fulfilment) => ({
          id: fulfilment.id,
          method: fulfilment.method,
          status: fulfilment.status,
          carrier: fulfilment.carrier,
          trackingNumber: fulfilment.trackingNumber,
          createdAt: fulfilment.createdAt.toISOString(),
          completedAt: fulfilment.completedAt?.toISOString() ?? null,
          events: fulfilment.events.map((event) => ({
            fromStatus: event.fromStatus,
            toStatus: event.toStatus,
            createdAt: event.createdAt.toISOString(),
          })),
        })),
        payments: order.payments.map((payment) => ({
          id: payment.id,
          gateway: payment.gateway,
          status: payment.status,
          amount: Number(payment.amount),
          currency: payment.currency,
          capturedAt: payment.capturedAt?.toISOString() ?? null,
          createdAt: payment.createdAt.toISOString(),
          refundedAmount: Number(payment.refundedAmount),
        })),
        refunds: order.refunds.map((refund) => ({
          id: refund.id,
          amount: Number(refund.amount),
          reason: refund.reason,
          status: refund.status,
          createdAt: refund.createdAt.toISOString(),
          processedAt: refund.processedAt?.toISOString() ?? null,
        })),
      })),
      subscriptions: subscriptions.map((subscription) => ({
        id: subscription.id,
        productId: subscription.productId,
        productName: subscription.product.name,
        variantId: subscription.variantId,
        variantName: subscription.variant.name,
        petId: subscription.petId,
        frequency: subscription.frequency,
        status: subscription.status,
        nextOrderAt: subscription.nextOrderAt.toISOString(),
        activatedAt: subscription.activatedAt?.toISOString() ?? null,
        pausedAt: subscription.pausedAt?.toISOString() ?? null,
        cancelledAt: subscription.cancelledAt?.toISOString() ?? null,
        cancelReason: subscription.cancelReason,
        createdAt: subscription.createdAt.toISOString(),
      })),
      downloadGrants: grants.map((grant) => ({
        id: grant.id,
        orderItemId: grant.orderItemId,
        productId: grant.productId,
        downloadsUsed: grant.downloadsUsed,
        maxDownloads: grant.maxDownloads,
        expiresAt: grant.expiresAt?.toISOString() ?? null,
        lastDownloadAt: grant.lastDownloadAt?.toISOString() ?? null,
        revokedAt: grant.revokedAt?.toISOString() ?? null,
        createdAt: grant.createdAt.toISOString(),
      })),
    };
  }

  async applyDeletion(
    userId: string,
    now = new Date(),
  ): Promise<{ subscriptionsCancelled: number; grantsRevoked: number }> {
    return this.prisma.$transaction(async (tx) => {
      const subscriptions = await tx.subscription.updateMany({
        where: {
          userId,
          status: { in: ['active', 'paused'] },
        },
        data: {
          status: 'cancelled',
          cancelledAt: now,
          cancelReason: 'Account deletion requested.',
          nextRetryAt: null,
        },
      });
      const grants = await tx.productDownloadGrant.updateMany({
        where: {
          orderItem: { order: { userId } },
          revokedAt: null,
        },
        data: { revokedAt: now },
      });
      return {
        subscriptionsCancelled: subscriptions.count,
        grantsRevoked: grants.count,
      };
    });
  }
}
