import { Global, Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { CachePort } from './cache.port';
import { LruCacheAdapter } from './lru-cache.adapter';
import { PublicCacheInvalidationInterceptor } from './public-cache-invalidation';
import { PublicReadService } from './stale-read.service';

/** Shared application cache (M8). Redis adapter is a later milestone. */
@Global()
@Module({
  providers: [
    LruCacheAdapter,
    { provide: CachePort, useExisting: LruCacheAdapter },
    PublicReadService,
    PublicCacheInvalidationInterceptor,
    {
      provide: APP_INTERCEPTOR,
      useExisting: PublicCacheInvalidationInterceptor,
    },
  ],
  exports: [CachePort, PublicReadService],
})
export class CacheModule {}
