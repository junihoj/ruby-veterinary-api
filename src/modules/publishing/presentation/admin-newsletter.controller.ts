import { Controller, Get, Header, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import {
  ApiBearerAuth,
  ApiBadRequestResponse,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Audited } from '../../../shared/cross-cutting/audited.decorator';
import { Requires } from '../../../shared/cross-cutting/decorators';
import { toLimit } from '../../../shared/cross-cutting/pagination';
import { PublishingFacadePort } from '../application/facades/publishing-facade-port';
import {
  ExportNewsletterSubscribersQuery,
  ListNewsletterSubscribersQuery,
} from '../application/queries/newsletter-admin.queries';

/** Newsletter subscriber administration (M14) — content:write. */
@Controller('admin/newsletter/subscribers')
@ApiTags('Publishing')
@ApiBearerAuth()
@Requires({ permissions: ['content:write'] })
export class AdminNewsletterController {
  constructor(private readonly publishing: PublishingFacadePort) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'listAdminNewsletterSubscribers',
    summary: 'Filtered newsletter subscriber list with status counts',
  })
  @ApiOkResponse({ description: 'Subscriber page and counts.' })
  @ApiBadRequestResponse({
    description: 'VALIDATION_FAILED — invalid filter or cursor.',
  })
  @ApiUnauthorizedResponse({
    description: 'INVALID_CREDENTIALS or TOKEN_EXPIRED.',
  })
  @ApiForbiddenResponse({ description: 'STAFF_ONLY — missing content:write.' })
  @ApiQuery({ name: 'status', required: false })
  @ApiQuery({ name: 'q', required: false, description: 'Email search' })
  @ApiQuery({ name: 'source', required: false })
  @ApiQuery({
    name: 'from',
    required: false,
    description: 'ISO date lower bound',
  })
  @ApiQuery({
    name: 'to',
    required: false,
    description: 'ISO date upper bound',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: '1–100, default 20',
  })
  @ApiQuery({ name: 'cursor', required: false, description: 'nls_… cursor' })
  async list(
    @Query('status') status?: string,
    @Query('q') q?: string,
    @Query('source') source?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ): Promise<{
    data: unknown[];
    meta: {
      counts: unknown;
      pagination: { limit: number; cursor: string | null; hasMore: boolean };
    };
  }> {
    const pageLimit = toLimit(limit);
    const result = await this.publishing.listNewsletterSubscribers(
      new ListNewsletterSubscribersQuery(pageLimit, cursor, {
        ...(status !== undefined ? { status } : {}),
        ...(q !== undefined ? { q } : {}),
        ...(source !== undefined ? { source } : {}),
        ...(from !== undefined ? { from } : {}),
        ...(to !== undefined ? { to } : {}),
      }),
    );
    return {
      data: result.data,
      meta: {
        counts: result.counts,
        pagination: {
          limit: pageLimit,
          cursor: result.nextCursor,
          hasMore: result.hasMore,
        },
      },
    };
  }

  @Get('export')
  @Header('Cache-Control', 'no-store')
  @Audited('newsletter.subscribers.export', 'NewsletterSubscriber')
  @ApiOperation({
    operationId: 'exportAdminNewsletterSubscribers',
    summary: 'Audited CSV export of filtered newsletter subscribers',
  })
  @ApiOkResponse({ description: 'CSV attachment.' })
  @ApiBadRequestResponse({
    description: 'VALIDATION_FAILED — invalid filter.',
  })
  @ApiUnauthorizedResponse({
    description: 'INVALID_CREDENTIALS or TOKEN_EXPIRED.',
  })
  @ApiForbiddenResponse({ description: 'STAFF_ONLY — missing content:write.' })
  @ApiQuery({ name: 'status', required: false })
  @ApiQuery({ name: 'q', required: false })
  @ApiQuery({ name: 'source', required: false })
  @ApiQuery({ name: 'from', required: false })
  @ApiQuery({ name: 'to', required: false })
  async export(
    @Query('status') status: string | undefined,
    @Query('q') q: string | undefined,
    @Query('source') source: string | undefined,
    @Query('from') from: string | undefined,
    @Query('to') to: string | undefined,
    @Res({ passthrough: true })
    res: Response & { locals: Record<string, unknown> },
  ): Promise<string> {
    const result = await this.publishing.exportNewsletterSubscribers(
      new ExportNewsletterSubscribersQuery({
        ...(status !== undefined ? { status } : {}),
        ...(q !== undefined ? { q } : {}),
        ...(source !== undefined ? { source } : {}),
        ...(from !== undefined ? { from } : {}),
        ...(to !== undefined ? { to } : {}),
      }),
    );
    res.locals.audit = {
      filters: {
        ...result.filters,
        ...(result.filters.q !== undefined ? { q: '[redacted]' } : {}),
      },
      rowCount: result.rowCount,
    };
    res.locals.raw = true;
    res.status(200);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="newsletter-subscribers.csv"',
    );
    res.setHeader('Cache-Control', 'no-store');
    return result.csv;
  }
}
