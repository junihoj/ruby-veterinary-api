import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  SetMetadata,
} from '@nestjs/common';
import type { Request } from 'express';
import { Observable, tap } from 'rxjs';
import { CachePort } from './cache.port';

export const PUBLIC_CACHE_INVALIDATION = 'public_cache_invalidation';

/** Marks a controller/handler write that changes public read data. */
export const InvalidatePublicCache = (...prefixes: string[]) =>
  SetMetadata(PUBLIC_CACHE_INVALIDATION, prefixes);

@Injectable()
export class PublicCacheInvalidationInterceptor implements NestInterceptor {
  constructor(private readonly cache: CachePort) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const req = context.switchToHttp().getRequest<Request>();
    if (
      req.method === 'GET' ||
      req.method === 'HEAD' ||
      req.method === 'OPTIONS'
    ) {
      return next.handle();
    }
    const handlerPrefixes = Reflect.getMetadata(
      PUBLIC_CACHE_INVALIDATION,
      context.getHandler(),
    ) as string[] | undefined;
    const classPrefixes = Reflect.getMetadata(
      PUBLIC_CACHE_INVALIDATION,
      context.getClass(),
    ) as string[] | undefined;
    const prefixes = handlerPrefixes ?? classPrefixes ?? [];
    if (prefixes.length === 0) return next.handle();
    return next.handle().pipe(
      tap(() => {
        for (const prefix of prefixes) this.cache.deleteByPrefix(prefix);
      }),
    );
  }
}
