import type { ProviderWebhookEvent } from '../../infrastructure/payment/payment-gateway.port';

/**
 * Signed inbound payment event (webhooks.yaml payments), already normalized by
 * the configured adapter. `requestHash` is the sha256 of the raw body for
 * dedupe integrity; the provider event id is the primary dedupe key.
 */
export class HandlePaymentWebhookCommand {
  constructor(
    public readonly event: ProviderWebhookEvent,
    public readonly requestHash: string,
  ) {}
}
