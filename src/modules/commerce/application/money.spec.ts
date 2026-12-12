import { computeTotals, fromMinor, type MoneyPolicy, toMinor } from './money';

const NGN: MoneyPolicy = {
  currency: 'NGN',
  vatRatePercent: 7.5,
  shippingFlatAmountMinor: 0,
};

const NGN_WITH_SHIPPING: MoneyPolicy = {
  ...NGN,
  shippingFlatAmountMinor: 150000, // ₦1,500.00
};

describe('commerce/money (deterministic totals)', () => {
  describe('toMinor', () => {
    it('parses canonical decimals exactly', () => {
      expect(toMinor('45.00')).toBe(4500);
      expect(toMinor('0.05')).toBe(5);
      expect(toMinor('12.3')).toBe(1230);
      expect(toMinor('999')).toBe(99900);
    });

    it('rejects malformed amounts', () => {
      expect(() => toMinor('12.345')).toThrow('Invalid money amount');
      expect(() => toMinor('-1.00')).toThrow('Invalid money amount');
      expect(() => toMinor('abc')).toThrow('Invalid money amount');
    });
  });

  describe('fromMinor', () => {
    it('formats minor units as two-decimal strings', () => {
      expect(fromMinor(4500)).toBe('45.00');
      expect(fromMinor(5)).toBe('0.05');
      expect(fromMinor(0)).toBe('0.00');
    });
  });

  describe('computeTotals', () => {
    it('applies the configured VAT rate and currency', () => {
      const totals = computeTotals([1000], 'pickup', NGN); // ₦10.00
      expect(totals.subtotal).toBe('10.00');
      expect(totals.taxTotal).toBe('0.75');
      expect(totals.shippingTotal).toBe('0.00');
      expect(totals.grandTotal).toBe('10.75');
      expect(totals.currency).toBe('NGN');
    });

    it('charges the configured flat shipping only for ship', () => {
      expect(
        computeTotals([100000], 'ship', NGN_WITH_SHIPPING).shippingTotal,
      ).toBe('1500.00');
      expect(
        computeTotals([100000], 'pickup', NGN_WITH_SHIPPING).shippingTotal,
      ).toBe('0.00');
      expect(
        computeTotals([100000], 'digital', NGN_WITH_SHIPPING).shippingTotal,
      ).toBe('0.00');
    });

    it('sums multiple lines before taxing', () => {
      // 12.50 + 2 × 32.00 = 76.50; VAT 7.5% = 5.74; ship 15.00 → 97.24
      const totals = computeTotals([1250, 6400], 'ship', {
        currency: 'NGN',
        vatRatePercent: 7.5,
        shippingFlatAmountMinor: 1500,
      });
      expect(totals.subtotal).toBe('76.50');
      expect(totals.taxTotal).toBe('5.74');
      expect(totals.shippingTotal).toBe('15.00');
      expect(totals.grandTotal).toBe('97.24');
    });

    it('rounds half-up on odd minor units', () => {
      // 7.5% of 0.25 = 0.01875 → 0.02
      const totals = computeTotals([25], 'pickup', NGN);
      expect(totals.taxTotal).toBe('0.02');
      expect(totals.grandTotal).toBe('0.27');
    });

    it('totals an empty cart to zero', () => {
      const totals = computeTotals([], 'digital', NGN);
      expect(totals).toEqual({
        subtotal: '0.00',
        taxTotal: '0.00',
        shippingTotal: '0.00',
        grandTotal: '0.00',
        currency: 'NGN',
      });
    });
  });
});
