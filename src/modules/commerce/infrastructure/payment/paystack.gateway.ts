import { createHmac, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../../config/config.types';
import { fromMinor, toMinor } from '../../application/money';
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

type FetchFn = typeof fetch;

interface PaystackEnvelope<T> {
  status: boolean;
  message?: string;
  data?: T;
}

/**
 * Paystack adapter (hosted checkout, NGN). Amounts cross this boundary in
 * minor units; we convert with the shared integer helpers and never use
 * floats. The secret key is never logged and provider payloads are not echoed.
 */
@Injectable()
export class PaystackGateway implements PaymentGatewayPort {
  readonly name = 'paystack';
  /** Overridable for tests; production uses the platform fetch. */
  protected fetchImpl: FetchFn = fetch;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  private get paystack() {
    const paystack = this.config.payments.paystack;
    if (!paystack) {
      throw new PaymentGatewayUnavailableError(
        'Paystack is not configured (missing PAYSTACK_SECRET_KEY).',
      );
    }
    return paystack;
  }

  async createPaymentSession(
    request: PaymentSessionRequest,
  ): Promise<PaymentSession> {
    const data = await this.request<{
      authorization_url?: string;
      reference?: string;
    }>('POST', '/transaction/initialize', {
      email: request.email,
      amount: toMinor(request.amount),
      currency: request.currency,
      callback_url: request.callbackUrl,
      reference: request.reference,
      metadata: { orderId: request.orderId },
    });
    if (!data?.authorization_url) {
      throw new PaymentGatewayUnavailableError(
        'Paystack did not return a checkout URL.',
      );
    }
    return {
      gateway: this.name,
      reference: data.reference ?? request.reference,
      checkoutUrl: data.authorization_url,
    };
  }

  verifyWebhook(
    rawBody: Buffer | undefined,
    headers: Record<string, string | string[] | undefined>,
  ): boolean {
    const header = headers['x-paystack-signature'];
    const signature = Array.isArray(header) ? header[0] : header;
    if (!rawBody || !rawBody.length || !signature) return false;
    let secret: string;
    try {
      secret = this.paystack.secretKey;
    } catch {
      return false;
    }
    const expected = createHmac('sha512', secret).update(rawBody).digest('hex');
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(signature, 'utf8');
    return a.length === b.length && timingSafeEqual(a, b);
  }

  parseWebhook(rawBody: Buffer): ProviderWebhookEvent | null {
    let parsed: {
      event?: unknown;
      data?: {
        id?: unknown;
        reference?: unknown;
        amount?: unknown;
        currency?: unknown;
        status?: unknown;
        transaction?: { reference?: unknown };
        reason?: unknown;
        gateway_response?: unknown;
      };
    } | null;
    try {
      parsed = JSON.parse(rawBody.toString('utf8')) as typeof parsed;
    } catch {
      return null;
    }
    if (!parsed || typeof parsed.event !== 'string' || !parsed.data) {
      return null;
    }

    const map: Record<string, ProviderWebhookEvent['type']> = {
      'charge.success': 'payment_succeeded',
      'charge.failed': 'payment_failed',
      'refund.processed': 'refund_succeeded',
      'refund.failed': 'refund_failed',
    };
    const type = map[parsed.event];
    if (!type) return null;

    const data = parsed.data;
    const reference =
      type === 'refund_succeeded' || type === 'refund_failed'
        ? typeof data.transaction?.reference === 'string'
          ? data.transaction.reference
          : typeof data.reference === 'string'
            ? data.reference
            : ''
        : typeof data.reference === 'string'
          ? data.reference
          : '';
    if (!reference) return null;

    const amountMinor =
      typeof data.amount === 'number'
        ? data.amount
        : Number(data.amount ?? NaN);
    const failureCode =
      typeof data.reason === 'string'
        ? data.reason
        : typeof data.gateway_response === 'string'
          ? data.gateway_response
          : undefined;

    const providerRef =
      typeof data.id === 'string' || typeof data.id === 'number'
        ? String(data.id)
        : reference;

    return {
      providerEventId: `${parsed.event}:${providerRef}`,
      type,
      paymentReference: reference,
      amount: Number.isFinite(amountMinor) ? fromMinor(amountMinor) : '',
      currency: typeof data.currency === 'string' ? data.currency : '',
      ...(failureCode ? { failureCode } : {}),
      ...(type.startsWith('refund') ? { refundReference: providerRef } : {}),
    };
  }

  async fetchTransaction(reference: string): Promise<ProviderTransaction> {
    const data = await this.request<{
      reference?: string;
      status?: string;
      amount?: number;
      currency?: string;
      authorization?: { authorization_code?: string };
      gateway_response?: string;
      id?: number;
    }>('GET', `/transaction/verify/${encodeURIComponent(reference)}`);
    const status =
      data?.status === 'success'
        ? 'succeeded'
        : data?.status === 'failed'
          ? 'failed'
          : 'pending';
    return {
      reference: data?.reference ?? reference,
      status,
      amount:
        typeof data?.amount === 'number' ? fromMinor(data.amount) : '0.00',
      currency: data?.currency ?? this.config.money.currency,
      ...(data?.authorization?.authorization_code
        ? { authorizationCode: data.authorization.authorization_code }
        : {}),
      ...(data?.id !== undefined ? { providerReference: String(data.id) } : {}),
      ...(data?.gateway_response
        ? { failureReason: data.gateway_response }
        : {}),
    };
  }

  async refund(request: RefundRequest): Promise<RefundResult> {
    const data = await this.request<{
      id?: number | string;
      status?: string;
    }>('POST', '/refund', {
      transaction: request.paymentReference,
      amount: toMinor(request.amount),
      merchant_note: request.reason,
    });
    const status = data?.status === 'failed' ? 'failed' : 'succeeded';
    return {
      providerReference: `rf_paystack_${String(data?.id ?? request.reference)}`,
      status,
      ...(status === 'failed'
        ? { failureReason: 'Paystack rejected the refund.' }
        : {}),
    };
  }

  async chargeStoredMethod(
    request: StoredChargeRequest,
  ): Promise<StoredChargeResult> {
    const data = await this.request<{
      id?: number;
      status?: string;
      reference?: string;
      gateway_response?: string;
      authorization?: { authorization_code?: string };
    }>('POST', '/transaction/charge_authorization', {
      authorization_code: request.authorizationRef,
      email: request.email,
      amount: toMinor(request.amount),
      currency: request.currency,
      reference: request.reference,
    });
    const succeeded = data?.status === 'success';
    return {
      providerReference: `ch_paystack_${String(data?.id ?? request.reference)}`,
      status: succeeded ? 'succeeded' : 'failed',
      ...(data?.authorization?.authorization_code
        ? { authorizationCode: data.authorization.authorization_code }
        : {}),
      ...(succeeded
        ? {}
        : {
            failureReason:
              data?.gateway_response ?? 'Stored payment method was declined.',
          }),
    };
  }

  /** Small JSON client with a hard timeout and fail-closed error mapping. */
  private async request<T>(
    method: 'GET' | 'POST',
    path: string,
    body?: Record<string, unknown>,
  ): Promise<T | undefined> {
    const paystack = this.paystack;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), paystack.timeoutMs);
    let response: Response;
    try {
      response = await this.fetchImpl(`${paystack.apiBaseUrl}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${paystack.secretKey}`,
          'Content-Type': 'application/json',
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: controller.signal,
      });
    } catch {
      throw new PaymentGatewayUnavailableError();
    } finally {
      clearTimeout(timer);
    }

    let parsed: PaystackEnvelope<T> | null = null;
    try {
      parsed = (await response.json()) as PaystackEnvelope<T>;
    } catch {
      parsed = null;
    }
    if (!response.ok || !parsed?.status) {
      throw new PaymentGatewayUnavailableError(
        parsed?.message ?? 'Paystack request failed.',
      );
    }
    return parsed.data;
  }
}
