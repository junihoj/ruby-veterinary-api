import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { APP_CONFIG, type AppConfig } from '../../../../config/config.types';
import {
  PaymentGatewayPort,
  PaymentGatewayUnavailableError,
  type PaymentSession,
  type PaymentSessionRequest,
  type ProviderTransaction,
  type ProviderWebhookEvent,
  type RefundRequest,
  type RefundResult,
  type StoredChargeRequest,
  type StoredChargeResult,
} from './payment-gateway.port';
import { verifyProviderSignature } from './provider-signature';

/**
 * Deterministic dev/test gateway (mock). Sessions, refunds, and stored-method
 * charges never touch a network: outcomes are driven by signed webhooks, which
 * is exactly how a real provider reports back (ADR-0007/0019). Refused in
 * production by config validation.
 */
@Injectable()
export class MockPaymentGateway implements PaymentGatewayPort {
  readonly name = 'mock';

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  createPaymentSession(
    request: PaymentSessionRequest,
  ): Promise<PaymentSession> {
    if (!request.reference) {
      throw new PaymentGatewayUnavailableError('Missing payment reference.');
    }
    return Promise.resolve({
      gateway: this.name,
      reference: request.reference,
      checkoutUrl: `https://mock-payments.local/checkout/${request.reference}`,
    });
  }

  verifyWebhook(
    rawBody: Buffer | undefined,
    headers: Record<string, string | string[] | undefined>,
  ): boolean {
    const signature = header(headers, 'x-provider-signature');
    return verifyProviderSignature(
      rawBody,
      signature,
      this.config.paymentWebhookSecret,
    );
  }

  parseWebhook(rawBody: Buffer): ProviderWebhookEvent | null {
    let parsed: {
      id?: unknown;
      type?: unknown;
      data?: {
        payment_ref?: unknown;
        amount?: unknown;
        currency?: unknown;
        refund_ref?: unknown;
        reason?: unknown;
      };
    } | null;
    try {
      parsed = JSON.parse(rawBody.toString('utf8')) as typeof parsed;
    } catch {
      return null;
    }
    if (
      !parsed ||
      typeof parsed.id !== 'string' ||
      typeof parsed.type !== 'string' ||
      typeof parsed.data?.payment_ref !== 'string'
    ) {
      return null;
    }

    const map: Record<string, ProviderWebhookEvent['type']> = {
      'payment_intent.succeeded': 'payment_succeeded',
      'payment_intent.payment_failed': 'payment_failed',
      'charge.refunded': 'refund_succeeded',
      'refund.failed': 'refund_failed',
    };
    const type = map[parsed.type];
    if (!type) return null;

    const data = parsed.data;
    const paymentReference = data.payment_ref as string;
    return {
      providerEventId: parsed.id,
      type,
      paymentReference,
      amount: typeof data.amount === 'string' ? data.amount : '',
      currency: typeof data.currency === 'string' ? data.currency : '',
      ...(typeof data.reason === 'string' ? { failureCode: data.reason } : {}),
      ...(typeof data.refund_ref === 'string'
        ? { refundReference: data.refund_ref }
        : {}),
    };
  }

  fetchTransaction(reference: string): Promise<ProviderTransaction> {
    // A mock transaction is pending until a signed webhook says otherwise.
    return Promise.resolve({
      reference,
      status: 'pending',
      amount: '0.00',
      currency: this.config.money.currency,
    });
  }

  refund(request: RefundRequest): Promise<RefundResult> {
    void request;
    return Promise.resolve({
      providerReference: `rf_mock_${randomUUID()}`,
      status: 'succeeded',
    });
  }

  chargeStoredMethod(
    request: StoredChargeRequest,
  ): Promise<StoredChargeResult> {
    return Promise.resolve({
      providerReference: `ch_mock_${randomUUID()}`,
      status: 'succeeded',
      authorizationCode: request.authorizationRef,
    });
  }
}

function header(
  headers: Record<string, string | string[] | undefined>,
  name: string,
): string | undefined {
  const value = headers[name] ?? headers[name.toLowerCase()];
  return Array.isArray(value) ? value[0] : value;
}
