import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../config/config.types';
import { CachePort, CacheSetOptions } from './cache.port';

interface Entry {
  value: unknown;
  expiresAt: number;
}

/**
 * Process-local LRU + TTL cache. Map preserves insertion order, so a read
 * re-inserts the key to refresh recency and a write evicts the oldest entry
 * past CACHE_MAX_ENTRIES. This is the M8 adapter; a Redis implementation can
 * replace it without touching callers.
 */
@Injectable()
export class LruCacheAdapter extends CachePort {
  private readonly entries = new Map<string, Entry>();

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {
    super();
  }

  get<T>(key: string): T | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= Date.now()) {
      this.entries.delete(key);
      return undefined;
    }
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value as T;
  }

  set<T>(key: string, value: T, options: CacheSetOptions = {}): void {
    const ttl = options.ttlSeconds ?? this.config.cache.ttlSeconds;
    this.entries.delete(key);
    this.entries.set(key, {
      value,
      expiresAt: Date.now() + ttl * 1000,
    });
    while (this.entries.size > this.config.cache.maxEntries) {
      const oldest = this.entries.keys().next().value as string | undefined;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
  }

  delete(key: string): void {
    this.entries.delete(key);
  }

  deleteByPrefix(prefix: string): number {
    let removed = 0;
    for (const key of this.entries.keys()) {
      if (key.startsWith(prefix)) {
        this.entries.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  clear(): void {
    this.entries.clear();
  }
}
