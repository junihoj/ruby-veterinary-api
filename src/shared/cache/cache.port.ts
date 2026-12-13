export interface CacheSetOptions {
  /** Override the adapter default TTL for this entry. */
  ttlSeconds?: number;
}

/** Small application cache (M8). Redis is intentionally left for later. */
export abstract class CachePort {
  abstract get<T>(key: string): T | undefined;
  abstract set<T>(key: string, value: T, options?: CacheSetOptions): void;
  abstract delete(key: string): void;
  /** Remove every entry whose key starts with `prefix`; returns the count. */
  abstract deleteByPrefix(prefix: string): number;
  abstract clear(): void;
}
