/**
 * Deterministic money maths for quotes and orders (api-specification
 * §Catalog & Commerce). All arithmetic happens in integer minor units —
 * decimal strings in, decimal strings out, no float drift.
 *
 * M11: currency, VAT, and shipping are clinic configuration, not constants.
 * Handlers inject `AppConfig` and build a `MoneyPolicy`; Paystack amounts are
 * sent in minor units (kobo for NGN).
 */

/** Fallback only for legacy rows/tests; live pricing always uses AppConfig. */
export const DEFAULT_CLINIC_CURRENCY = 'NGN';

export type FulfilmentMethod = 'ship' | 'pickup' | 'digital';

/** Clinic money policy, derived from validated `AppConfig.money`. */
export interface MoneyPolicy {
  currency: string;
  vatRatePercent: number;
  /** Flat shipping charge in minor units; applied only to `ship`. */
  shippingFlatAmountMinor: number;
}

/** Decimal string ("45.00") → integer minor units (kobo/pence), exact. */
export function toMinor(amount: string): number {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(amount.trim());
  if (!match) {
    throw new Error(`Invalid money amount: ${amount}`);
  }
  const fraction = (match[2] ?? '').padEnd(2, '0');
  return Number(match[1]) * 100 + Number(fraction);
}

/** Integer minor units → canonical "45.00" decimal string. */
export function fromMinor(minor: number): string {
  const rounded = Math.round(minor);
  const sign = rounded < 0 ? '-' : '';
  const abs = Math.abs(rounded);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

// Backwards-compatible aliases for call sites being migrated incrementally.
export const toPence = toMinor;
export const fromPence = fromMinor;

export interface Totals {
  subtotal: string;
  taxTotal: string;
  shippingTotal: string;
  grandTotal: string;
  currency: string;
}

/** Quote/order totals from per-line totals (already × quantity). */
export function computeTotals(
  lineTotalMinor: number[],
  method: FulfilmentMethod,
  policy: MoneyPolicy,
): Totals {
  const subtotal = lineTotalMinor.reduce((sum, value) => sum + value, 0);
  const tax = Math.round((subtotal * policy.vatRatePercent) / 100);
  const shipping = method === 'ship' ? policy.shippingFlatAmountMinor : 0;
  return {
    subtotal: fromMinor(subtotal),
    taxTotal: fromMinor(tax),
    shippingTotal: fromMinor(shipping),
    grandTotal: fromMinor(subtotal + tax + shipping),
    currency: policy.currency,
  };
}

/** Build a policy from the frozen app config. */
export function moneyPolicyFrom(config: {
  money: {
    currency: string;
    vatRatePercent: number;
    shippingFlatAmountMinor: number;
  };
}): MoneyPolicy {
  return {
    currency: config.money.currency,
    vatRatePercent: config.money.vatRatePercent,
    shippingFlatAmountMinor: config.money.shippingFlatAmountMinor,
  };
}
