import { IntegrationEvent } from '../../../../shared/integration/integration-event';

/**
 * M11 commerce domain events (domain-events.md). Events carry ids, amounts,
 * statuses, and safe URLs only — never message bodies, card data, or provider
 * payloads. They are persisted through the transactional outbox.
 */

export interface OrderPlacedPayload {
  orderId: string;
  userId: string;
  status: string;
  amount: string;
  currency: string;
  method: string;
  itemCount: number;
  hasRx: boolean;
}
export class OrderPlaced extends IntegrationEvent<OrderPlacedPayload> {
  readonly eventName = 'OrderPlaced';
}

export interface OrderPaymentLinkIssuedPayload {
  orderId: string;
  paymentId: string;
  userId: string;
  checkoutUrl: string;
  amount: string;
  currency: string;
}
export class OrderPaymentLinkIssued extends IntegrationEvent<OrderPaymentLinkIssuedPayload> {
  readonly eventName = 'OrderPaymentLinkIssued';
}

export interface PaymentCapturedPayload {
  orderId: string;
  paymentId: string;
  userId: string;
  amount: string;
  currency: string;
  gateway: string;
}
export class PaymentCaptured extends IntegrationEvent<PaymentCapturedPayload> {
  readonly eventName = 'PaymentCaptured';
}

export interface OrderCancelledPayload {
  orderId: string;
  userId: string;
  reason: string;
}
export class OrderCancelled extends IntegrationEvent<OrderCancelledPayload> {
  readonly eventName = 'OrderCancelled';
}

export interface OrderRefundedPayload {
  orderId: string;
  paymentId: string;
  refundId: string;
  userId: string;
  amount: string;
  currency: string;
  full: boolean;
}
export class OrderRefunded extends IntegrationEvent<OrderRefundedPayload> {
  readonly eventName = 'OrderRefunded';
}

export interface OrderFulfilmentAdvancedPayload {
  orderId: string;
  fulfilmentId: string;
  userId: string;
  from: string;
  to: string;
  method: string;
}
export class OrderFulfilmentAdvanced extends IntegrationEvent<OrderFulfilmentAdvancedPayload> {
  readonly eventName = 'OrderFulfilmentAdvanced';
}

export interface OrderFulfilledPayload {
  orderId: string;
  userId: string;
  method: string;
}
export class OrderFulfilled extends IntegrationEvent<OrderFulfilledPayload> {
  readonly eventName = 'OrderFulfilled';
}

export interface CartAbandonedPayload {
  cartId: string;
  userId: string;
  itemCount: number;
}
export class CartAbandoned extends IntegrationEvent<CartAbandonedPayload> {
  readonly eventName = 'CartAbandoned';
}

export interface SubscriptionActivatedPayload {
  subscriptionId: string;
  userId: string;
  productId: string;
  variantId: string;
  nextOrderAt: string;
}
export class SubscriptionActivated extends IntegrationEvent<SubscriptionActivatedPayload> {
  readonly eventName = 'SubscriptionActivated';
}

export interface SubscriptionRenewedPayload {
  subscriptionId: string;
  orderId: string;
  userId: string;
  period: string;
}
export class SubscriptionRenewed extends IntegrationEvent<SubscriptionRenewedPayload> {
  readonly eventName = 'SubscriptionRenewed';
}

export interface SubscriptionPausedPayload {
  subscriptionId: string;
  userId: string;
  reason: string;
}
export class SubscriptionPaused extends IntegrationEvent<SubscriptionPausedPayload> {
  readonly eventName = 'SubscriptionPaused';
}

export interface SubscriptionCancelledPayload {
  subscriptionId: string;
  userId: string;
  reason: string;
}
export class SubscriptionCancelled extends IntegrationEvent<SubscriptionCancelledPayload> {
  readonly eventName = 'SubscriptionCancelled';
}

export interface DownloadGrantIssuedPayload {
  orderId: string;
  userId: string;
  grantIds: string[];
  productIds: string[];
}
export class DownloadGrantIssued extends IntegrationEvent<DownloadGrantIssuedPayload> {
  readonly eventName = 'DownloadGrantIssued';
}

export interface PaymentReconciliationMismatchPayload {
  orderId: string;
  paymentReference: string;
  reason: string;
}
export class PaymentReconciliationMismatch extends IntegrationEvent<PaymentReconciliationMismatchPayload> {
  readonly eventName = 'PaymentReconciliationMismatch';
}
