import {
  Controller,
  Get,
  HttpException,
  HttpStatus,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Requires } from '../../../shared/cross-cutting/decorators';
import { toLimit } from '../../../shared/cross-cutting/pagination';
import { PrefixedId } from '../../../shared/kernel/domain/prefixed-id';
import { AuditLogPageDto } from '../application/dto/audit-log.dto';
import { OperationsFacadePort } from '../application/facades/operations-facade-port';
import { ListAuditLogQuery } from '../application/queries/list-audit-log.query';

/** Append-only platform audit trail (M8) — audit:read. */
@Controller('admin/audit-log')
@ApiTags('Operations')
@ApiBearerAuth()
@Requires({ permissions: ['audit:read'] })
export class AdminAuditLogController {
  constructor(private readonly operations: OperationsFacadePort) {}

  @Get()
  @ApiOperation({
    operationId: 'listAuditLog',
    summary: 'Staff audit trail across every staff write',
  })
  @ApiOkResponse({ description: 'Audit page, newest first.' })
  @ApiBadRequestResponse({ description: 'VALIDATION_FAILED — bad filter.' })
  @ApiUnauthorizedResponse({
    description: 'INVALID_CREDENTIALS or TOKEN_EXPIRED.',
  })
  @ApiForbiddenResponse({ description: 'STAFF_ONLY — missing audit:read.' })
  @ApiQuery({ name: 'actorUserId', required: false, description: 'usr_…' })
  @ApiQuery({
    name: 'action',
    required: false,
    description: 'e.g. article.publish',
  })
  @ApiQuery({
    name: 'entityType',
    required: false,
    description: 'e.g. article',
  })
  @ApiQuery({
    name: 'entityId',
    required: false,
    description: 'Prefixed or UUID',
  })
  @ApiQuery({
    name: 'from',
    required: false,
    description: 'ISO timestamp (inclusive)',
  })
  @ApiQuery({
    name: 'to',
    required: false,
    description: 'ISO timestamp (inclusive)',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: '1–100, default 20',
  })
  @ApiQuery({
    name: 'cursor',
    required: false,
    description: 'aud_… page cursor',
  })
  async list(
    @Query('actorUserId') actorUserId?: string,
    @Query('action') action?: string,
    @Query('entityType') entityType?: string,
    @Query('entityId') entityId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ): Promise<{
    data: AuditLogPageDto['data'];
    meta: {
      pagination: { limit: number; cursor: string | null; hasMore: boolean };
    };
  }> {
    const pageLimit = toLimit(limit);
    const result = await this.operations.listAuditLog(
      new ListAuditLogQuery(
        pageLimit,
        cursor,
        actorUserId ? this.parseId(actorUserId, 'actorUserId') : undefined,
        action,
        entityType,
        entityId ? this.parseId(entityId, 'entityId') : undefined,
        this.parseDate(from, 'from'),
        this.parseDate(to, 'to'),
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

  private parseId(raw: string, field: string): string {
    const uuid = PrefixedId.tryAnyToUuid(raw);
    if (!uuid) throw this.invalid(field);
    return uuid;
  }

  private parseDate(raw: string | undefined, field: string): Date | undefined {
    if (!raw) return undefined;
    const date = new Date(raw);
    if (Number.isNaN(date.getTime())) throw this.invalid(field);
    return date;
  }

  private invalid(field: string): HttpException {
    return new HttpException(
      { code: 'VALIDATION_FAILED', message: `Invalid ${field}.` },
      HttpStatus.BAD_REQUEST,
    );
  }
}
