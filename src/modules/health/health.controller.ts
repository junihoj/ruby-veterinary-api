import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  HealthCheck,
  HealthCheckService,
  HealthIndicatorService,
  PrismaHealthIndicator,
} from '@nestjs/terminus';
import { PrismaService } from '../../prisma/prisma.service';
import { Public } from '../../shared/cross-cutting/decorators';
import { ObjectStoragePort } from '../../shared/storage/object-storage.port';
import { AiKbDatabase } from '../ai-assistant/infrastructure/db/ai-kb.database';

/**
 * Liveness + readiness (§12 M1 exit criterion: "health endpoint on /api/v1").
 * Readiness checks the database through Prisma, object storage, and the AI
 * knowledge-base connection. Optional dependencies report up+configured:false
 * instead of making the API unready when they are intentionally absent.
 */
@ApiTags('health')
@Public()
@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly prismaHealth: PrismaHealthIndicator,
    private readonly indicator: HealthIndicatorService,
    private readonly prisma: PrismaService,
    private readonly storage: ObjectStoragePort,
    private readonly aiKb: AiKbDatabase,
  ) {}

  @Get('live')
  @ApiOperation({
    operationId: 'healthLive',
    summary: 'Process liveness probe',
  })
  @ApiOkResponse({ description: 'Process is running' })
  live(): { status: 'ok' } {
    return { status: 'ok' };
  }

  @Get('ready')
  @HealthCheck()
  @ApiOperation({
    operationId: 'healthReady',
    summary: 'Readiness probe (database, storage, AI knowledge base)',
  })
  @ApiOkResponse({ description: 'Dependencies are reachable' })
  ready() {
    return this.health.check([
      () => this.prismaHealth.pingCheck('database', this.prisma),
      () => this.checkStorage(),
      () => this.checkAiKb(),
    ]);
  }

  private async checkStorage() {
    const check = this.indicator.check('storage');
    const result = await this.storage.health();
    return result.status === 'up'
      ? check.up({
          configured: result.configured,
          ...(result.message ? { message: result.message } : {}),
        })
      : check.down({
          configured: result.configured,
          ...(result.message ? { message: result.message } : {}),
        });
  }

  private async checkAiKb() {
    const check = this.indicator.check('aiKb');
    const result = await this.aiKb.health();
    return result.status === 'up'
      ? check.up({
          configured: result.configured,
          ...(result.message ? { message: result.message } : {}),
        })
      : check.down({
          configured: result.configured,
          ...(result.message ? { message: result.message } : {}),
        });
  }
}
