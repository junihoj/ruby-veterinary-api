import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Observable, finalize } from 'rxjs';
import { MetricsService } from './metrics.service';

type MetricRequest = Request & { route?: { path?: string } };

/**
 * HTTP latency + outcome counters. Route labels use the matched route pattern
 * (not the concrete URL) so cardinality stays bounded.
 */
@Injectable()
export class MetricsInterceptor implements NestInterceptor {
  constructor(private readonly metrics: MetricsService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();

    const http = context.switchToHttp();
    const req = http.getRequest<MetricRequest>();
    const res = http.getResponse<Response>();
    const started = process.hrtime.bigint();

    return next.handle().pipe(
      finalize(() => {
        const matched = req.route as { path?: string } | undefined;
        const route = matched?.path ?? req.path ?? 'unknown';
        const labels = {
          method: req.method,
          route,
          status: res.statusCode,
        };
        const seconds = Number(process.hrtime.bigint() - started) / 1e9;
        this.metrics.increment('http_requests_total', labels);
        this.metrics.observe('http_request_duration_seconds', seconds, labels);
      }),
    );
  }
}
