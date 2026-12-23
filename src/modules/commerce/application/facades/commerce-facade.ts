import { Injectable } from '@nestjs/common';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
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
  AdminOrderDetailDto,
  AdminOrderSummaryDto,
  AdminProductCategoryDto,
  AdminProductDetailDto,
  AdminProductSummaryDto,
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
import { CommerceFacadePort, PagedResult } from './commerce-facade-port';
import {
  CommerceDashboardCounts,
  LowStockVariant,
  CommerceExportData,
} from './commerce-facade-port';
import { CommerceDashboardRepository } from '../../infrastructure/repositories/commerce-dashboard.repository';
import { CommerceAccountDataRepository } from '../../infrastructure/repositories/account-data.repository';

/**
 * Concrete facade for the Commerce context (§3). Body is bus delegation only —
 * no business logic. Handlers own the behaviour.
 */
@Injectable()
export class CommerceFacade implements CommerceFacadePort {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
    private readonly dashboard: CommerceDashboardRepository,
    private readonly accountData: CommerceAccountDataRepository,
  ) {}

  listProducts(
    query: ListProductsQuery,
  ): Promise<PagedResult<ProductSummaryDto>> {
    return this.queries.execute(query);
  }
  getProduct(query: GetProductQuery): Promise<ProductDetailDto> {
    return this.queries.execute(query);
  }
  getCart(query: GetCartQuery): Promise<CartDto> {
    return this.queries.execute(query);
  }
  ensureCart(command: EnsureCartCommand): Promise<CartDto> {
    return this.commands.execute(command);
  }
  clearCart(command: ClearCartCommand): Promise<void> {
    return this.commands.execute(command);
  }
  addCartItem(command: AddCartItemCommand): Promise<CartItemDto> {
    return this.commands.execute(command);
  }
  updateCartItem(command: UpdateCartItemCommand): Promise<CartDto> {
    return this.commands.execute(command);
  }
  removeCartItem(command: RemoveCartItemCommand): Promise<void> {
    return this.commands.execute(command);
  }
  checkoutQuote(query: CheckoutQuoteQuery): Promise<QuoteDto> {
    return this.queries.execute(query);
  }
  checkout(command: CheckoutCommand): Promise<OrderDto> {
    return this.commands.execute(command);
  }
  listOrders(query: ListOrdersQuery): Promise<PagedResult<OrderDto>> {
    return this.queries.execute(query);
  }
  getOrder(query: GetOrderQuery): Promise<OrderDto> {
    return this.queries.execute(query);
  }
  listOrderDownloads(
    query: ListOrderDownloadsQuery,
  ): Promise<DownloadFileGrantDto[]> {
    return this.queries.execute(query);
  }
  issueDownloadUrl(command: IssueDownloadUrlCommand): Promise<DownloadUrlDto> {
    return this.commands.execute(command);
  }
  listSubscriptions(query: ListSubscriptionsQuery): Promise<SubscriptionDto[]> {
    return this.queries.execute(query);
  }
  createSubscription(
    command: CreateSubscriptionCommand,
  ): Promise<SubscriptionDto> {
    return this.commands.execute(command);
  }
  updateSubscription(
    command: UpdateSubscriptionCommand,
  ): Promise<SubscriptionDto> {
    return this.commands.execute(command);
  }
  cancelSubscription(command: CancelSubscriptionCommand): Promise<void> {
    return this.commands.execute(command);
  }
  adminCreateProduct(
    command: AdminCreateProductCommand,
  ): Promise<ProductDetailDto> {
    return this.commands.execute(command);
  }
  adminUpdateProduct(
    command: AdminUpdateProductCommand,
  ): Promise<ProductDetailDto> {
    return this.commands.execute(command);
  }
  adminCreateDownloadFile(
    command: AdminCreateDownloadFileCommand,
  ): Promise<DownloadFileUploadDto> {
    return this.commands.execute(command);
  }
  handlePaymentWebhook(
    command: HandlePaymentWebhookCommand,
  ): Promise<PaymentWebhookAckDto> {
    return this.commands.execute(command);
  }
  listAdminOrders(
    query: ListAdminOrdersQuery,
  ): Promise<PagedResult<AdminOrderSummaryDto>> {
    return this.queries.execute(query);
  }
  getAdminOrder(query: GetAdminOrderQuery): Promise<AdminOrderDetailDto> {
    return this.queries.execute(query);
  }
  cancelAdminOrder(
    command: CancelAdminOrderCommand,
  ): Promise<AdminOrderDetailDto> {
    return this.commands.execute(command);
  }
  refundAdminOrder(command: RefundAdminOrderCommand): Promise<OrderRefundDto> {
    return this.commands.execute(command);
  }
  listAdminFulfilments(
    query: ListFulfilmentsQuery,
  ): Promise<PagedResult<FulfilmentQueueItemDto>> {
    return this.queries.execute(query);
  }
  transitionAdminFulfilment(
    command: TransitionFulfilmentCommand,
  ): Promise<FulfilmentTransitionDto> {
    return this.commands.execute(command);
  }
  listAdminProducts(
    query: ListAdminProductsQuery,
  ): Promise<PagedResult<AdminProductSummaryDto>> {
    return this.queries.execute(query);
  }
  getAdminProduct(query: GetAdminProductQuery): Promise<AdminProductDetailDto> {
    return this.queries.execute(query);
  }
  catalogSellabilityReport(
    query: CatalogSellabilityReportQuery,
  ): Promise<PagedResult<CatalogSellabilityReportItemDto>> {
    return this.queries.execute(query);
  }
  listProductCategories(
    query: ListProductCategoriesQuery,
  ): Promise<ProductCategoryTreeNodeDto[]> {
    return this.queries.execute(query);
  }
  listAdminProductCategories(
    query: ListAdminProductCategoriesQuery,
  ): Promise<AdminProductCategoryDto[]> {
    return this.queries.execute(query);
  }
  createProductCategory(
    command: CreateProductCategoryCommand,
  ): Promise<AdminProductCategoryDto> {
    return this.commands.execute(command);
  }
  updateProductCategory(
    command: UpdateProductCategoryCommand,
  ): Promise<AdminProductCategoryDto> {
    return this.commands.execute(command);
  }
  deleteProductCategory(command: DeleteProductCategoryCommand): Promise<void> {
    return this.commands.execute(command);
  }
  createProductVariant(
    command: CreateProductVariantCommand,
  ): Promise<ProductVariantDto> {
    return this.commands.execute(command);
  }
  updateVariant(command: UpdateVariantCommand): Promise<ProductVariantDto> {
    return this.commands.execute(command);
  }
  deactivateVariant(
    command: DeactivateVariantCommand,
  ): Promise<ProductVariantDto> {
    return this.commands.execute(command);
  }
  adjustVariantStock(
    command: AdjustVariantStockCommand,
  ): Promise<{ variant: ProductVariantDto; movement: StockMovementDto }> {
    return this.commands.execute(command);
  }
  replaceProductOptions(
    command: ReplaceProductOptionsCommand,
  ): Promise<ProductDetailDto> {
    return this.commands.execute(command);
  }
  listVariantStockMovements(
    query: ListVariantStockMovementsQuery,
  ): Promise<PagedResult<StockMovementDto>> {
    return this.queries.execute(query);
  }
  presignMediaUpload(
    command: PresignMediaUploadCommand,
  ): Promise<{ objectKey: string; uploadUrl: string; expiresIn: number }> {
    return this.commands.execute(command);
  }
  registerProductMedia(
    command: RegisterProductMediaCommand,
  ): Promise<ProductMediaDto> {
    return this.commands.execute(command);
  }
  requestProductMediaUpload(
    command: RequestProductMediaUploadCommand,
  ): Promise<{
    id: string;
    objectKey: string;
    uploadUrl: string;
    expiresIn: number;
  }> {
    return this.commands.execute(command);
  }
  confirmProductMedia(
    command: ConfirmProductMediaCommand,
  ): Promise<ProductMediaDto> {
    return this.commands.execute(command);
  }
  updateProductMedia(
    command: UpdateProductMediaCommand,
  ): Promise<ProductMediaDto> {
    return this.commands.execute(command);
  }
  removeProductMedia(command: RemoveProductMediaCommand): Promise<void> {
    return this.commands.execute(command);
  }
  getMediaUrl(query: GetMediaUrlQuery): Promise<MediaUrlDto> {
    return this.queries.execute(query);
  }
  listPublicCatalogFacets(
    query: ListPublicCatalogFacetsQuery,
  ): Promise<CatalogFacetDto[]> {
    return this.queries.execute(query);
  }
  listAdminCatalogFacets(
    query: ListAdminCatalogFacetsQuery,
  ): Promise<CatalogFacetDto[]> {
    return this.queries.execute(query);
  }
  createCatalogFacet(
    command: CreateCatalogFacetCommand,
  ): Promise<CatalogFacetDto> {
    return this.commands.execute(command);
  }
  updateCatalogFacet(
    command: UpdateCatalogFacetCommand,
  ): Promise<CatalogFacetDto> {
    return this.commands.execute(command);
  }
  deleteCatalogFacet(command: DeleteCatalogFacetCommand): Promise<void> {
    return this.commands.execute(command);
  }
  setProductFacets(
    command: SetProductFacetsCommand,
  ): Promise<ProductDetailDto> {
    return this.commands.execute(command);
  }
  createCompositeSlot(
    command: CreateCompositeSlotCommand,
  ): Promise<ProductDetailDto> {
    return this.commands.execute(command);
  }
  updateCompositeSlot(
    command: UpdateCompositeSlotCommand,
  ): Promise<ProductDetailDto> {
    return this.commands.execute(command);
  }
  deleteCompositeSlot(command: DeleteCompositeSlotCommand): Promise<void> {
    return this.commands.execute(command);
  }
  createCompositeSlotOption(
    command: CreateCompositeSlotOptionCommand,
  ): Promise<ProductDetailDto> {
    return this.commands.execute(command);
  }
  updateCompositeSlotOption(
    command: UpdateCompositeSlotOptionCommand,
  ): Promise<ProductDetailDto> {
    return this.commands.execute(command);
  }
  deleteCompositeSlotOption(
    command: DeleteCompositeSlotOptionCommand,
  ): Promise<void> {
    return this.commands.execute(command);
  }
  setGroupedMembers(
    command: SetGroupedMembersCommand,
  ): Promise<ProductDetailDto> {
    return this.commands.execute(command);
  }
  listAdminDownloadFiles(
    query: ListAdminDownloadFilesQuery,
  ): Promise<AdminDownloadFileDto[]> {
    return this.queries.execute(query);
  }
  updateDownloadFile(command: UpdateDownloadFileCommand): Promise<void> {
    return this.commands.execute(command);
  }
  deleteDownloadFile(command: DeleteDownloadFileCommand): Promise<void> {
    return this.commands.execute(command);
  }
  submitProductReview(
    command: SubmitProductReviewCommand,
  ): Promise<AdminProductDetailDto> {
    return this.commands.execute(command);
  }
  publishProduct(command: PublishProductCommand): Promise<PublishProductDto> {
    return this.commands.execute(command);
  }
  unpublishProduct(
    command: UnpublishProductCommand,
  ): Promise<AdminProductDetailDto> {
    return this.commands.execute(command);
  }
  archiveProduct(
    command: ArchiveProductCommand,
  ): Promise<AdminProductDetailDto> {
    return this.commands.execute(command);
  }
  restoreProduct(
    command: RestoreProductCommand,
  ): Promise<AdminProductDetailDto> {
    return this.commands.execute(command);
  }
  getDashboardCounts(
    defaultThreshold: number,
  ): Promise<CommerceDashboardCounts> {
    return this.dashboard.getCounts(defaultThreshold);
  }
  listLowStockVariants(defaultThreshold: number): Promise<LowStockVariant[]> {
    return this.dashboard.listLowStock(defaultThreshold);
  }

  exportCommerceData(userId: string): Promise<CommerceExportData> {
    return this.accountData.exportByUserId(userId);
  }

  async applyAccountDeletion(userId: string): Promise<void> {
    await this.accountData.applyDeletion(userId);
  }
}
