import { Inject, Injectable } from '@nestjs/common';
import type { Response } from 'express';
import { APP_CONFIG, type AppConfig } from '../../config/config.types';
import { MetricsService } from '../observability/metrics.service';
import { CachePort } from './cache.port';
import { isDependencyError } from './dependency-error';

interface CachedRead<T> {
  value: T;
  freshUntil: number;
  staleUntil: number;
}

export interface PublicReadOptions<T> {
  key: string;
  route: string;
  response: Response;
  loader: () => Promise<T>;
  /** Returning false avoids caching redirects or other non-200 outcomes. */
  shouldCache?: (value: T) => boolean;
  freshTtlSeconds?: number;
}

/**
 * Stale-if-error layer for allowlisted anonymous public reads (M15). Uses the
 * shared CachePort; a fresh copy avoids the DB, an expired copy is used only
 * when the loader fails with a classified dependency/connectivity error.
 */
@Injectable()
export class PublicReadService {
  constructor(
    private readonly cache: CachePort,
    private readonly metrics: MetricsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  key(scope: string, params: Record<string, unknown> = {}): string {
    const parts = Object.entries(params)
      .filter(
        ([, value]) => value !== undefined && value !== null && value !== '',
      )
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, value]) => `${name}=${String(value)}`);
    return `public:${scope}:${parts.join('&') || 'root'}`;
  }

  invalidate(prefix: string): void {
    this.cache.deleteByPrefix(prefix);
  }

  async serve<T>(options: PublicReadOptions<T>): Promise<T> {
    const now = Date.now();
    const cached = this.cache.get<CachedRead<T>>(options.key);
    if (cached && cached.freshUntil > now) {
      this.metrics.increment('public_cache_requests_total', {
        route: options.route,
        outcome: 'fresh',
      });
      return cached.value;
    }

    try {
      const value = await options.loader();
      if (!options.shouldCache || options.shouldCache(value)) {
        const freshTtl =
          options.freshTtlSeconds ?? this.config.cache.ttlSeconds ?? 60;
        const staleSeconds = this.config.cache.staleIfErrorSeconds;
        const storedAt = Date.now();
        this.cache.set(
          options.key,
          {
            value,
            freshUntil: storedAt + freshTtl * 1000,
            staleUntil: storedAt + (freshTtl + staleSeconds) * 1000,
          } satisfies CachedRead<T>,
          { ttlSeconds: freshTtl + staleSeconds },
        );
      }
      this.metrics.increment('public_cache_requests_total', {
        route: options.route,
        outcome: 'miss',
      });
      return value;
    } catch (error) {
      if (!isDependencyError(error)) throw error;
      this.metrics.increment('public_cache_loader_errors_total', {
        route: options.route,
      });
      if (cached && cached.staleUntil > now) {
        const staleSeconds = this.config.cache.staleIfErrorSeconds;
        options.response.setHeader('X-Cache', 'stale');
        options.response.setHeader(
          'Cache-Control',
          `public, max-age=0, stale-if-error=${staleSeconds}`,
        );
        this.metrics.increment('public_stale_serves_total', {
          route: options.route,
        });
        this.metrics.increment('public_cache_requests_total', {
          route: options.route,
          outcome: 'stale',
        });
        return cached.value;
      }
      throw error;
    }
  }
}
