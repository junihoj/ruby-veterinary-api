import { AdminCreateProductCommand } from '../commands/admin-create-product.command';
import { AdminUpdateProductCommand } from '../commands/admin-update-product.command';
import { AdminCreateDownloadFileCommand } from '../commands/admin-create-download-file.command';
import { AddCartItemCommand } from '../commands/add-cart-item.command';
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
  AdminOrderDetailDto,
  AdminOrderSummaryDto,
  CartDto,
  CartItemDto,
  DownloadFileGrantDto,
  DownloadFileUploadDto,
  DownloadUrlDto,
  FulfilmentQueueItemDto,
  FulfilmentTransitionDto,
  OrderDto,
  OrderRefundDto,
  PaymentWebhookAckDto,
  ProductDetailDto,
  ProductSummaryDto,
  QuoteDto,
  SubscriptionDto,
} from '../dto/commerce.responses.dto';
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

  /** M10 dashboard + low-stock monitoring reads. */
  abstract getDashboardCounts(
    defaultThreshold: number,
  ): Promise<CommerceDashboardCounts>;
  abstract listLowStockVariants(
    defaultThreshold: number,
  ): Promise<LowStockVariant[]>;
}
