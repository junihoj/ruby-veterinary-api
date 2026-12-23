import { Module } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import { APP_CONFIG, type AppConfig } from '../../config/config.types';
import { IdempotencyStore } from '../../shared/idempotency/idempotency.store';
import { StorageModule } from '../../shared/storage/storage.module';
import { ClinicContentModule } from '../clinic-content/clinic-content.module';
import { ClientPatientRecordsModule } from '../client-patient-records/client-patient-records.module';
import { IdentityModule } from '../identity/identity.module';
import { PharmacyAuthorisationModule } from '../pharmacy-authorisation/pharmacy-authorisation.module';
import { CommerceAccountDeletionHandler } from './application/handlers/account-deletion.handler';
import { AdminCreateProductHandler } from './application/handlers/admin-create-product.handler';
import { AdminUpdateProductHandler } from './application/handlers/admin-update-product.handler';
import { AdminCreateDownloadFileHandler } from './application/handlers/admin-create-download-file.handler';
import { AddCartItemHandler } from './application/handlers/add-cart-item.handler';
import { CancelAdminOrderHandler } from './application/handlers/cancel-admin-order.handler';
import { CancelSubscriptionHandler } from './application/handlers/cancel-subscription.handler';
import { CheckoutHandler } from './application/handlers/checkout.handler';
import { CheckoutQuoteHandler } from './application/handlers/checkout-quote.handler';
import { ClearCartHandler } from './application/handlers/clear-cart.handler';
import { CreateSubscriptionHandler } from './application/handlers/create-subscription.handler';
import { EnsureCartHandler } from './application/handlers/ensure-cart.handler';
import { GetAdminOrderHandler } from './application/handlers/get-admin-order.handler';
import { GetCartHandler } from './application/handlers/get-cart.handler';
import { GetOrderHandler } from './application/handlers/get-order.handler';
import { GetProductHandler } from './application/handlers/get-product.handler';
import { HandlePaymentWebhookHandler } from './application/handlers/handle-payment-webhook.handler';
import { HandlePrescriptionRejectedHandler } from './application/handlers/handle-prescription-rejected.handler';
import {
  CreateProductCategoryHandler,
  DeleteProductCategoryHandler,
  ListAdminProductCategoriesHandler,
  ListProductCategoriesHandler,
  UpdateProductCategoryHandler,
} from './application/handlers/catalog-category.handlers';
import {
  AdjustVariantStockHandler,
  CreateProductVariantHandler,
  DeactivateVariantHandler,
  ReplaceProductOptionsHandler,
  UpdateVariantHandler,
} from './application/handlers/catalog-variant.handlers';
import {
  ConfirmProductMediaHandler,
  GetMediaUrlHandler,
  PresignMediaUploadHandler,
  RegisterProductMediaHandler,
  RemoveProductMediaHandler,
  RequestProductMediaUploadHandler,
  UpdateProductMediaHandler,
} from './application/handlers/catalog-media.handlers';
import {
  CreateCatalogFacetHandler,
  DeleteCatalogFacetHandler,
  ListAdminCatalogFacetsHandler,
  ListPublicCatalogFacetsHandler,
  SetProductFacetsHandler,
  UpdateCatalogFacetHandler,
} from './application/handlers/catalog-facet.handlers';
import {
  CreateCompositeSlotHandler,
  CreateCompositeSlotOptionHandler,
  DeleteCompositeSlotHandler,
  DeleteCompositeSlotOptionHandler,
  DeleteDownloadFileHandler,
  ListAdminDownloadFilesHandler,
  SetGroupedMembersHandler,
  UpdateCompositeSlotHandler,
  UpdateCompositeSlotOptionHandler,
  UpdateDownloadFileHandler,
} from './application/handlers/catalog-structure.handlers';
import {
  ArchiveProductHandler,
  CatalogSellabilityReportHandler,
  GetAdminProductHandler,
  ListAdminProductsHandler,
  ListVariantStockMovementsHandler,
  PublishProductHandler,
  RestoreProductHandler,
  SubmitProductReviewHandler,
  UnpublishProductHandler,
} from './application/handlers/catalog-product.handlers';
import { ReleaseRxOrderHandler } from './application/handlers/release-rx-order.handler';
import { IssueDownloadUrlHandler } from './application/handlers/issue-download-url.handler';
import { ListAdminOrdersHandler } from './application/handlers/list-admin-orders.handler';
import { ListFulfilmentsHandler } from './application/handlers/list-fulfilments.handler';
import { ListOrderDownloadsHandler } from './application/handlers/list-order-downloads.handler';
import { ListOrdersHandler } from './application/handlers/list-orders.handler';
import { ListProductsHandler } from './application/handlers/list-products.handler';
import { ListSubscriptionsHandler } from './application/handlers/list-subscriptions.handler';
import { RefundAdminOrderHandler } from './application/handlers/refund-admin-order.handler';
import { RemoveCartItemHandler } from './application/handlers/remove-cart-item.handler';
import { TransitionFulfilmentHandler } from './application/handlers/transition-fulfilment.handler';
import { UpdateCartItemHandler } from './application/handlers/update-cart-item.handler';
import { UpdateSubscriptionHandler } from './application/handlers/update-subscription.handler';
import { OrderPaymentExpiryJob } from './application/jobs/order-payment-expiry.job';
import { PaymentReconciliationJob } from './application/jobs/payment-reconciliation.job';
import { RxDecisionExpiryJob } from './application/jobs/rx-decision-expiry.job';
import { ProductMediaCleanupJob } from './application/jobs/product-media-cleanup.job';
import { SubscriptionRenewalJob } from './application/jobs/subscription-renewal.job';
import { CommerceFacade } from './application/facades/commerce-facade';
import { CommerceFacadePort } from './application/facades/commerce-facade-port';
import { CancelOrderService } from './application/services/cancel-order.service';
import { PaymentSessionService } from './application/services/payment-session.service';
import { RefundService } from './application/services/refund.service';
import { SellabilityService } from './application/sellability.service';
import { CartRepository } from './infrastructure/repositories/cart.repository';
import { CatalogFacetRepository } from './infrastructure/repositories/catalog-facet.repository';
import { CategoryRepository } from './infrastructure/repositories/category.repository';
import { CommerceAccountDataRepository } from './infrastructure/repositories/account-data.repository';
import { CommerceDashboardRepository } from './infrastructure/repositories/commerce-dashboard.repository';
import { DownloadRepository } from './infrastructure/repositories/download.repository';
import { FulfilmentRepository } from './infrastructure/repositories/fulfilment.repository';
import { OrderRepository } from './infrastructure/repositories/order.repository';
import { PaymentRefundRepository } from './infrastructure/repositories/payment-refund.repository';
import { PaymentRepository } from './infrastructure/repositories/payment.repository';
import { ProductMediaRepository } from './infrastructure/repositories/product-media.repository';
import { ProductRepository } from './infrastructure/repositories/product.repository';
import { StockRepository } from './infrastructure/repositories/stock.repository';
import { SubscriptionRepository } from './infrastructure/repositories/subscription.repository';
import { MockPaymentGateway } from './infrastructure/payment/mock-payment.gateway';
import { PaymentGatewayPort } from './infrastructure/payment/payment-gateway.port';
import { PaystackGateway } from './infrastructure/payment/paystack.gateway';
import { AdminFulfilmentsController } from './presentation/admin-fulfilments.controller';
import { AdminOrdersController } from './presentation/admin-orders.controller';
import {
  AdminProductCategoriesController,
  ProductCategoriesController,
} from './presentation/admin-product-categories.controller';
import { AdminCatalogFacetsController } from './presentation/admin-catalog-facets.controller';
import { CatalogFacetsController } from './presentation/catalog-facets.controller';
import { AdminCatalogStructuresController } from './presentation/admin-catalog-structures.controller';
import {
  AdminProductMediaController,
  MediaController,
} from './presentation/admin-product-media.controller';
import { AdminProductVariantsController } from './presentation/admin-product-variants.controller';
import { AdminProductsController } from './presentation/admin-products.controller';
import { CartController } from './presentation/cart.controller';
import { CatalogController } from './presentation/catalog.controller';
import { CheckoutController } from './presentation/checkout.controller';
import { DownloadsController } from './presentation/downloads.controller';
import { OrdersController } from './presentation/orders.controller';
import { PaymentsWebhookController } from './presentation/payments-webhook.controller';
import { SubscriptionsController } from './presentation/subscriptions.controller';

/**
 * Commerce bounded context (schema: commerce) — M3a money path, M3b composite
 * & digital, M5 Rx hold, and M11 commerce correctness: approve-then-pay hosted
 * checkout (Paystack/NGN or the deterministic mock), refund/cancellation
 * ledgers, durable subscription renewals on pg-boss, physical fulfilment with
 * an append-only transition history, and staff order APIs. The PaymentGateway
 * port swaps adapters behind config; card data never enters this process.
 */
@Module({
  imports: [
    CqrsModule,
    ClinicContentModule,
    StorageModule,
    ClientPatientRecordsModule,
    PharmacyAuthorisationModule,
    IdentityModule,
  ],
  controllers: [
    CatalogController,
    CatalogFacetsController,
    CartController,
    CheckoutController,
    OrdersController,
    DownloadsController,
    SubscriptionsController,
    AdminProductsController,
    AdminProductVariantsController,
    AdminProductMediaController,
    MediaController,
    ProductCategoriesController,
    AdminProductCategoriesController,
    AdminCatalogFacetsController,
    AdminCatalogStructuresController,
    AdminOrdersController,
    AdminFulfilmentsController,
    PaymentsWebhookController,
  ],
  providers: [
    CommerceFacade,
    { provide: CommerceFacadePort, useExisting: CommerceFacade },
    ProductRepository,
    CartRepository,
    OrderRepository,
    PaymentRepository,
    PaymentRefundRepository,
    FulfilmentRepository,
    DownloadRepository,
    SubscriptionRepository,
    CommerceDashboardRepository,
    CommerceAccountDataRepository,
    CommerceAccountDeletionHandler,
    CategoryRepository,
    StockRepository,
    ProductMediaRepository,
    CatalogFacetRepository,
    SellabilityService,
    RefundService,
    CancelOrderService,
    PaymentSessionService,
    SubscriptionRenewalJob,
    RxDecisionExpiryJob,
    ProductMediaCleanupJob,
    OrderPaymentExpiryJob,
    PaymentReconciliationJob,
    IdempotencyStore,
    // Config-selected provider (ADR-0007/0019). Mock is refused in
    // production by config validation; Paystack requires NGN + secret key.
    {
      provide: PaymentGatewayPort,
      inject: [APP_CONFIG, MockPaymentGateway, PaystackGateway],
      useFactory: (
        config: AppConfig,
        mock: MockPaymentGateway,
        paystack: PaystackGateway,
      ): PaymentGatewayPort =>
        config.payments.provider === 'paystack' ? paystack : mock,
    },
    MockPaymentGateway,
    PaystackGateway,
    ListProductsHandler,
    GetProductHandler,
    GetCartHandler,
    EnsureCartHandler,
    ClearCartHandler,
    AddCartItemHandler,
    UpdateCartItemHandler,
    RemoveCartItemHandler,
    CheckoutQuoteHandler,
    CheckoutHandler,
    ListOrdersHandler,
    GetOrderHandler,
    ListOrderDownloadsHandler,
    IssueDownloadUrlHandler,
    ListSubscriptionsHandler,
    CreateSubscriptionHandler,
    UpdateSubscriptionHandler,
    CancelSubscriptionHandler,
    AdminCreateProductHandler,
    AdminUpdateProductHandler,
    AdminCreateDownloadFileHandler,
    HandlePaymentWebhookHandler,
    ListAdminOrdersHandler,
    GetAdminOrderHandler,
    CancelAdminOrderHandler,
    RefundAdminOrderHandler,
    ListFulfilmentsHandler,
    TransitionFulfilmentHandler,
    ListProductCategoriesHandler,
    ListAdminProductCategoriesHandler,
    CreateProductCategoryHandler,
    UpdateProductCategoryHandler,
    DeleteProductCategoryHandler,
    CreateProductVariantHandler,
    UpdateVariantHandler,
    DeactivateVariantHandler,
    AdjustVariantStockHandler,
    ReplaceProductOptionsHandler,
    PresignMediaUploadHandler,
    RegisterProductMediaHandler,
    RequestProductMediaUploadHandler,
    ConfirmProductMediaHandler,
    UpdateProductMediaHandler,
    RemoveProductMediaHandler,
    GetMediaUrlHandler,
    ListPublicCatalogFacetsHandler,
    ListAdminCatalogFacetsHandler,
    CreateCatalogFacetHandler,
    UpdateCatalogFacetHandler,
    DeleteCatalogFacetHandler,
    SetProductFacetsHandler,
    CreateCompositeSlotHandler,
    UpdateCompositeSlotHandler,
    DeleteCompositeSlotHandler,
    CreateCompositeSlotOptionHandler,
    UpdateCompositeSlotOptionHandler,
    DeleteCompositeSlotOptionHandler,
    SetGroupedMembersHandler,
    ListAdminDownloadFilesHandler,
    UpdateDownloadFileHandler,
    DeleteDownloadFileHandler,
    ListAdminProductsHandler,
    GetAdminProductHandler,
    CatalogSellabilityReportHandler,
    ListVariantStockMovementsHandler,
    SubmitProductReviewHandler,
    PublishProductHandler,
    UnpublishProductHandler,
    ArchiveProductHandler,
    RestoreProductHandler,
    // M5/M11 Rx flow: approve-then-pay and rejection convergence.
    ReleaseRxOrderHandler,
    HandlePrescriptionRejectedHandler,
  ],
  exports: [CommerceFacadePort],
})
export class CommerceModule {}
