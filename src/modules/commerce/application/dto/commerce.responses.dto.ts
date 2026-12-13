import { ShippingAddressDto } from './commerce.requests.dto';

/**
 * Commerce API response shapes (commerce.yaml M3a). Money is always a
 * decimal string, ids are always prefixed (prd_/var_/crt_/cit_/ord_/oit_/
 * ful_/pay_), and card data never appears (ADR-0007).
 */

export interface ProductCategoryRefDto {
  id: string;
  name: string;
  slug: string;
}

export interface ProductVariantDto {
  id: string;
  name: string;
  sku: string;
  price: string;
  compareAtPrice: string | null;
  currency: string;
  availableQuantity: number;
  stockReserved: number;
  isDefault: boolean;
  active: boolean;
  weightGrams: number | null;
  optionValues?: ProductVariantOptionValueDto[];
}

export interface ProductVariantOptionValueDto {
  optionId: string;
  optionName: string;
  optionValueId: string;
  value: string;
}

export interface ProductMediaDto {
  id: string;
  url: string;
  widthPx: number | null;
  heightPx: number | null;
  altText: string | null;
  decorative?: boolean;
  status?: string;
  sortOrder: number;
  primary: boolean;
}

export interface ProductFacetsDto {
  petTypes: string[];
  lifeStages: string[];
  conditions: string[];
}

export interface ProductOptionValueDto {
  id: string;
  value: string;
  position: number;
}

export interface ProductOptionDto {
  id: string;
  name: string;
  position: number;
  values: ProductOptionValueDto[];
}

export interface ProductSummaryDto {
  id: string;
  categoryId: string;
  name: string;
  slug: string;
  summary: string;
  productType: string;
  isVirtual: boolean;
  isDownloadable: boolean;
  requiresPrescription: boolean;
  featured: boolean;
  /** false for grouped/external/composite (M3a: composite blocked until 3b). */
  purchasable: boolean;
  fromPrice: string | null;
  currency: string | null;
  externalUrl: string | null;
  buttonText: string | null;
  category: ProductCategoryRefDto;
  /** M12 primary image (null when none). */
  primaryImage?: ProductMediaDto | null;
}

export interface ProductDetailDto extends ProductSummaryDto {
  descriptionMd: string | null;
  requiresPetClaim: boolean;
  pricingMode: string | null;
  published: boolean;
  facets: ProductFacetsDto;
  variants: ProductVariantDto[];
  /** M12 media gallery (ordered; primary first). */
  media?: ProductMediaDto[];
  /** M12 variable-product option definitions. */
  options?: ProductOptionDto[];
  members: Array<{
    productId: string;
    name: string;
    slug: string;
    summary: string;
    fromPrice: string | null;
    sortOrder: number;
  }>;
  slots: Array<{
    id: string;
    name: string;
    description: string | null;
    position: number;
    minSelect: number;
    maxSelect: number;
    options: Array<{
      id: string;
      productId: string;
      name: string;
      slug: string;
      variantId: string | null;
      quantity: number;
      priceOverride: string | null;
    }>;
  }>;
}

export interface CartItemComponentDto {
  slotId: string;
  productId: string;
  variantId: string;
  quantity: number;
}

export interface CartItemDto {
  id: string;
  productId: string;
  /** null for sum-priced composite lines (commerce.md cart_items). */
  variantId: string | null;
  name: string;
  slug: string;
  variantName: string | null;
  productType: string;
  requiresPrescription: boolean;
  quantity: number;
  unitPrice: string;
  lineTotal: string;
  currency: string;
  petId: string | null;
  addedAt: string;
  /** Composite selections (pick list); empty for plain variant lines. */
  components: CartItemComponentDto[];
}

export interface CartDto {
  id: string | null;
  status: string;
  /** Sum of line quantities. */
  itemCount: number;
  subtotal: string;
  currency: string;
  items: CartItemDto[];
}

export interface QuoteLineDto {
  /** null for sum-priced composite lines. */
  variantId: string | null;
  quantity: number;
  unitPrice: string;
  lineTotal: string;
}

/** Advisory pre-checkout issue (M11). Checkout still enforces each rule. */
export interface CheckoutBlockerDto {
  code:
    | 'PET_REQUIRED_FOR_PRESCRIPTION'
    | 'PRIMARY_VET_REQUIRED'
    | 'CURRENCY_MISMATCH'
    | 'ITEM_UNAVAILABLE';
  message: string;
  petId?: string;
  lineId?: string;
}

export interface QuoteDto {
  fulfilmentMethod: string;
  currency: string;
  subtotal: string;
  taxTotal: string;
  shippingTotal: string;
  grandTotal: string;
  lines: QuoteLineDto[];
  /** M11 cart/quote blockers; empty when the cart can check out. */
  checkoutBlockers: CheckoutBlockerDto[];
}

export interface OrderItemDto {
  id: string;
  productId: string;
  variantId: string | null;
  name: string;
  quantity: number;
  unitPrice: string;
  lineTotal: string;
  petId: string | null;
  /** Composite selection snapshot (staff pick list); [] on plain lines. */
  components: Array<{
    slotId: string;
    productId: string;
    variantId: string;
    quantity: number;
  }>;
}

/** Grant summary attached to the order detail (file detail lives on
 *  GET /orders/{id}/downloads). */
export interface OrderDownloadGrantDto {
  id: string;
  productId: string;
  downloadsUsed: number;
  maxDownloads: number | null;
  expiresAt: string | null;
  revoked: boolean;
}

export interface FulfilmentDto {
  id: string;
  method: string;
  status: string;
  carrier: string | null;
  trackingNumber: string | null;
  trackingUrl: string | null;
  pickupCode: string | null;
  collectedBy: string | null;
  pickupVerified: boolean;
  estimatedReadyAt: string | null;
  packedAt: string | null;
  shippedAt: string | null;
  readyAt: string | null;
  pickedUpAt: string | null;
  completedAt: string | null;
}

export interface PaymentDto {
  id: string;
  gateway: string;
  status: string;
  amount: string;
  currency: string;
  gatewayPaymentRef: string | null;
  checkoutUrl: string | null;
  refundedAmount: string;
  failureCode: string | null;
  failureReason: string | null;
  capturedAt: string | null;
}

export interface OrderDto {
  id: string;
  status: string;
  currency: string;
  subtotal: string;
  taxTotal: string;
  shippingTotal: string;
  grandTotal: string;
  fulfilmentMethod: string;
  shippingAddress: ShippingAddressDto | null;
  /** Filled by Pharmacy (M5); always null while Rx lines are blocked. */
  /** Aggregate pharmacy state of this order (M5: null = no Rx lines). */
  prescriptionStatus: string | null;
  /** Hosted checkout URL when a payment session is active (M11). */
  paymentUrl: string | null;
  hasRxLines: boolean;
  reservationExpiresAt: string | null;
  refundedTotal: string;
  placedAt: string;
  updatedAt: string;
  items: OrderItemDto[];
  fulfilment: FulfilmentDto | null;
  payment: PaymentDto | null;
  /** Download entitlements issued at capture (M3b); [] until paid. */
  downloads: OrderDownloadGrantDto[];
}

/** Auditable refund ledger row (M11). */
export interface OrderRefundDto {
  id: string;
  paymentId: string;
  orderId: string;
  amount: string;
  currency: string;
  reason: string;
  status: string;
  providerRef: string | null;
  failureReason: string | null;
  requestedBy: string;
  createdAt: string;
  processedAt: string | null;
}

export interface AdminOrderSummaryDto {
  id: string;
  status: string;
  userId: string;
  currency: string;
  grandTotal: string;
  refundedTotal: string;
  fulfilmentMethod: string;
  paymentStatus: string | null;
  fulfilmentStatus: string | null;
  hasRxLines: boolean;
  itemCount: number;
  placedAt: string;
  updatedAt: string;
}

export interface AdminOrderDetailDto extends AdminOrderSummaryDto {
  subtotal: string;
  taxTotal: string;
  shippingTotal: string;
  shippingAddress: ShippingAddressDto | null;
  prescriptionStatus: string | null;
  reservationExpiresAt: string | null;
  paidAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  items: OrderItemDto[];
  payment: PaymentDto | null;
  refunds: OrderRefundDto[];
  fulfilments: FulfilmentDto[];
  fulfilmentEvents: Array<{
    id: string;
    fulfilmentId: string;
    fromStatus: string;
    toStatus: string;
    actorUserId: string | null;
    metadata: Record<string, unknown> | null;
    createdAt: string;
  }>;
}

export interface FulfilmentQueueItemDto {
  id: string;
  orderId: string;
  orderStatus: string;
  method: string;
  status: string;
  trackingNumber: string | null;
  trackingUrl: string | null;
  collectedBy: string | null;
  pickupVerified: boolean;
  createdAt: string;
  items: Array<{
    orderItemId: string;
    name: string;
    quantity: number;
    components: Array<{
      productId: string;
      variantId: string;
      quantity: number;
    }>;
  }>;
}

export interface FulfilmentTransitionDto extends FulfilmentQueueItemDto {
  fromStatus: string;
}

/** POST /webhooks/payments acknowledgement body. */
export interface PaymentWebhookAckDto {
  received: boolean;
  duplicate: boolean;
  ignored?: boolean;
}

/** GET /orders/{id}/downloads — one entry per granted file (M3b). */
export interface DownloadFileGrantDto {
  grantId: string;
  fileName: string;
  fileSizeBytes: number;
  mimeType: string;
  downloadsUsed: number;
  maxDownloads: number | null;
  /** null when maxDownloads is null (unlimited). */
  remainingDownloads: number | null;
  expiresAt: string | null;
  revoked: boolean;
}

/** POST /downloads/{grantId}/url — short-lived signed GET URL (M3b). */
export interface DownloadUrlDto {
  grantId: string;
  fileName: string;
  url: string;
  expiresIn: number;
}

/** Subscription auto-refill row (commerce.yaml Subscriptions). */
export interface SubscriptionDto {
  id: string;
  productId: string;
  productName: string;
  variantId: string;
  variantName: string;
  petId: string | null;
  frequency: string;
  status: string;
  nextOrderAt: string;
  cancelReason: string | null;
  hasAuthorization: boolean;
  renewalAttempts: number;
  nextRetryAt: string | null;
  lastFailureReason: string | null;
  activatedAt: string | null;
  pausedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** POST /admin/products/{id}/download-files — record + presigned PUT. */
export interface DownloadFileUploadDto {
  id: string;
  productId: string;
  fileName: string;
  objectKey: string;
  fileSizeBytes: number;
  mimeType: string;
  uploadUrl: string;
  uploadExpiresIn: number;
}

// ---------------------------------------------------------------------------
// M12 catalog onboarding
// ---------------------------------------------------------------------------

export interface SellabilityBlockerDto {
  code: string;
  field?: string;
  message: string;
}

export interface AdminProductSummaryDto {
  id: string;
  name: string;
  slug: string;
  productType: string;
  catalogStatus: string;
  published: boolean;
  category: ProductCategoryRefDto;
  fromPrice: string | null;
  currency: string | null;
  variantCount: number;
  primaryImage: ProductMediaDto | null;
  blockerCount: number;
  updatedAt: string;
}

export interface AdminDownloadFileDto {
  id: string;
  productId: string;
  fileName: string;
  objectKey: string;
  fileSizeBytes: number;
  mimeType: string;
  sortOrder: number;
  createdAt: string;
}

export interface AdminProductDetailDto extends ProductDetailDto {
  catalogStatus: string;
  publishedAt: string | null;
  archivedAt: string | null;
  reviewRequestedAt: string | null;
  media: ProductMediaDto[];
  options: ProductOptionDto[];
  downloadFiles: AdminDownloadFileDto[];
  blockers: SellabilityBlockerDto[];
}

export interface StockMovementDto {
  id: string;
  variantId: string;
  delta: number;
  resultingQuantity: number;
  reasonCode: string;
  note: string | null;
  actorUserId: string | null;
  createdAt: string;
}

export interface AdminProductCategoryDto {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  parentId: string | null;
  sortOrder: number;
  productCount: number;
  children: AdminProductCategoryDto[];
}

export interface ProductCategoryTreeNodeDto {
  id: string;
  name: string;
  slug: string;
  sortOrder: number;
  productCount: number;
  children: ProductCategoryTreeNodeDto[];
}

export interface CatalogFacetDto {
  id: string;
  facetType: string;
  value: string;
  slug: string;
  sortOrder: number;
  active: boolean;
}

export interface CatalogSellabilityReportItemDto {
  productId: string;
  name: string;
  slug: string;
  catalogStatus: string;
  blockers: SellabilityBlockerDto[];
}

export interface PublishProductDto {
  product: AdminProductDetailDto;
  blockers: SellabilityBlockerDto[];
}

export interface MediaUrlDto {
  url: string;
  expiresIn: number;
}
