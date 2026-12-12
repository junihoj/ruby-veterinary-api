/**
 * Outbound payment gateway boundary (commerce.md payments; ADR-0007/0019):
 * hosted checkout only — card data never enters this process. Capture is
 * webhook-driven and every provider payload is normalised here so the domain
 * never branches on provider JSON.
 */

export interface PaymentSessionRequest {
  orderId: string;
  reference: string;
  /** Decimal string, e.g. "18500.00". Adapters convert to minor units. */
  amount: string;
  currency: string;
  email: string;
  callbackUrl: string;
}

export interface PaymentSession {
  gateway: string;
  reference: string;
  checkoutUrl: string;
}

export type ProviderWebhookType =
  'payment_succeeded' | 'payment_failed' | 'refund_succeeded' | 'refund_failed';

export interface ProviderWebhookEvent {
  providerEventId: string;
  type: ProviderWebhookType;
  paymentReference: string;
  /** Decimal string. Never trusted for state; compared to the order. */
  amount: string;
  currency: string;
  failureCode?: string;
  refundReference?: string;
}

export interface ProviderTransaction {
  reference: string;
  status: 'pending' | 'succeeded' | 'failed';
  amount: string;
  currency: string;
  authorizationCode?: string;
  providerReference?: string;
  failureReason?: string;
}

export interface RefundRequest {
  paymentReference: string;
  amount: string;
  currency: string;
  reason: string;
  reference: string;
}

export interface RefundResult {
  providerReference: string;
  status: 'succeeded' | 'failed';
  failureReason?: string;
}

export interface StoredChargeRequest {
  authorizationRef: string;
  email: string;
  amount: string;
  currency: string;
  reference: string;
}

export interface StoredChargeResult {
  providerReference: string;
  status: 'succeeded' | 'failed';
  authorizationCode?: string;
  failureReason?: string;
}

export abstract class PaymentGatewayPort {
  /** Stable gateway code stored on payment rows (`mock` | `paystack`). */
  abstract readonly name: string;

  abstract createPaymentSession(
    request: PaymentSessionRequest,
  ): Promise<PaymentSession>;

  abstract verifyWebhook(
    rawBody: Buffer | undefined,
    headers: Record<string, string | string[] | undefined>,
  ): boolean;

  abstract parseWebhook(rawBody: Buffer): ProviderWebhookEvent | null;

  abstract fetchTransaction(reference: string): Promise<ProviderTransaction>;

  abstract refund(request: RefundRequest): Promise<RefundResult>;

  abstract chargeStoredMethod(
    request: StoredChargeRequest,
  ): Promise<StoredChargeResult>;
}

/** Gateway outage signal — callers map it to 503 DEPENDENCY_UNAVAILABLE. */
export class PaymentGatewayUnavailableError extends Error {
  constructor(message = 'Payment gateway unavailable.') {
    super(message);
    this.name = 'PaymentGatewayUnavailableError';
  }
}
