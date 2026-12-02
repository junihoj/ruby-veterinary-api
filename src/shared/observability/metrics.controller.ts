import { Controller, Get, Headers, Inject, Req, Res } from '@nestjs/common';
import { ApiExcludeEndpoint } from '@nestjs/swagger';
import { timingSafeEqual } from 'node:crypto';
import type { Request, Response } from 'express';
import { APP_CONFIG, type AppConfig } from '../../config/config.types';
import { Public } from '../cross-cutting/decorators';
import { MetricsService } from './metrics.service';

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

/**
 * Prometheus scrape endpoint. METRICS_ENABLED=false hides it; a configured
 * METRICS_TOKEN is required when set. Without a token it is network-restricted
 * to loopback so a public deployment cannot scrape itself by accident.
 */
@Public()
@Controller('metrics')
export class MetricsController {
  constructor(
    private readonly metrics: MetricsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Get()
  @ApiExcludeEndpoint()
  render(
    @Req() req: Request,
    @Res() res: Response,
    @Headers('authorization') authorization?: string,
    @Headers('x-metrics-token') headerToken?: string,
  ): void {
    if (!this.config.metrics.enabled) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Metrics disabled.' });
      return;
    }

    const expected = this.config.metrics.token;
    if (expected) {
      const provided =
        headerToken ??
        (authorization?.startsWith('Bearer ')
          ? authorization.slice(7)
          : undefined);
      if (!provided || !safeEqual(provided, expected)) {
        res.status(403).json({ code: 'FORBIDDEN', message: 'Invalid token.' });
        return;
      }
    } else if (!LOOPBACK.has(req.ip ?? '')) {
      res.status(403).json({
        code: 'FORBIDDEN',
        message: 'Metrics require a token from non-loopback clients.',
      });
      return;
    }

    res.setHeader('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
    res.send(this.metrics.render());
  }
}

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}
