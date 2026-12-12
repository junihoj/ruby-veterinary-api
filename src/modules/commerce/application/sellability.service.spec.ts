import { SellabilityService, type SellabilityRow } from './sellability.service';

const service = new SellabilityService();

function row(overrides: Partial<SellabilityRow> = {}): SellabilityRow {
  return {
    productType: 'simple',
    isVirtual: false,
    isDownloadable: false,
    pricingMode: null,
    externalUrl: null,
    buttonText: null,
    categoryId: 'cat',
    variants: [
      {
        id: 'var',
        active: true,
        isDefault: true,
        price: { toString: () => '10.00' },
        stockQuantity: 5,
      },
    ],
    options: [],
    media: [{ altText: 'alt' }],
    ...overrides,
  };
}

describe('commerce/SellabilityService (M12)', () => {
  it('passes a complete simple product', () => {
    expect(service.evaluate(row())).toEqual([]);
  });

  it('requires media and alt text', () => {
    expect(service.evaluate(row({ media: [] })).map((b) => b.code)).toContain(
      'MEDIA_REQUIRED',
    );
    expect(
      service.evaluate(row({ media: [{ altText: ' ' }] })).map((b) => b.code),
    ).toContain('MEDIA_ALT_TEXT_REQUIRED');
  });

  it('requires an active default variant with a positive price', () => {
    const codes = service
      .evaluate(
        row({
          variants: [
            {
              id: 'var',
              active: false,
              isDefault: false,
              price: { toString: () => '0.00' },
              stockQuantity: 0,
            },
          ],
        }),
      )
      .map((b) => b.code);
    expect(codes).toContain('VARIANT_REQUIRED');
  });

  it('treats external products as outbound-only (no media/variant required)', () => {
    expect(
      service.evaluate(
        row({
          productType: 'external',
          variants: [],
          media: [],
          externalUrl: 'https://partner.example.com',
          buttonText: 'Buy',
        }),
      ),
    ).toEqual([]);
  });

  it('requires composite slots with options and a published component', () => {
    const codes = service
      .evaluate(
        row({
          productType: 'composite',
          pricingMode: 'fixed',
          compositeSlots: [
            {
              minSelect: 1,
              maxSelect: 1,
              options: [
                {
                  priceOverride: null,
                  quantity: 1,
                  product: { published: false },
                  pinnedVariant: {
                    active: true,
                    price: { toString: () => '4.00' },
                  },
                },
              ],
            },
          ],
        }),
      )
      .map((b) => b.code);
    expect(codes).toContain('COMPOSITE_OPTION_UNPUBLISHED');
  });

  it('requires a downloadable file for downloadable products', () => {
    expect(
      service
        .evaluate(row({ isDownloadable: true, downloadFiles: [] }))
        .map((b) => b.code),
    ).toContain('DOWNLOAD_FILE_REQUIRED');
  });
});
