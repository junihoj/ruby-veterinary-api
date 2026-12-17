import { HttpException, HttpStatus } from '@nestjs/common';
import type { Response } from 'express';
import type { AppConfig } from '../../config/config.types';
import type { MetricsService } from '../observability/metrics.service';
import { CachePort, CacheSetOptions } from './cache.port';
import { PublicReadService } from './stale-read.service';

class MemoryCache extends CachePort {
  readonly data = new Map<string, { value: unknown; expiresAt: number }>();
  get<T>(key: string): T | undefined {
    const entry = this.data.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= Date.now()) return undefined;
    return entry.value as T;
  }
  set<T>(key: string, value: T, options: CacheSetOptions = {}): void {
    this.data.set(key, {
      value,
      expiresAt: Date.now() + (options.ttlSeconds ?? 60) * 1000,
    });
  }
  delete(key: string): void {
    this.data.delete(key);
  }
  deleteByPrefix(prefix: string): number {
    let n = 0;
    for (const key of [...this.data.keys()]) {
      if (key.startsWith(prefix)) {
        this.data.delete(key);
        n += 1;
      }
    }
    return n;
  }
  clear(): void {
    this.data.clear();
  }
}

function response(): Response & { headers: Map<string, string> } {
  const headers = new Map<string, string>();
  return {
    headers,
    setHeader(name: string, value: string): void {
      headers.set(name.toLowerCase(), value);
    },
  } as unknown as Response & { headers: Map<string, string> };
}

const config = {
  cache: { ttlSeconds: 60, maxEntries: 100, staleIfErrorSeconds: 3600 },
} as AppConfig;

describe('PublicReadService stale-if-error', () => {
  let now = 1_000_000;
  beforeEach(() => {
    now = 1_000_000;
    jest.spyOn(Date, 'now').mockImplementation(() => now);
  });
  afterEach(() => jest.restoreAllMocks());

  function build() {
    const cache = new MemoryCache();
    const increment = jest.fn();
    const metrics = { increment } as unknown as MetricsService;
    return {
      cache,
      metrics,
      increment,
      service: new PublicReadService(cache, metrics, config),
    };
  }

  it('serves a fresh cache hit without calling the loader', async () => {
    const { service } = build();
    const loader = jest.fn().mockResolvedValue([{ id: 1 }]);
    const res = response();
    await service.serve({
      key: service.key('catalog:products'),
      route: 'GET /products',
      response: res,
      loader,
    });
    now += 30_000;
    const hit = await service.serve({
      key: service.key('catalog:products'),
      route: 'GET /products',
      response: res,
      loader,
    });
    expect(hit).toEqual([{ id: 1 }]);
    expect(loader).toHaveBeenCalledTimes(1);
    expect(res.headers.has('x-cache')).toBe(false);
  });

  it('serves stale with headers when a dependency error occurs after freshness', async () => {
    const { service, increment } = build();
    const res = response();
    const key = service.key('clinic:hours');
    await service.serve({
      key,
      route: 'GET /clinic/hours',
      response: res,
      loader: () => Promise.resolve({ open: true }),
    });
    now += 61_000;
    const stale = await service.serve({
      key,
      route: 'GET /clinic/hours',
      response: res,
      loader: () =>
        Promise.reject(Object.assign(new Error('down'), { code: 'P1001' })),
    });
    expect(stale).toEqual({ open: true });
    expect(res.headers.get('x-cache')).toBe('stale');
    expect(res.headers.get('cache-control')).toBe(
      'public, max-age=0, stale-if-error=3600',
    );
    expect(increment).toHaveBeenCalledWith('public_stale_serves_total', {
      route: 'GET /clinic/hours',
    });
  });

  it('does not mask domain errors with stale data', async () => {
    const { service } = build();
    const res = response();
    const key = service.key('publishing:article', { slug: 'old' });
    await service.serve({
      key,
      route: 'GET /articles/:slug',
      response: res,
      loader: () => Promise.resolve({ title: 'A' }),
    });
    now += 61_000;
    await expect(
      service.serve({
        key,
        route: 'GET /articles/:slug',
        response: res,
        loader: () =>
          Promise.reject(
            new HttpException(
              { code: 'RESOURCE_NOT_FOUND' },
              HttpStatus.NOT_FOUND,
            ),
          ),
      }),
    ).rejects.toBeInstanceOf(HttpException);
    expect(res.headers.has('x-cache')).toBe(false);
  });

  it('throws after the stale window expires and builds deterministic keys', async () => {
    const { service } = build();
    expect(service.key('catalog:products', { b: 2, a: 1 })).toBe(
      'public:catalog:products:a=1&b=2',
    );
    const res = response();
    const key = service.key('clinic:contact');
    await service.serve({
      key,
      route: 'GET /clinic/contact',
      response: res,
      loader: () => Promise.resolve({ phone: '1' }),
    });
    now += 3_700_000;
    await expect(
      service.serve({
        key,
        route: 'GET /clinic/contact',
        response: res,
        loader: () =>
          Promise.reject(
            Object.assign(new Error('down'), { code: 'ECONNREFUSED' }),
          ),
      }),
    ).rejects.toThrow('down');
  });
});
