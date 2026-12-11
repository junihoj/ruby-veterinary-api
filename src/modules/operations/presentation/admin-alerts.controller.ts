import {
  BadRequestException,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Audited } from '../../../shared/cross-cutting/audited.decorator';
import {
  CurrentUser,
  Requires,
  type AuthUser,
} from '../../../shared/cross-cutting/decorators';
import { parseCursor, toLimit } from '../../../shared/cross-cutting/pagination';
import { PrefixedId } from '../../../shared/kernel/domain/prefixed-id';
import { AlertService } from '../application/alert.service';
import { type AlertDto, type AlertPageDto } from '../application/alert.types';

const STATUSES = new Set(['open', 'acknowledged', 'resolved']);
const SEVERITIES = new Set(['info', 'warning', 'critical']);

/**
 * Operations alert dashboard (M10). Reads need `ops:read`; acknowledge/resolve
 * need `ops:alerts` and are audited by the global interceptor.
 */
@Controller('admin/alerts')
@ApiTags('Operations')
@ApiBearerAuth()
export class AdminAlertsController {
  constructor(private readonly alerts: AlertService) {}

  @Get()
  @Requires({ permissions: ['ops:read'] })
  @ApiOperation({
    operationId: 'listAdminAlerts',
    summary: 'Operational alerts with status, type, severity, and date filters',
  })
  @ApiOkResponse({ description: 'Alert page, newest first.' })
  @ApiBadRequestResponse({ description: 'VALIDATION_FAILED - bad filter.' })
  @ApiUnauthorizedResponse({
    description: 'INVALID_CREDENTIALS or TOKEN_EXPIRED.',
  })
  @ApiForbiddenResponse({ description: 'STAFF_ONLY - missing ops:read.' })
  @ApiQuery({
    name: 'status',
    required: false,
    description: 'open|acknowledged|resolved',
  })
  @ApiQuery({ name: 'type', required: false, description: 'Alert type' })
  @ApiQuery({
    name: 'severity',
    required: false,
    description: 'info|warning|critical',
  })
  @ApiQuery({ name: 'from', required: false, description: 'ISO timestamp' })
  @ApiQuery({ name: 'to', required: false, description: 'ISO timestamp' })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: '1-100, default 20',
  })
  @ApiQuery({ name: 'cursor', required: false, description: 'alr_... cursor' })
  async list(
    @Query('status') status?: string,
    @Query('type') type?: string,
    @Query('severity') severity?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ): Promise<{
    data: AlertPageDto['data'];
    meta: {
      pagination: { limit: number; cursor: string | null; hasMore: boolean };
    };
  }> {
    if (status && !STATUSES.has(status)) throw invalid('status');
    if (severity && !SEVERITIES.has(severity)) throw invalid('severity');
    const pageLimit = toLimit(limit);
    const page = await this.alerts.list({
      limit: pageLimit,
      cursor: parseCursor(cursor),
      ...(status ? { status } : {}),
      ...(type ? { type } : {}),
      ...(severity ? { severity } : {}),
      ...(from ? { from: this.parseDate('from', from) } : {}),
      ...(to ? { to: this.parseDate('to', to) } : {}),
    });
    return {
      data: page.data,
      meta: {
        pagination: {
          limit: pageLimit,
          cursor: page.nextCursor,
          hasMore: page.hasMore,
        },
      },
    };
  }

  @Get(':id')
  @Requires({ permissions: ['ops:read'] })
  @ApiOperation({
    operationId: 'getAdminAlert',
    summary: 'Alert detail including safe payload references',
  })
  @ApiOkResponse({ description: 'Alert detail.' })
  @ApiBadRequestResponse({ description: 'VALIDATION_FAILED - invalid id.' })
  @ApiUnauthorizedResponse({
    description: 'INVALID_CREDENTIALS or TOKEN_EXPIRED.',
  })
  @ApiForbiddenResponse({ description: 'STAFF_ONLY - missing ops:read.' })
  @ApiNotFoundResponse({ description: 'ALERT_NOT_FOUND.' })
  get(@Param('id') id: string): Promise<AlertDto> {
    return this.alerts.get(this.parseId(id));
  }

  @Post(':id/acknowledge')
  @HttpCode(HttpStatus.OK)
  @Requires({ permissions: ['ops:alerts'] })
  @Audited('ops.alert.acknowledge', 'alert')
  @ApiOperation({
    operationId: 'acknowledgeAdminAlert',
    summary: 'Acknowledge an open alert',
  })
  @ApiOkResponse({ description: 'Acknowledged; repeat is a no-op.' })
  @ApiBadRequestResponse({ description: 'VALIDATION_FAILED - invalid id.' })
  @ApiUnauthorizedResponse({
    description: 'INVALID_CREDENTIALS or TOKEN_EXPIRED.',
  })
  @ApiForbiddenResponse({ description: 'STAFF_ONLY - missing ops:alerts.' })
  @ApiNotFoundResponse({ description: 'ALERT_NOT_FOUND.' })
  @ApiConflictResponse({ description: 'ALERT_ALREADY_RESOLVED.' })
  async acknowledge(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
  ): Promise<AlertDto> {
    return this.alerts.acknowledge(this.parseId(id), user.id);
  }

  @Post(':id/resolve')
  @HttpCode(HttpStatus.OK)
  @Requires({ permissions: ['ops:alerts'] })
  @Audited('ops.alert.resolve', 'alert')
  @ApiOperation({
    operationId: 'resolveAdminAlert',
    summary: 'Resolve an open or acknowledged alert (idempotent)',
  })
  @ApiOkResponse({ description: 'Resolved; repeat is a no-op.' })
  @ApiBadRequestResponse({ description: 'VALIDATION_FAILED - invalid id.' })
  @ApiUnauthorizedResponse({
    description: 'INVALID_CREDENTIALS or TOKEN_EXPIRED.',
  })
  @ApiForbiddenResponse({ description: 'STAFF_ONLY - missing ops:alerts.' })
  @ApiNotFoundResponse({ description: 'ALERT_NOT_FOUND.' })
  resolve(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
  ): Promise<AlertDto> {
    return this.alerts.resolve(this.parseId(id), user.id);
  }

  private parseId(raw: string): string {
    const uuid = PrefixedId.tryAnyToUuid(raw);
    if (!uuid) throw invalid('id');
    return uuid;
  }

  private parseDate(field: string, raw: string): Date {
    const date = new Date(raw);
    if (Number.isNaN(date.getTime())) throw invalid(field);
    return date;
  }
}

function invalid(field: string): BadRequestException {
  return new BadRequestException({
    code: 'VALIDATION_FAILED',
    message: `Invalid ${field}.`,
  });
}
