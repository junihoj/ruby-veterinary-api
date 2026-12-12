import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { fromMinor, toMinor } from '../money';
import {
  AdminOrderDetailDto,
  AdminOrderSummaryDto,
  FulfilmentQueueItemDto,
  OrderRefundDto,
} from './commerce.responses.dto';
import { toOrderDto, type OrderRow } from './commerce.mapper';

type DecimalLike = { toString(): string };
type DateLike = { toISOString(): string };

export interface AdminOrderRow {
  id: string;
  userId: string;
  status: string;
  currency: string;
  subtotal: DecimalLike;
  taxTotal: DecimalLike;
  shippingTotal: DecimalLike;
  grandTotal: DecimalLike;
  refundedTotal: DecimalLike;
  fulfilmentMethod: string;
  shippingAddressJson: unknown;
  hasRxLines: boolean;
  reservationExpiresAt: DateLike | null;
  paidAt: DateLike | null;
  cancelledAt: DateLike | null;
  cancelReason: string | null;
  placedAt: DateLike;
  updatedAt: DateLike;
  items: Array<{ quantity: number } & OrderRow['items'][number]>;
  payments: OrderRow['payments'];
  refunds: Array<{
    id: string;
    paymentId: string;
    orderId: string;
    amount: DecimalLike;
    reason: string;
    status: string;
    providerRef: string | null;
    failureReason: string | null;
    requestedBy: string;
    createdAt: DateLike;
    processedAt: DateLike | null;
  }>;
  fulfilments: Array<
    OrderRow['fulfilments'][number] & {
      id: string;
      createdAt: DateLike;
      events: Array<{
        id: string;
        fulfilmentId: string;
        fromStatus: string;
        toStatus: string;
        actorUserId: string | null;
        metadata: unknown;
        createdAt: DateLike;
      }>;
    }
  >;
}

export function toAdminOrderSummary(row: AdminOrderRow): AdminOrderSummaryDto {
  const payment = row.payments[0];
  const fulfilment = row.fulfilments[0];
  return {
    id: PrefixedId.format('order', row.id),
    status: row.status,
    userId: PrefixedId.format('user', row.userId),
    currency: row.currency,
    grandTotal: fromMinor(toMinor(row.grandTotal.toString())),
    refundedTotal: fromMinor(toMinor(row.refundedTotal.toString())),
    fulfilmentMethod: row.fulfilmentMethod,
    paymentStatus: payment?.status ?? null,
    fulfilmentStatus: fulfilment?.status ?? null,
    hasRxLines: row.hasRxLines,
    itemCount: row.items.reduce((sum, item) => sum + item.quantity, 0),
    placedAt: row.placedAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toOrderRefundDto(
  row: AdminOrderRow['refunds'][number],
  currency: string,
): OrderRefundDto {
  return {
    id: PrefixedId.format('orderRefund', row.id),
    paymentId: PrefixedId.format('payment', row.paymentId),
    orderId: PrefixedId.format('order', row.orderId),
    amount: fromMinor(toMinor(row.amount.toString())),
    currency,
    reason: row.reason,
    status: row.status,
    providerRef: row.providerRef,
    failureReason: row.failureReason,
    requestedBy: PrefixedId.format('user', row.requestedBy),
    createdAt: row.createdAt.toISOString(),
    processedAt: row.processedAt ? row.processedAt.toISOString() : null,
  };
}

export function toAdminOrderDetail(
  row: AdminOrderRow,
  prescriptionStatus: string | null,
): AdminOrderDetailDto {
  const base = toOrderDto(row);
  const refunds = row.refunds.map((refund) =>
    toOrderRefundDto(refund, row.currency),
  );
  return {
    ...toAdminOrderSummary(row),
    subtotal: base.subtotal,
    taxTotal: base.taxTotal,
    shippingTotal: base.shippingTotal,
    shippingAddress: base.shippingAddress,
    prescriptionStatus,
    reservationExpiresAt: row.reservationExpiresAt
      ? row.reservationExpiresAt.toISOString()
      : null,
    paidAt: row.paidAt ? row.paidAt.toISOString() : null,
    cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
    cancelReason: row.cancelReason,
    items: base.items,
    payment: base.payment,
    refunds,
    fulfilments: row.fulfilments.map((fulfilment) => ({
      id: PrefixedId.format('fulfilment', fulfilment.id),
      method: fulfilment.method,
      status: fulfilment.status,
      carrier: fulfilment.carrier,
      trackingNumber: fulfilment.trackingNumber,
      trackingUrl: fulfilment.trackingUrl,
      pickupCode: fulfilment.pickupCode,
      collectedBy: fulfilment.collectedBy,
      pickupVerified: fulfilment.pickupVerified,
      estimatedReadyAt: fulfilment.estimatedReadyAt
        ? fulfilment.estimatedReadyAt.toISOString()
        : null,
      packedAt: fulfilment.packedAt ? fulfilment.packedAt.toISOString() : null,
      shippedAt: fulfilment.shippedAt
        ? fulfilment.shippedAt.toISOString()
        : null,
      readyAt: fulfilment.readyAt ? fulfilment.readyAt.toISOString() : null,
      pickedUpAt: fulfilment.pickedUpAt
        ? fulfilment.pickedUpAt.toISOString()
        : null,
      completedAt: fulfilment.completedAt
        ? fulfilment.completedAt.toISOString()
        : null,
    })),
    fulfilmentEvents: row.fulfilments.flatMap((fulfilment) =>
      fulfilment.events.map((event) => ({
        id: PrefixedId.format('fulfilmentEvent', event.id),
        fulfilmentId: PrefixedId.format('fulfilment', event.fulfilmentId),
        fromStatus: event.fromStatus,
        toStatus: event.toStatus,
        actorUserId: event.actorUserId
          ? PrefixedId.format('user', event.actorUserId)
          : null,
        metadata: (event.metadata as Record<string, unknown> | null) ?? null,
        createdAt: event.createdAt.toISOString(),
      })),
    ),
  };
}

export interface FulfilmentQueueRow {
  id: string;
  orderId: string;
  method: string;
  status: string;
  carrier: string | null;
  trackingNumber: string | null;
  trackingUrl: string | null;
  collectedBy: string | null;
  pickupVerified: boolean;
  createdAt: DateLike;
  order: { status: string };
}

export function toFulfilmentQueueItem(
  row: FulfilmentQueueRow,
  items: Array<{
    orderItemId: string;
    name: string;
    quantity: number;
    components: Array<{
      productId: string;
      variantId: string;
      quantity: number;
    }>;
  }>,
): FulfilmentQueueItemDto {
  return {
    id: PrefixedId.format('fulfilment', row.id),
    orderId: PrefixedId.format('order', row.orderId),
    orderStatus: row.order.status,
    method: row.method,
    status: row.status,
    trackingNumber: row.trackingNumber,
    trackingUrl: row.trackingUrl,
    collectedBy: row.collectedBy,
    pickupVerified: row.pickupVerified,
    createdAt: row.createdAt.toISOString(),
    items: items.map((item) => ({
      orderItemId: PrefixedId.format('orderItem', item.orderItemId),
      name: item.name,
      quantity: item.quantity,
      components: item.components.map((component) => ({
        productId: PrefixedId.format('product', component.productId),
        variantId: PrefixedId.format('variant', component.variantId),
        quantity: component.quantity,
      })),
    })),
  };
}
