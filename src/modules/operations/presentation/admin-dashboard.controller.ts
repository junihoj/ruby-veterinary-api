import { Controller, Get } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Requires } from '../../../shared/cross-cutting/decorators';
import { DashboardService } from '../application/dashboard.service';
import type { DashboardDto } from '../application/dashboard.types';

/**
 * Live operations dashboard (M10). Aggregates facade reads across contexts and
 * serves a short-TTL cached response; `meta.cached` proves the cache path.
 */
@Controller('admin/dashboard')
@ApiTags('Operations')
@ApiBearerAuth()
@Requires({ permissions: ['ops:read'] })
export class AdminDashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get()
  @ApiOperation({
    operationId: 'getAdminDashboard',
    summary: 'Cross-context operational counts (cached for a short TTL)',
  })
  @ApiOkResponse({
    description: 'Dashboard sections and aggregation metadata.',
  })
  @ApiUnauthorizedResponse({
    description: 'INVALID_CREDENTIALS or TOKEN_EXPIRED.',
  })
  @ApiForbiddenResponse({ description: 'STAFF_ONLY - missing ops:read.' })
  async get(): Promise<{ data: DashboardDto; meta: { cached: boolean } }> {
    const result = await this.dashboard.get();
    return { data: result.dashboard, meta: { cached: result.cached } };
  }
}
