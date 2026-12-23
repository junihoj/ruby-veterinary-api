import { AdminCreateProductCommand } from '../commands/admin-create-product.command';
import { AdminUpdateProductCommand } from '../commands/admin-update-product.command';
import { AdminCreateDownloadFileCommand } from '../commands/admin-create-download-file.command';
import { AddCartItemCommand } from '../commands/add-cart-item.command';
import {
  AdjustVariantStockCommand,
  ArchiveProductCommand,
  CreateCatalogFacetCommand,
  CreateCompositeSlotCommand,
  CreateCompositeSlotOptionCommand,
  CreateProductCategoryCommand,
  CreateProductVariantCommand,
  DeactivateVariantCommand,
  DeleteCatalogFacetCommand,
  DeleteCompositeSlotCommand,
  DeleteCompositeSlotOptionCommand,
  DeleteDownloadFileCommand,
  DeleteProductCategoryCommand,
  PresignMediaUploadCommand,
  PublishProductCommand,
  RegisterProductMediaCommand,
  ConfirmProductMediaCommand,
  RequestProductMediaUploadCommand,
  RemoveProductMediaCommand,
  ReplaceProductOptionsCommand,
  RestoreProductCommand,
  SetGroupedMembersCommand,
  SetProductFacetsCommand,
  SubmitProductReviewCommand,
  UnpublishProductCommand,
  UpdateCatalogFacetCommand,
  UpdateCompositeSlotCommand,
  UpdateCompositeSlotOptionCommand,
  UpdateDownloadFileCommand,
  UpdateProductCategoryCommand,
  UpdateProductMediaCommand,
  UpdateVariantCommand,
} from '../commands/catalog.commands';
import { CancelAdminOrderCommand } from '../commands/cancel-admin-order.command';
import { CancelSubscriptionCommand } from '../commands/cancel-subscription.command';
import { CheckoutCommand } from '../commands/checkout.command';
import { ClearCartCommand } from '../commands/clear-cart.command';
import { CreateSubscriptionCommand } from '../commands/create-subscription.command';
import { EnsureCartCommand } from '../commands/ensure-cart.command';
import { HandlePaymentWebhookCommand } from '../commands/handle-payment-webhook.command';
import { IssueDownloadUrlCommand } from '../commands/issue-download-url.command';
import { RefundAdminOrderCommand } from '../commands/refund-admin-order.command';
import { RemoveCartItemCommand } from '../commands/remove-cart-item.command';
import { TransitionFulfilmentCommand } from '../commands/transition-fulfilment.command';
import { UpdateCartItemCommand } from '../commands/update-cart-item.command';
import { UpdateSubscriptionCommand } from '../commands/update-subscription.command';
import {
  AdminDownloadFileDto,
  AdminProductCategoryDto,
  AdminProductDetailDto,
  AdminProductSummaryDto,
  AdminOrderDetailDto,
  AdminOrderSummaryDto,
  CartDto,
  CartItemDto,
  CatalogFacetDto,
  CatalogSellabilityReportItemDto,
  DownloadFileGrantDto,
  DownloadFileUploadDto,
  DownloadUrlDto,
  FulfilmentQueueItemDto,
  FulfilmentTransitionDto,
  MediaUrlDto,
  OrderDto,
  OrderRefundDto,
  PaymentWebhookAckDto,
  ProductCategoryTreeNodeDto,
  ProductDetailDto,
  ProductMediaDto,
  ProductSummaryDto,
  ProductVariantDto,
  PublishProductDto,
  QuoteDto,
  StockMovementDto,
  SubscriptionDto,
} from '../dto/commerce.responses.dto';
import {
  CatalogSellabilityReportQuery,
  GetAdminProductQuery,
  GetMediaUrlQuery,
  ListAdminCatalogFacetsQuery,
  ListAdminDownloadFilesQuery,
  ListAdminProductCategoriesQuery,
  ListAdminProductsQuery,
  ListProductCategoriesQuery,
  ListPublicCatalogFacetsQuery,
  ListVariantStockMovementsQuery,
} from '../queries/catalog.queries';
import { CheckoutQuoteQuery } from '../queries/checkout-quote.query';
import { GetAdminOrderQuery } from '../queries/get-admin-order.query';
import { GetCartQuery } from '../queries/get-cart.query';
import { GetOrderQuery } from '../queries/get-order.query';
import { GetProductQuery } from '../queries/get-product.query';
import { ListAdminOrdersQuery } from '../queries/list-admin-orders.query';
import { ListFulfilmentsQuery } from '../queries/list-fulfilments.query';
import { ListOrderDownloadsQuery } from '../queries/list-order-downloads.query';
import { ListOrdersQuery } from '../queries/list-orders.query';
import { ListProductsQuery } from '../queries/list-products.query';
import { ListSubscriptionsQuery } from '../queries/list-subscriptions.query';

export interface PagedResult<T> {
  data: T[];
  nextCursor: string | null;
  hasMore: boolean;
}

export interface CommerceDashboardCounts {
  awaitingPrescription: number;
  awaitingPayment: number;
  awaitingFulfilment: number;
  lowStock: number;
}

export interface LowStockVariant {
  variantId: string;
  productId: string;
  sku: string;
  name: string;
  stockQuantity: number;
  stockReserved: number;
  available: number;
  threshold: number;
}

/**
 * Public API of the Commerce context (§6.1). Other modules depend only on
 * this abstract port, bound to the concrete facade with `useExisting` (§3).
 *
 * M3a: catalog reads + admin CRUD, cart/quote/checkout, orders, payments
 * webhook (commerce.yaml + webhooks.yaml). M3b adds composite cart lines,
 * order downloads + signed URLs, subscriptions, and admin download-file
 * uploads. Consumers today: none (pharmacy authorisation arrives in Phase 5).
 */
export interface CommerceExportData {
  orders: Array<Record<string, unknown>>;
  subscriptions: Array<Record<string, unknown>>;
  downloadGrants: Array<Record<string, unknown>>;
}
export abstract class CommerceFacadePort {
  abstract listProducts(
    query: ListProductsQuery,
  ): Promise<PagedResult<ProductSummaryDto>>;
  abstract getProduct(query: GetProductQuery): Promise<ProductDetailDto>;
  abstract getCart(query: GetCartQuery): Promise<CartDto>;
  abstract ensureCart(command: EnsureCartCommand): Promise<CartDto>;
  abstract clearCart(command: ClearCartCommand): Promise<void>;
  abstract addCartItem(command: AddCartItemCommand): Promise<CartItemDto>;
  abstract updateCartItem(command: UpdateCartItemCommand): Promise<CartDto>;
  abstract removeCartItem(command: RemoveCartItemCommand): Promise<void>;
  abstract checkoutQuote(query: CheckoutQuoteQuery): Promise<QuoteDto>;
  abstract checkout(command: CheckoutCommand): Promise<OrderDto>;
  abstract listOrders(query: ListOrdersQuery): Promise<PagedResult<OrderDto>>;
  abstract getOrder(query: GetOrderQuery): Promise<OrderDto>;
  abstract listOrderDownloads(
    query: ListOrderDownloadsQuery,
  ): Promise<DownloadFileGrantDto[]>;
  abstract issueDownloadUrl(
    command: IssueDownloadUrlCommand,
  ): Promise<DownloadUrlDto>;
  abstract listSubscriptions(
    query: ListSubscriptionsQuery,
  ): Promise<SubscriptionDto[]>;
  abstract createSubscription(
    command: CreateSubscriptionCommand,
  ): Promise<SubscriptionDto>;
  abstract updateSubscription(
    command: UpdateSubscriptionCommand,
  ): Promise<SubscriptionDto>;
  abstract cancelSubscription(
    command: CancelSubscriptionCommand,
  ): Promise<void>;
  abstract adminCreateProduct(
    command: AdminCreateProductCommand,
  ): Promise<ProductDetailDto>;
  abstract adminUpdateProduct(
    command: AdminUpdateProductCommand,
  ): Promise<ProductDetailDto>;
  abstract adminCreateDownloadFile(
    command: AdminCreateDownloadFileCommand,
  ): Promise<DownloadFileUploadDto>;
  abstract handlePaymentWebhook(
    command: HandlePaymentWebhookCommand,
  ): Promise<PaymentWebhookAckDto>;

  /** M11 staff APIs: orders, refunds/cancellations, physical fulfilment. */
  abstract listAdminOrders(
    query: ListAdminOrdersQuery,
  ): Promise<PagedResult<AdminOrderSummaryDto>>;
  abstract getAdminOrder(
    query: GetAdminOrderQuery,
  ): Promise<AdminOrderDetailDto>;
  abstract cancelAdminOrder(
    command: CancelAdminOrderCommand,
  ): Promise<AdminOrderDetailDto>;
  abstract refundAdminOrder(
    command: RefundAdminOrderCommand,
  ): Promise<OrderRefundDto>;
  abstract listAdminFulfilments(
    query: ListFulfilmentsQuery,
  ): Promise<PagedResult<FulfilmentQueueItemDto>>;
  abstract transitionAdminFulfilment(
    command: TransitionFulfilmentCommand,
  ): Promise<FulfilmentTransitionDto>;

  // M12 catalog onboarding
  abstract listAdminProducts(
    query: ListAdminProductsQuery,
  ): Promise<PagedResult<AdminProductSummaryDto>>;
  abstract getAdminProduct(
    query: GetAdminProductQuery,
  ): Promise<AdminProductDetailDto>;
  abstract catalogSellabilityReport(
    query: CatalogSellabilityReportQuery,
  ): Promise<PagedResult<CatalogSellabilityReportItemDto>>;
  abstract listProductCategories(
    query: ListProductCategoriesQuery,
  ): Promise<ProductCategoryTreeNodeDto[]>;
  abstract listAdminProductCategories(
    query: ListAdminProductCategoriesQuery,
  ): Promise<AdminProductCategoryDto[]>;
  abstract createProductCategory(
    command: CreateProductCategoryCommand,
  ): Promise<AdminProductCategoryDto>;
  abstract updateProductCategory(
    command: UpdateProductCategoryCommand,
  ): Promise<AdminProductCategoryDto>;
  abstract deleteProductCategory(
    command: DeleteProductCategoryCommand,
  ): Promise<void>;
  abstract createProductVariant(
    command: CreateProductVariantCommand,
  ): Promise<ProductVariantDto>;
  abstract updateVariant(
    command: UpdateVariantCommand,
  ): Promise<ProductVariantDto>;
  abstract deactivateVariant(
    command: DeactivateVariantCommand,
  ): Promise<ProductVariantDto>;
  abstract adjustVariantStock(
    command: AdjustVariantStockCommand,
  ): Promise<{ variant: ProductVariantDto; movement: StockMovementDto }>;
  abstract replaceProductOptions(
    command: ReplaceProductOptionsCommand,
  ): Promise<ProductDetailDto>;
  abstract listVariantStockMovements(
    query: ListVariantStockMovementsQuery,
  ): Promise<PagedResult<StockMovementDto>>;
  abstract presignMediaUpload(
    command: PresignMediaUploadCommand,
  ): Promise<{ objectKey: string; uploadUrl: string; expiresIn: number }>;
  abstract registerProductMedia(
    command: RegisterProductMediaCommand,
  ): Promise<ProductMediaDto>;
  abstract requestProductMediaUpload(
    command: RequestProductMediaUploadCommand,
  ): Promise<{
    id: string;
    objectKey: string;
    uploadUrl: string;
    expiresIn: number;
  }>;
  abstract confirmProductMedia(
    command: ConfirmProductMediaCommand,
  ): Promise<ProductMediaDto>;
  abstract updateProductMedia(
    command: UpdateProductMediaCommand,
  ): Promise<ProductMediaDto>;
  abstract removeProductMedia(
    command: RemoveProductMediaCommand,
  ): Promise<void>;
  abstract getMediaUrl(query: GetMediaUrlQuery): Promise<MediaUrlDto>;
  abstract listPublicCatalogFacets(
    query: ListPublicCatalogFacetsQuery,
  ): Promise<CatalogFacetDto[]>;
  abstract listAdminCatalogFacets(
    query: ListAdminCatalogFacetsQuery,
  ): Promise<CatalogFacetDto[]>;
  abstract createCatalogFacet(
    command: CreateCatalogFacetCommand,
  ): Promise<CatalogFacetDto>;
  abstract updateCatalogFacet(
    command: UpdateCatalogFacetCommand,
  ): Promise<CatalogFacetDto>;
  abstract deleteCatalogFacet(
    command: DeleteCatalogFacetCommand,
  ): Promise<void>;
  abstract setProductFacets(
    command: SetProductFacetsCommand,
  ): Promise<ProductDetailDto>;
  abstract createCompositeSlot(
    command: CreateCompositeSlotCommand,
  ): Promise<ProductDetailDto>;
  abstract updateCompositeSlot(
    command: UpdateCompositeSlotCommand,
  ): Promise<ProductDetailDto>;
  abstract deleteCompositeSlot(
    command: DeleteCompositeSlotCommand,
  ): Promise<void>;
  abstract createCompositeSlotOption(
    command: CreateCompositeSlotOptionCommand,
  ): Promise<ProductDetailDto>;
  abstract updateCompositeSlotOption(
    command: UpdateCompositeSlotOptionCommand,
  ): Promise<ProductDetailDto>;
  abstract deleteCompositeSlotOption(
    command: DeleteCompositeSlotOptionCommand,
  ): Promise<void>;
  abstract setGroupedMembers(
    command: SetGroupedMembersCommand,
  ): Promise<ProductDetailDto>;
  abstract listAdminDownloadFiles(
    query: ListAdminDownloadFilesQuery,
  ): Promise<AdminDownloadFileDto[]>;
  abstract updateDownloadFile(
    command: UpdateDownloadFileCommand,
  ): Promise<void>;
  abstract deleteDownloadFile(
    command: DeleteDownloadFileCommand,
  ): Promise<void>;
  abstract submitProductReview(
    command: SubmitProductReviewCommand,
  ): Promise<AdminProductDetailDto>;
  abstract publishProduct(
    command: PublishProductCommand,
  ): Promise<PublishProductDto>;
  abstract unpublishProduct(
    command: UnpublishProductCommand,
  ): Promise<AdminProductDetailDto>;
  abstract archiveProduct(
    command: ArchiveProductCommand,
  ): Promise<AdminProductDetailDto>;
  abstract restoreProduct(
    command: RestoreProductCommand,
  ): Promise<AdminProductDetailDto>;

  /** M10 dashboard + low-stock monitoring reads. */
  abstract getDashboardCounts(
    defaultThreshold: number,
  ): Promise<CommerceDashboardCounts>;
  abstract listLowStockVariants(
    defaultThreshold: number,
  ): Promise<LowStockVariant[]>;

  /** M14 privacy: data-export section and retention-aware deletion handling. */
  abstract exportCommerceData(userId: string): Promise<CommerceExportData>;
  abstract applyAccountDeletion(userId: string): Promise<void>;
}
