import { PrefixedId } from '../../../../shared/kernel/domain/prefixed-id';
import { DEFAULT_CLINIC_CURRENCY, fromMinor, toMinor } from '../money';
import { lineUnitPence } from '../line-pricing';
import { ShippingAddressDto } from './commerce.requests.dto';
import {
  CartDto,
  CartItemDto,
  FulfilmentDto,
  OrderDto,
  OrderItemDto,
  PaymentDto,
  ProductDetailDto,
  ProductFacetsDto,
  ProductMediaDto,
  ProductSummaryDto,
  ProductVariantDto,
  SubscriptionDto,
} from './commerce.responses.dto';

/**
 * Row → DTO mapping for the commerce context. Prisma payloads (with the
 * `include`s the repositories apply) are structurally assignable to the row
 * shapes below — only the fields the mapper reads are declared. Decimal
 * values become two-decimal strings; ids become prefixed opaque strings
 * (api-specification §Identifiers).
 */

type DecimalLike = { toString(): string };
type DateLike = { toISOString(): string };

export interface VariantRow {
  id: string;
  name: string;
  sku: string;
  price: DecimalLike;
  compareAtPrice: DecimalLike | null;
  currency: string;
  stockQuantity: number;
  stockReserved: number;
  isDefault: boolean;
  active: boolean;
  weightGrams: number | null;
  optionValues?: Array<{
    optionValue: {
      id: string;
      value: string;
      option: { id: string; name: string };
    };
  }>;
}

export interface MediaRow {
  id: string;
  widthPx: number | null;
  heightPx: number | null;
  altText: string | null;
  decorative?: boolean;
  status?: string;
  sortOrder: number;
  isPrimary: boolean;
}

export interface OptionRow {
  id: string;
  name: string;
  position: number;
  values: Array<{ id: string; value: string; position: number }>;
}

export interface ProductRow {
  id: string;
  categoryId: string;
  name: string;
  slug: string;
  summary: string;
  productType: string;
  isVirtual: boolean;
  isDownloadable: boolean;
  requiresPrescription: boolean;
  requiresPetClaim: boolean;
  featured: boolean;
  published: boolean;
  descriptionMd: string | null;
  pricingMode: string | null;
  externalUrl: string | null;
  buttonText: string | null;
  category: { id: string; name: string; slug: string };
  media?: MediaRow[];
}

export interface ProductDetailRow extends ProductRow {
  variants: VariantRow[];
  media?: MediaRow[];
  options?: OptionRow[];
  facets: Array<{ facet: { facetType: string; value: string } }>;
  groupedParent: Array<{
    sortOrder: number;
    memberProduct: {
      id: string;
      name: string;
      slug: string;
      summary: string;
      variants: VariantRow[];
    };
  }>;
  compositeSlots: Array<{
    id: string;
    name: string;
    description: string | null;
    position: number;
    minSelect: number;
    maxSelect: number;
    options: Array<{
      id: string;
      productId: string;
      quantity: number;
      priceOverride: DecimalLike | null;
      componentVariantId: string | null;
      product: { id: string; name: string; slug: string };
    }>;
  }>;
}

/** Purchasable shapes: simple/variable and now composite (M3b); grouped and
 *  external are never bought directly here. */
function isPurchasable(productType: string): boolean {
  return (
    productType === 'simple' ||
    productType === 'variable' ||
    productType === 'composite'
  );
}

function fromPriceOf(variants: VariantRow[]): string | null {
  const prices = variants
    .filter((v) => v.active)
    .map((v) => toMinor(v.price.toString()));
  return prices.length ? fromMinor(Math.min(...prices)) : null;
}

function currencyOf(variants: VariantRow[]): string | null {
  const first = variants.find((v) => v.active);
  return first ? first.currency : null;
}

export function toProductMediaDto(row: MediaRow): ProductMediaDto {
  return {
    id: PrefixedId.format('productMedia', row.id),
    url: `/api/v1/media/${PrefixedId.format('productMedia', row.id)}`,
    widthPx: row.widthPx,
    heightPx: row.heightPx,
    altText: row.altText,
    ...(row.decorative !== undefined ? { decorative: row.decorative } : {}),
    ...(row.status !== undefined ? { status: row.status } : {}),
    sortOrder: row.sortOrder,
    primary: row.isPrimary,
  };
}

export function toVariantDto(row: VariantRow): ProductVariantDto {
  return {
    id: PrefixedId.format('variant', row.id),
    name: row.name,
    sku: row.sku,
    price: fromMinor(toMinor(row.price.toString())),
    compareAtPrice: row.compareAtPrice
      ? fromMinor(toMinor(row.compareAtPrice.toString()))
      : null,
    currency: row.currency,
    availableQuantity: Math.max(row.stockQuantity - row.stockReserved, 0),
    stockReserved: row.stockReserved,
    isDefault: row.isDefault,
    active: row.active,
    weightGrams: row.weightGrams,
    ...(row.optionValues
      ? {
          optionValues: row.optionValues.map((link) => ({
            optionId: PrefixedId.format(
              'productOption',
              link.optionValue.option.id,
            ),
            optionName: link.optionValue.option.name,
            optionValueId: PrefixedId.format(
              'productOptionValue',
              link.optionValue.id,
            ),
            value: link.optionValue.value,
          })),
        }
      : {}),
  };
}

export function toProductSummary(
  row: ProductRow,
  variants: VariantRow[] = [],
): ProductSummaryDto {
  return {
    id: PrefixedId.format('product', row.id),
    categoryId: PrefixedId.format('productCategory', row.categoryId),
    name: row.name,
    slug: row.slug,
    summary: row.summary,
    productType: row.productType,
    isVirtual: row.isVirtual,
    isDownloadable: row.isDownloadable,
    requiresPrescription: row.requiresPrescription,
    featured: row.featured,
    purchasable: isPurchasable(row.productType),
    fromPrice: fromPriceOf(variants),
    currency: currencyOf(variants),
    externalUrl: row.externalUrl,
    buttonText: row.buttonText,
    ...(row.media && row.media.length > 0
      ? { primaryImage: toProductMediaDto(row.media[0]) }
      : { primaryImage: null }),
    category: {
      id: PrefixedId.format('productCategory', row.category.id),
      name: row.category.name,
      slug: row.category.slug,
    },
  };
}

function toFacets(row: ProductDetailRow['facets']): ProductFacetsDto {
  const facets: ProductFacetsDto = {
    petTypes: [],
    lifeStages: [],
    conditions: [],
  };
  for (const link of row) {
    if (link.facet.facetType === 'pet_type') {
      facets.petTypes.push(link.facet.value);
    } else if (link.facet.facetType === 'life_stage') {
      facets.lifeStages.push(link.facet.value);
    } else if (link.facet.facetType === 'health_condition') {
      facets.conditions.push(link.facet.value);
    }
  }
  return facets;
}

export function toProductDetail(row: ProductDetailRow): ProductDetailDto {
  return {
    ...toProductSummary(row, row.variants),
    descriptionMd: row.descriptionMd,
    requiresPetClaim: row.requiresPetClaim,
    pricingMode: row.pricingMode,
    published: row.published,
    facets: toFacets(row.facets),
    variants: row.variants.map(toVariantDto),
    ...(row.media ? { media: row.media.map(toProductMediaDto) } : {}),
    ...(row.options
      ? {
          options: row.options.map((option) => ({
            id: PrefixedId.format('productOption', option.id),
            name: option.name,
            position: option.position,
            values: option.values.map((value) => ({
              id: PrefixedId.format('productOptionValue', value.id),
              value: value.value,
              position: value.position,
            })),
          })),
        }
      : {}),
    members: row.groupedParent.map((link) => ({
      productId: PrefixedId.format('product', link.memberProduct.id),
      name: link.memberProduct.name,
      slug: link.memberProduct.slug,
      summary: link.memberProduct.summary,
      fromPrice: fromPriceOf(link.memberProduct.variants),
      sortOrder: link.sortOrder,
    })),
    slots: row.compositeSlots.map((slot) => ({
      id: PrefixedId.format('compositeSlot', slot.id),
      name: slot.name,
      description: slot.description,
      position: slot.position,
      minSelect: slot.minSelect,
      maxSelect: slot.maxSelect,
      options: slot.options.map((option) => ({
        id: PrefixedId.format('compositeSlotOption', option.id),
        productId: PrefixedId.format('product', option.productId),
        name: option.product.name,
        slug: option.product.slug,
        variantId: option.componentVariantId
          ? PrefixedId.format('variant', option.componentVariantId)
          : null,
        quantity: option.quantity,
        priceOverride: option.priceOverride
          ? fromMinor(toMinor(option.priceOverride.toString()))
          : null,
      })),
    })),
  };
}

export interface CartComponentRow {
  slotId: string;
  productId: string;
  variantId: string;
  quantity: number;
  variant: {
    name: string;
    price: DecimalLike;
    currency: string;
    active: boolean;
  };
  product: {
    name: string;
    slug: string;
    requiresPrescription: boolean;
    isVirtual: boolean;
    isDownloadable: boolean;
    published: boolean;
  };
  /** For price_override lookup: (slot, product, pinned variant) identity. */
  slot: {
    options: Array<{
      productId: string;
      componentVariantId: string | null;
      priceOverride: DecimalLike | null;
    }>;
  };
}

export interface CartItemRow {
  id: string;
  productId: string;
  /** null for sum-priced composite lines (commerce.md cart_items). */
  variantId: string | null;
  quantity: number;
  petId: string | null;
  addedAt: DateLike;
  /** Line's own variant — parent default variant on fixed composites. */
  variant: {
    name: string;
    price: DecimalLike;
    currency: string;
    active: boolean;
  } | null;
  /** Product facts always read from the line's FK (composite lines may have
   *  no variant, so `variant.product` alone cannot carry them). */
  product: {
    name: string;
    slug: string;
    productType: string;
    pricingMode: string | null;
    requiresPrescription: boolean;
    isVirtual: boolean;
    isDownloadable: boolean;
    published: boolean;
  };
  /** Composite selections (empty for plain variant lines). */
  components: CartComponentRow[];
}

/**
 * What Prisma actually returns when the repositories apply the cart
 * `include`s. Kept as an alias for call-site compatibility — both variant
 * and non-variant (composite) lines are first-class in M3b.
 */
export type CartItemRowLike = CartItemRow;

export function toCartItemDto(item: CartItemRow): CartItemDto {
  const unitPence = lineUnitPence(item);
  const currency =
    item.variant?.currency ??
    item.components[0]?.variant.currency ??
    DEFAULT_CLINIC_CURRENCY;
  return {
    id: PrefixedId.format('cartItem', item.id),
    productId: PrefixedId.format('product', item.productId),
    variantId: item.variantId
      ? PrefixedId.format('variant', item.variantId)
      : null,
    name: item.product.name,
    slug: item.product.slug,
    variantName: item.variant ? item.variant.name : null,
    productType: item.product.productType,
    requiresPrescription: item.product.requiresPrescription,
    quantity: item.quantity,
    unitPrice: fromMinor(unitPence),
    lineTotal: fromMinor(unitPence * item.quantity),
    currency,
    petId: item.petId ? PrefixedId.format('pet', item.petId) : null,
    addedAt: item.addedAt.toISOString(),
    components: item.components.map((component) => ({
      slotId: PrefixedId.format('compositeSlot', component.slotId),
      productId: PrefixedId.format('product', component.productId),
      variantId: PrefixedId.format('variant', component.variantId),
      quantity: component.quantity,
    })),
  };
}

export function toCartDto(
  cart: { id: string; status: string; items: CartItemRowLike[] } | null,
): CartDto {
  if (!cart) {
    return {
      id: null,
      status: 'open',
      itemCount: 0,
      subtotal: '0.00',
      currency: DEFAULT_CLINIC_CURRENCY,
      items: [],
    };
  }
  const items = cart.items.map(toCartItemDto);
  const subtotalPence = items.reduce(
    (sum, item) => sum + toMinor(item.lineTotal),
    0,
  );
  return {
    id: PrefixedId.format('cart', cart.id),
    status: cart.status,
    itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
    subtotal: fromMinor(subtotalPence),
    currency: items[0]?.currency ?? DEFAULT_CLINIC_CURRENCY,
    items,
  };
}

export interface OrderRow {
  id: string;
  status: string;
  currency: string;
  subtotal: DecimalLike;
  taxTotal: DecimalLike;
  shippingTotal: DecimalLike;
  grandTotal: DecimalLike;
  fulfilmentMethod: string;
  shippingAddressJson: unknown;
  placedAt: DateLike;
  updatedAt: DateLike;
  items: Array<{
    id: string;
    productId: string;
    variantId: string | null;
    quantity: number;
    unitPrice: DecimalLike;
    lineTotal: DecimalLike;
    petId: string | null;
    product: { name: string };
    components: Array<{
      slotId: string;
      productId: string;
      variantId: string;
      quantity: number;
    }>;
    downloadGrants: Array<{
      id: string;
      productId: string;
      downloadsUsed: number;
      maxDownloads: number | null;
      expiresAt: DateLike | null;
      revokedAt: DateLike | null;
    }>;
  }>;
  fulfilments: Array<{
    id: string;
    method: string;
    status: string;
    carrier: string | null;
    trackingNumber: string | null;
    trackingUrl: string | null;
    pickupCode: string | null;
    collectedBy: string | null;
    pickupVerified: boolean;
    estimatedReadyAt: DateLike | null;
    packedAt: DateLike | null;
    shippedAt: DateLike | null;
    readyAt: DateLike | null;
    pickedUpAt: DateLike | null;
    completedAt: DateLike | null;
  }>;
  payments: Array<{
    id: string;
    gateway: string;
    status: string;
    amount: DecimalLike;
    currency: string;
    gatewayPaymentRef: string | null;
    checkoutUrl: string | null;
    refundedAmount: DecimalLike;
    failureCode: string | null;
    failureReason: string | null;
    capturedAt: DateLike | null;
  }>;
  hasRxLines: boolean;
  reservationExpiresAt: DateLike | null;
  refundedTotal: DecimalLike;
}

export function toOrderDto(row: OrderRow): OrderDto {
  const items: OrderItemDto[] = row.items.map((item) => ({
    id: PrefixedId.format('orderItem', item.id),
    productId: PrefixedId.format('product', item.productId),
    variantId: item.variantId
      ? PrefixedId.format('variant', item.variantId)
      : null,
    name: item.product.name,
    quantity: item.quantity,
    unitPrice: fromMinor(toMinor(item.unitPrice.toString())),
    lineTotal: fromMinor(toMinor(item.lineTotal.toString())),
    petId: item.petId,
    components: item.components.map((component) => ({
      slotId: PrefixedId.format('compositeSlot', component.slotId),
      productId: PrefixedId.format('product', component.productId),
      variantId: PrefixedId.format('variant', component.variantId),
      quantity: component.quantity,
    })),
  }));

  const fulfilmentRow = row.fulfilments[0];
  const fulfilment: FulfilmentDto | null = fulfilmentRow
    ? {
        id: PrefixedId.format('fulfilment', fulfilmentRow.id),
        method: fulfilmentRow.method,
        status: fulfilmentRow.status,
        carrier: fulfilmentRow.carrier,
        trackingNumber: fulfilmentRow.trackingNumber,
        trackingUrl: fulfilmentRow.trackingUrl,
        pickupCode: fulfilmentRow.pickupCode,
        collectedBy: fulfilmentRow.collectedBy,
        pickupVerified: fulfilmentRow.pickupVerified,
        estimatedReadyAt: fulfilmentRow.estimatedReadyAt
          ? fulfilmentRow.estimatedReadyAt.toISOString()
          : null,
        packedAt: fulfilmentRow.packedAt
          ? fulfilmentRow.packedAt.toISOString()
          : null,
        shippedAt: fulfilmentRow.shippedAt
          ? fulfilmentRow.shippedAt.toISOString()
          : null,
        readyAt: fulfilmentRow.readyAt
          ? fulfilmentRow.readyAt.toISOString()
          : null,
        pickedUpAt: fulfilmentRow.pickedUpAt
          ? fulfilmentRow.pickedUpAt.toISOString()
          : null,
        completedAt: fulfilmentRow.completedAt
          ? fulfilmentRow.completedAt.toISOString()
          : null,
      }
    : null;

  const paymentRow = row.payments[0];
  const payment: PaymentDto | null = paymentRow
    ? {
        id: PrefixedId.format('payment', paymentRow.id),
        gateway: paymentRow.gateway,
        status: paymentRow.status,
        amount: fromMinor(toMinor(paymentRow.amount.toString())),
        currency: paymentRow.currency,
        gatewayPaymentRef: paymentRow.gatewayPaymentRef,
        checkoutUrl: paymentRow.checkoutUrl,
        refundedAmount: fromMinor(
          toMinor(paymentRow.refundedAmount.toString()),
        ),
        failureCode: paymentRow.failureCode,
        failureReason: paymentRow.failureReason,
        capturedAt: paymentRow.capturedAt
          ? paymentRow.capturedAt.toISOString()
          : null,
      }
    : null;

  return {
    id: PrefixedId.format('order', row.id),
    status: row.status,
    currency: row.currency,
    subtotal: fromMinor(toMinor(row.subtotal.toString())),
    taxTotal: fromMinor(toMinor(row.taxTotal.toString())),
    shippingTotal: fromMinor(toMinor(row.shippingTotal.toString())),
    grandTotal: fromMinor(toMinor(row.grandTotal.toString())),
    fulfilmentMethod: row.fulfilmentMethod,
    shippingAddress:
      (row.shippingAddressJson as ShippingAddressDto | null) ?? null,
    prescriptionStatus: null,
    paymentUrl: paymentRow?.checkoutUrl ?? null,
    hasRxLines: row.hasRxLines,
    reservationExpiresAt: row.reservationExpiresAt
      ? row.reservationExpiresAt.toISOString()
      : null,
    refundedTotal: fromMinor(toMinor(row.refundedTotal.toString())),
    placedAt: row.placedAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    items,
    fulfilment,
    payment,
    downloads: row.items.flatMap((item) =>
      item.downloadGrants.map((grant) => ({
        id: PrefixedId.format('downloadGrant', grant.id),
        productId: PrefixedId.format('product', grant.productId),
        downloadsUsed: grant.downloadsUsed,
        maxDownloads: grant.maxDownloads,
        expiresAt: grant.expiresAt ? grant.expiresAt.toISOString() : null,
        revoked: grant.revokedAt !== null,
      })),
    ),
  };
}

export interface SubscriptionRow {
  id: string;
  petId: string | null;
  frequency: string;
  status: string;
  nextOrderAt: DateLike;
  cancelReason: string | null;
  authorizationRef: string | null;
  authorizationProvider: string | null;
  renewalAttempts: number;
  nextRetryAt: DateLike | null;
  lastFailureReason: string | null;
  activatedAt: DateLike | null;
  pausedAt: DateLike | null;
  cancelledAt: DateLike | null;
  createdAt: DateLike;
  updatedAt: DateLike;
  product: { id: string; name: string };
  variant: { id: string; name: string };
}

export function toSubscriptionDto(row: SubscriptionRow): SubscriptionDto {
  return {
    id: PrefixedId.format('subscription', row.id),
    productId: PrefixedId.format('product', row.product.id),
    productName: row.product.name,
    variantId: PrefixedId.format('variant', row.variant.id),
    variantName: row.variant.name,
    petId: row.petId,
    frequency: row.frequency,
    status: row.status,
    nextOrderAt: row.nextOrderAt.toISOString(),
    cancelReason: row.cancelReason,
    hasAuthorization: row.authorizationRef !== null,
    renewalAttempts: row.renewalAttempts,
    nextRetryAt: row.nextRetryAt ? row.nextRetryAt.toISOString() : null,
    lastFailureReason: row.lastFailureReason,
    activatedAt: row.activatedAt ? row.activatedAt.toISOString() : null,
    pausedAt: row.pausedAt ? row.pausedAt.toISOString() : null,
    cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
