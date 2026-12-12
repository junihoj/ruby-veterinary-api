import { randomUUID } from 'node:crypto';

/**
 * Provider-facing payment reference generated server-side before the order
 * exists. Stored as `payments.gateway_payment_ref` and sent to the provider;
 * opaque, never guessable, never derived from the order id.
 */
export function newPaymentReference(): string {
  return `pay_${randomUUID().replace(/-/g, '')}`;
}
