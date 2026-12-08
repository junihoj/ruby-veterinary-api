import {
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Audited } from '../../../shared/cross-cutting/audited.decorator';
import { Requires } from '../../../shared/cross-cutting/decorators';
import { parseCursor, toLimit } from '../../../shared/cross-cutting/pagination';
import { PrefixedId } from '../../../shared/kernel/domain/prefixed-id';
import { NotificationDeliveryDto } from '../application/dto/notification.dto';
import { NotificationsFacadePort } from '../application/facades/notifications-facade-port';
import { isTemplateId } from '../templates/registry';

const DELIVERY_STATUSES = new Set([
  'queued',
  'sending',
  'failed',
  'sent',
  'dead',
  'suppressed',
]);

/** Admin visibility into the durable email delivery queue (ops:read). */
@Controller('admin/notifications/deliveries')
@ApiTags('Notifications')
@ApiBearerAuth()
@Requires({ permissions: ['ops:read'] })
export class AdminNotificationDeliveriesController {
  constructor(private readonly notifications: NotificationsFacadePort) {}

  @Get()
  @ApiOperation({
    operationId: 'listNotificationDeliveries',
    summary: 'List email delivery attempts with filters and cursor pagination',
  })
  @ApiOkResponse({ description: 'Delivery page, newest first.' })
  @ApiQuery({ name: 'status', required: false, description: 'Delivery status' })
  @ApiQuery({ name: 'template', required: false, description: 'Template id' })
  @ApiQuery({
    name: 'correlationType',
    required: false,
    description: 'Correlation type',
  })
  @ApiQuery({
    name: 'correlationId',
    required: false,
    description: 'Correlation id',
  })
  @ApiQuery({ name: 'createdFrom', required: false, description: 'ISO date' })
  @ApiQuery({ name: 'createdTo', required: false, description: 'ISO date' })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: '1–100, default 20',
  })
  @ApiQuery({ name: 'cursor', required: false, description: 'dlv_… cursor' })
  @ApiUnauthorizedResponse({
    description: 'INVALID_CREDENTIALS or TOKEN_EXPIRED.',
  })
  @ApiForbiddenResponse({ description: 'STAFF_ONLY — missing ops:read.' })
  async list(
    @Query('status') status?: string,
    @Query('template') template?: string,
    @Query('correlationType') correlationType?: string,
    @Query('correlationId') correlationId?: string,
    @Query('createdFrom') createdFrom?: string,
    @Query('createdTo') createdTo?: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ): Promise<{
    data: NotificationDeliveryDto[];
    meta: {
      pagination: { limit: number; cursor: string | null; hasMore: boolean };
    };
  }> {
    if (template && !isTemplateId(template)) {
      throw new HttpException(
        { code: 'VALIDATION_FAILED', message: 'Unknown template id.' },
        HttpStatus.BAD_REQUEST,
      );
    }
    if (status && !DELIVERY_STATUSES.has(status)) {
      throw new HttpException(
        { code: 'VALIDATION_FAILED', message: 'Unknown delivery status.' },
        HttpStatus.BAD_REQUEST,
      );
    }
    const pageLimit = toLimit(limit);
    const page = await this.notifications.listDeliveries({
      status: status || undefined,
      templateId: template,
      correlationType: correlationType || undefined,
      correlationId: correlationId || undefined,
      createdFrom: this.parseDate('createdFrom', createdFrom),
      createdTo: this.parseDate('createdTo', createdTo),
      cursor: parseCursor(cursor),
      limit: pageLimit,
    });
    return {
      data: page.data,
      meta: {
        pagination: {
          limit: pageLimit,
          cursor: page.nextCursor,
          hasMore: page.nextCursor !== null,
        },
      },
    };
  }

  @Post(':id/retry')
  @HttpCode(HttpStatus.OK)
  @Audited('notification.delivery.retry', 'notification_delivery')
  @ApiOperation({
    operationId: 'retryNotificationDelivery',
    summary: 'Reset and re-enqueue a failed, dead, or suppressed delivery',
  })
  @ApiOkResponse({ description: 'Delivery re-queued or already terminal.' })
  @ApiBadRequestResponse({ description: 'VALIDATION_FAILED — invalid id.' })
  @ApiUnauthorizedResponse({
    description: 'INVALID_CREDENTIALS or TOKEN_EXPIRED.',
  })
  @ApiForbiddenResponse({ description: 'STAFF_ONLY — missing ops:read.' })
  @ApiNotFoundResponse({
    description: 'RESOURCE_NOT_FOUND — unknown delivery.',
  })
  async retry(@Param('id') id: string): Promise<NotificationDeliveryDto> {
    const uuid = PrefixedId.tryAnyToUuid(id);
    if (!uuid) {
      throw new HttpException(
        { code: 'VALIDATION_FAILED', message: 'Invalid delivery id.' },
        HttpStatus.BAD_REQUEST,
      );
    }
    const delivery = await this.notifications.retryDelivery(uuid);
    if (!delivery) {
      throw new HttpException(
        { code: 'RESOURCE_NOT_FOUND', message: 'Delivery not found.' },
        HttpStatus.NOT_FOUND,
      );
    }
    return delivery;
  }

  private parseDate(name: string, raw?: string): Date | undefined {
    if (!raw) return undefined;
    const value = new Date(raw);
    if (Number.isNaN(value.getTime())) {
      throw new HttpException(
        { code: 'VALIDATION_FAILED', message: `${name} must be an ISO date.` },
        HttpStatus.BAD_REQUEST,
      );
    }
    return value;
  }
}
