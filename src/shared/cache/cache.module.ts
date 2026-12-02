import { Global, Module } from '@nestjs/common';
import { CachePort } from './cache.port';
import { LruCacheAdapter } from './lru-cache.adapter';

/** Shared application cache (M8). Redis adapter is a later milestone. */
@Global()
@Module({
  providers: [
    LruCacheAdapter,
    { provide: CachePort, useExisting: LruCacheAdapter },
  ],
  exports: [CachePort],
})
export class CacheModule {}
