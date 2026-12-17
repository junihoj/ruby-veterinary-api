import { HttpException, HttpStatus, Logger } from '@nestjs/common';
import { createClient } from 'redis';
import type {
  ThrottlerModuleOptions,
  ThrottlerStorage,
} from '@nestjs/throttler';
import type { ThrottlerStorageRecord } from '@nestjs/throttler/dist/throttler-storage-record.interface';
import type { AppConfig } from '../../config/config.types';
import type { MetricsService } from '../observability/metrics.service';

interface RedisClient {
  connect(): Promise<unknown>;
  on(event: 'error', listener: (error: unknown) => void): unknown;
  readonly isReady: boolean;
  eval(
    script: string,
    options: { keys: string[]; arguments: string[] },
  ): Promise<unknown>;
}

const INCREMENT_SCRIPT = `local blockTtl = redis.call('PTTL', KEYS[2])
if blockTtl > 0 then
  local hits = tonumber(redis.call('GET', KEYS[1]) or '0')
  return {hits, blockTtl, 1, blockTtl}
end
local hits = redis.call('INCR', KEYS[1])
if hits == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
local ttl = redis.call('PTTL', KEYS[1])
local blocked = 0
local nextBlockTtl = 0
if hits > tonumber(ARGV[2]) and tonumber(ARGV[3]) > 0 then
  redis.call('SET', KEYS[2], '1', 'PX', ARGV[3])
  blocked = 1
  nextBlockTtl = tonumber(ARGV[3])
end
return {hits, ttl, blocked, nextBlockTtl}`;

/** Shared Redis-backed throttler storage (M15); fail-closed on storage errors. */
export class RedisThrottlerStorage implements ThrottlerStorage {
  private readonly logger = new Logger(RedisThrottlerStorage.name);
  private client: RedisClient | null = null;
  private connecting: Promise<RedisClient> | null = null;

  constructor(
    private readonly redisUrl: string,
    private readonly metrics?: MetricsService,
  ) {}

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): Promise<ThrottlerStorageRecord> {
    try {
      const client = await this.connect();
      const hitKey = `throttle:${throttlerName}:${key}:hits`;
      const blockKey = `throttle:${throttlerName}:${key}:block`;
      const raw = (await client.eval(INCREMENT_SCRIPT, {
        keys: [hitKey, blockKey],
        arguments: [
          String(ttl),
          String(limit),
          String(blockDuration > 0 ? blockDuration : 0),
        ],
      })) as unknown[];
      const totalHits = Number(raw?.[0] ?? 0);
      const timeToExpire = Math.max(
        1,
        Math.ceil(Number(raw?.[1] ?? ttl) / 1000),
      );
      const isBlocked = Number(raw?.[2] ?? 0) === 1;
      const timeToBlockExpire = isBlocked
        ? Math.max(1, Math.ceil(Number(raw?.[3] ?? 0) / 1000))
        : 0;
      return { totalHits, timeToExpire, isBlocked, timeToBlockExpire };
    } catch (error) {
      this.metrics?.increment('throttler_storage_errors_total');
      this.logger.error(
        'Redis throttler storage failed',
        error instanceof Error ? error.stack : String(error),
      );
      throw new HttpException(
        {
          code: 'DEPENDENCY_UNAVAILABLE',
          message: 'Request rate limiting is temporarily unavailable.',
        },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
  }

  private async connect(): Promise<RedisClient> {
    if (this.client?.isReady) return this.client;
    if (!this.connecting) {
      const client = createClient({
        url: this.redisUrl,
      }) as unknown as RedisClient;
      client.on('error', (error: unknown) => {
        this.logger.warn(
          `Redis throttler client error: ${error instanceof Error ? error.message : String(error)}`,
        );
      });
      this.client = client;
      this.connecting = client.connect().then(() => client);
    }
    try {
      return await this.connecting;
    } catch (error) {
      this.connecting = null;
      throw error;
    }
  }
}

export function createThrottlerOptions(
  config: AppConfig,
  metrics?: MetricsService,
): ThrottlerModuleOptions {
  const logger = new Logger('Throttling');
  if (config.throttle.store === 'redis') {
    if (!config.throttle.redisUrl) {
      throw new Error('REDIS_URL is required when THROTTLE_STORE=redis.');
    }
    return {
      throttlers: [{ ttl: 60_000, limit: 120 }],
      storage: new RedisThrottlerStorage(config.throttle.redisUrl, metrics),
    };
  }
  if (config.nodeEnv === 'production') {
    logger.warn(
      'THROTTLE_STORE=memory in production: per-process counters do not coordinate across multiple API instances. Configure THROTTLE_STORE=redis.',
    );
  }
  return [{ ttl: 60_000, limit: 120 }];
}
