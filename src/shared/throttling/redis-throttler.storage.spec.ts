import { HttpException } from '@nestjs/common';
import type { AppConfig } from '../../config/config.types';
import type { MetricsService } from '../observability/metrics.service';
import {
  createThrottlerOptions,
  RedisThrottlerStorage,
} from './redis-throttler.storage';

function config(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    nodeEnv: 'test',
    throttle: { store: 'memory' },
    ...overrides,
  } as AppConfig;
}

describe('M15 throttler storage', () => {
  it('uses the in-memory default outside Redis config', () => {
    expect(Array.isArray(createThrottlerOptions(config()))).toBe(true);
  });

  it('requires REDIS_URL for redis storage', () => {
    expect(() =>
      createThrottlerOptions(config({ throttle: { store: 'redis' } })),
    ).toThrow(/REDIS_URL is required/);
  });

  it('returns shared Redis storage when configured', () => {
    const options = createThrottlerOptions(
      config({
        throttle: { store: 'redis', redisUrl: 'redis://localhost:6379' },
      }),
    );
    expect(Array.isArray(options)).toBe(false);
    if (!Array.isArray(options))
      expect(options.storage).toBeInstanceOf(RedisThrottlerStorage);
  });

  it('fails closed with 503 and increments the storage error metric', async () => {
    const increment = jest.fn();
    const metrics = { increment } as unknown as MetricsService;
    const storage = new RedisThrottlerStorage(
      'redis://localhost:6379',
      metrics,
    );
    (storage as unknown as { connect: () => Promise<never> }).connect = jest
      .fn()
      .mockRejectedValue(new Error('redis down'));
    try {
      await storage.increment('k', 60_000, 10, 0, 'default');
      throw new Error('expected rejection');
    } catch (error) {
      expect(error).toBeInstanceOf(HttpException);
      expect((error as HttpException).getStatus()).toBe(503);
    }
    expect(increment).toHaveBeenCalledWith('throttler_storage_errors_total');
  });
});
