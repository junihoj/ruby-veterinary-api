import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { Audited } from '../../../shared/cross-cutting/audited.decorator';
import {
  CurrentUser,
  Requires,
} from '../../../shared/cross-cutting/decorators';
import type { AuthUser } from '../../../shared/cross-cutting/decorators';
import { Idempotent } from '../../../shared/idempotency/idempotency.decorator';
import { IdempotencyInterceptor } from '../../../shared/idempotency/idempotency.interceptor';
import { toLimit } from '../../../shared/cross-cutting/pagination';
import { CancelAdminOrderCommand } from '../application/commands/cancel-admin-order.command';
import { RefundAdminOrderCommand } from '../application/commands/refund-admin-order.command';
import {
  CancelAdminOrderDto,
  RefundAdminOrderDto,
} from '../application/dto/commerce.requests.dto';
import {
  AdminOrderDetailDto,
  AdminOrderSummaryDto,
  OrderRefundDto,
} from '../application/dto/commerce.responses.dto';
import { CommerceFacadePort } from '../application/facades/commerce-facade-port';
import { GetAdminOrderQuery } from '../application/queries/get-admin-order.query';
import { ListAdminOrdersQuery } from '../application/queries/list-admin-orders.query';

const ORDER_STATUSES = [
  'pending_payment',
  'awaiting_prescription',
  'awaiting_payment',
  'paid',
  'fulfilling',
  'fulfilled',
  'cancelled',
  'refunded',
];

/**
 * Staff order operations (M11, commerce.yaml admin orders). Reads need
 * `orders:read`; cancellation and refunds need `orders:write` and are audited
 * automatically by the staff-write interceptor.
 */
@Controller('admin/orders')
@ApiTags('Orders')
@ApiBearerAuth()
@Requires({ permissions: ['orders:read'] })
export class AdminOrdersController {
  constructor(private readonly commerce: CommerceFacadePort) {}

  @Get()
  @ApiOperation({
    operationId: 'listAdminOrders',
    summary: 'Staff order list with commerce/fulfilment/refund filters',
  })
  @ApiOkResponse({ description: 'Orders (cursor-paginated, newest first).' })
  @ApiQuery({ name: 'status', required: false, enum: ORDER_STATUSES })
  @ApiQuery({ name: 'fulfilmentStatus', required: false })
  @ApiQuery({
    name: 'method',
    required: false,
    enum: ['ship', 'pickup', 'digital'],
  })
  @ApiQuery({ name: 'paymentStatus', required: false })
  @ApiQuery({ name: 'userId', required: false })
  @ApiQuery({ name: 'hasRx', required: false, type: Boolean })
  @ApiQuery({ name: 'hasRefunds', required: false, type: Boolean })
  @ApiQuery({ name: 'from', required: false, description: 'ISO date-time' })
  @ApiQuery({ name: 'to', required: false, description: 'ISO date-time' })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: '1–100, default 20',
  })
  @ApiQuery({ name: 'cursor', required: false, description: 'ord_… cursor' })
  @ApiUnauthorizedResponse({
    description: 'INVALID_CREDENTIALS or TOKEN_EXPIRED.',
  })
  @ApiForbiddenResponse({ description: 'STAFF_ONLY — missing orders:read.' })
  async list(
    @Query('status') status?: string,
    @Query('fulfilmentStatus') fulfilmentStatus?: string,
    @Query('method') method?: string,
    @Query('paymentStatus') paymentStatus?: string,
    @Query('userId') userId?: string,
    @Query('hasRx') hasRx?: string,
    @Query('hasRefunds') hasRefunds?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ): Promise<{
    data: AdminOrderSummaryDto[];
    meta: {
      pagination: { limit: number; cursor: string | null; hasMore: boolean };
    };
  }> {
    const pageLimit = toLimit(limit);
    const result = await this.commerce.listAdminOrders(
      new ListAdminOrdersQuery(
        {
          ...(status ? { status } : {}),
          ...(fulfilmentStatus ? { fulfilmentStatus } : {}),
          ...(method ? { method } : {}),
          ...(paymentStatus ? { paymentStatus } : {}),
          ...(userId ? { userId } : {}),
          ...(hasRx === 'true'
            ? { hasRx: true }
            : hasRx === 'false'
              ? { hasRx: false }
              : {}),
          ...(hasRefunds === 'true' ? { hasRefunds: true } : {}),
          ...(from ? { from } : {}),
          ...(to ? { to } : {}),
        },
        pageLimit,
        cursor,
      ),
    );
    return {
      data: result.data,
      meta: {
        pagination: {
          limit: pageLimit,
          cursor: result.nextCursor,
          hasMore: result.hasMore,
        },
      },
    };
  }

  @Get(':id')
  @ApiOperation({
    operationId: 'getAdminOrder',
    summary: 'Full order detail: items, payments, refunds, fulfilments, Rx',
  })
  @ApiOkResponse({ description: 'The order detail.' })
  @ApiUnauthorizedResponse({
    description: 'INVALID_CREDENTIALS or TOKEN_EXPIRED.',
  })
  @ApiForbiddenResponse({ description: 'STAFF_ONLY — missing orders:read.' })
  @ApiNotFoundResponse({ description: 'RESOURCE_NOT_FOUND — unknown order.' })
  get(@Param('id') id: string): Promise<AdminOrderDetailDto> {
    return this.commerce.getAdminOrder(new GetAdminOrderQuery(id));
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @Requires({ permissions: ['orders:write'] })
  @Audited('order.cancel', 'Order')
  @ApiOperation({
    operationId: 'cancelAdminOrder',
    summary: 'Cancel an unpaid order or refund a paid one',
  })
  @ApiOkResponse({ description: 'Updated order detail.' })
  @ApiBadRequestResponse({ description: 'VALIDATION_FAILED.' })
  @ApiUnauthorizedResponse({
    description: 'INVALID_CREDENTIALS or TOKEN_EXPIRED.',
  })
  @ApiForbiddenResponse({ description: 'STAFF_ONLY — missing orders:write.' })
  @ApiNotFoundResponse({ description: 'RESOURCE_NOT_FOUND — unknown order.' })
  @ApiConflictResponse({
    description: 'ORDER_NOT_CANCELLABLE — a fulfilled order needs a refund.',
  })
  @ApiUnprocessableEntityResponse({ description: 'PAYMENT_NOT_CAPTURED.' })
  cancel(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: CancelAdminOrderDto,
  ): Promise<AdminOrderDetailDto> {
    return this.commerce.cancelAdminOrder(
      new CancelAdminOrderCommand(id, body, user.id),
    );
  }

  @Post(':id/refunds')
  @HttpCode(HttpStatus.CREATED)
  @Requires({ permissions: ['orders:write'] })
  @Audited('order.refund', 'Order')
  @UseInterceptors(IdempotencyInterceptor)
  @Idempotent('admin-order-refund')
  @ApiOperation({
    operationId: 'refundAdminOrder',
    summary: 'Refund a captured payment (full remaining, or a partial amount)',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'Replay-safe refund request key.',
  })
  @ApiCreatedResponse({ description: 'The refund ledger row.' })
  @ApiBadRequestResponse({ description: 'VALIDATION_FAILED.' })
  @ApiUnauthorizedResponse({
    description: 'INVALID_CREDENTIALS or TOKEN_EXPIRED.',
  })
  @ApiForbiddenResponse({ description: 'STAFF_ONLY — missing orders:write.' })
  @ApiNotFoundResponse({ description: 'RESOURCE_NOT_FOUND — unknown order.' })
  @ApiUnprocessableEntityResponse({
    description: 'PAYMENT_NOT_CAPTURED or REFUND_EXCEEDS_CAPTURED.',
  })
  refund(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: RefundAdminOrderDto,
    @Headers('idempotency-key') idempotencyKey: string,
  ): Promise<OrderRefundDto> {
    return this.commerce.refundAdminOrder(
      new RefundAdminOrderCommand(id, body, user.id, idempotencyKey),
    );
  }
}
