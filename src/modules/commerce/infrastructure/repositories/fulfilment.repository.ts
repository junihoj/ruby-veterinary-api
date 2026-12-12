import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../../generated/prisma/client';
import { PrismaService } from '../../../../prisma/prisma.service';
import {
  allowedTransitions,
  isLegalTransition,
  isTerminalSuccess,
  type FulfilmentStatus,
} from '../../application/fulfilment';
import { invalidFulfilmentTransition } from '../../application/errors';

export interface FulfilmentRow {
  id: string;
  orderId: string;
  method: string;
  status: string;
  carrier: string | null;
  trackingNumber: string | null;
  trackingUrl: string | null;
  collectedBy: string | null;
  pickupVerified: boolean;
  createdAt: Date;
}

export interface FulfilmentItemRow {
  orderItemId: string;
  name: string;
  quantity: number;
  components: Array<{
    productId: string;
    variantId: string;
    quantity: number;
  }>;
}

const fulfilmentInclude = {
  order: {
    select: { id: true, status: true, userId: true },
  },
} satisfies Prisma.FulfilmentInclude;

/**
 * `commerce.fulfilments` persistence (M11). Every transition is a guarded
 * conditional update plus one append-only `fulfilment_events` row in the same
 * transaction; the order moves to `fulfilling` and finally `fulfilled` when
 * every fulfilment is terminal-success.
 */
@Injectable()
export class FulfilmentRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(filters: {
    status?: string;
    method?: string;
    orderStatus?: string;
    limit: number;
    cursor?: string;
  }) {
    const rows = await this.prisma.fulfilment.findMany({
      where: {
        ...(filters.status ? { status: filters.status } : {}),
        ...(filters.method ? { method: filters.method } : {}),
        ...(filters.orderStatus
          ? { order: { status: filters.orderStatus } }
          : {}),
      },
      include: fulfilmentInclude,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: filters.limit + 1,
      ...(filters.cursor ? { cursor: { id: filters.cursor }, skip: 1 } : {}),
    });
    return rows;
  }

  async findById(fulfilmentId: string) {
    return this.prisma.fulfilment.findUnique({
      where: { id: fulfilmentId },
      include: {
        ...fulfilmentInclude,
        events: {
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        },
      },
    });
  }

  async itemsForOrder(orderId: string): Promise<FulfilmentItemRow[]> {
    const items = await this.prisma.orderItem.findMany({
      where: { orderId },
      select: {
        id: true,
        quantity: true,
        product: { select: { name: true } },
        components: {
          select: { productId: true, variantId: true, quantity: true },
        },
      },
      orderBy: { id: 'asc' },
    });
    return items.map((item) => ({
      orderItemId: item.id,
      name: item.product.name,
      quantity: item.quantity,
      components: item.components,
    }));
  }

  /**
   * One legal transition + the matching event row. Returns null when the
   * fulfilment was not in the expected `from` state (a racing transition won).
   */
  async transition(input: {
    fulfilmentId: string;
    to: FulfilmentStatus;
    actorUserId: string;
    carrier?: string;
    trackingNumber?: string;
    trackingUrl?: string;
    collectedBy?: string;
    pickupVerified?: boolean;
    note?: string;
  }) {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.fulfilment.findUnique({
        where: { id: input.fulfilmentId },
        select: {
          id: true,
          orderId: true,
          method: true,
          status: true,
        },
      });
      if (!current) return null;

      if (!isLegalTransition(current.method, current.status, input.to)) {
        throw invalidFulfilmentTransition(
          current.status,
          input.to,
          allowedTransitions(current.method, current.status),
        );
      }

      const now = new Date();
      const timestamps: Record<string, Date> = {
        packed: now,
        shipped: now,
        ready_for_pickup: now,
        picked_up: now,
        delivered: now,
        [input.to]: now,
      };
      const claimed = await tx.fulfilment.updateMany({
        where: { id: input.fulfilmentId, status: current.status },
        data: {
          status: input.to,
          ...(input.carrier ? { carrier: input.carrier } : {}),
          ...(input.trackingNumber
            ? { trackingNumber: input.trackingNumber }
            : {}),
          ...(input.trackingUrl ? { trackingUrl: input.trackingUrl } : {}),
          ...(input.collectedBy ? { collectedBy: input.collectedBy } : {}),
          ...(input.pickupVerified !== undefined
            ? { pickupVerified: input.pickupVerified }
            : {}),
          ...(input.to === 'packed' ? { packedAt: timestamps.packed } : {}),
          ...(input.to === 'shipped' ? { shippedAt: timestamps.shipped } : {}),
          ...(input.to === 'ready_for_pickup'
            ? { readyAt: timestamps.ready_for_pickup }
            : {}),
          ...(input.to === 'picked_up'
            ? { pickedUpAt: timestamps.picked_up, completedAt: now }
            : {}),
          ...(input.to === 'delivered' ? { completedAt: now } : {}),
          ...(input.to === 'cancelled' ? { cancelledAt: now } : {}),
        },
      });
      if (claimed.count === 0) return null;

      await tx.fulfilmentEvent.create({
        data: {
          fulfilmentId: current.id,
          orderId: current.orderId,
          fromStatus: current.status,
          toStatus: input.to,
          actorUserId: input.actorUserId,
          metadata: input.note ? { note: input.note } : undefined,
        },
      });

      // The order is "fulfilling" from the first staff action and "fulfilled"
      // once every fulfilment of the order is terminal-success.
      await tx.order.updateMany({
        where: { id: current.orderId, status: 'paid' },
        data: { status: 'fulfilling' },
      });
      const fulfilments = await tx.fulfilment.findMany({
        where: { orderId: current.orderId },
        select: { status: true },
      });
      const allDone = fulfilments.every((row) => isTerminalSuccess(row.status));
      if (allDone) {
        await tx.order.updateMany({
          where: {
            id: current.orderId,
            status: { in: ['paid', 'fulfilling'] },
          },
          data: { status: 'fulfilled' },
        });
      }

      return {
        fulfilmentId: current.id,
        orderId: current.orderId,
        method: current.method,
        from: current.status,
        to: input.to,
        orderFulfilled: allDone,
      };
    });
  }

  /** Owner of the order a fulfilment belongs to (notifications). */
  async orderOwner(fulfilmentId: string): Promise<string | null> {
    const row = await this.prisma.fulfilment.findUnique({
      where: { id: fulfilmentId },
      select: { order: { select: { userId: true } } },
    });
    return row?.order.userId ?? null;
  }
}
