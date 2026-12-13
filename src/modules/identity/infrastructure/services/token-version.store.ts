import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../prisma/prisma.service';
import { TokenVersionStore } from '../../../../shared/auth/token-version.store';

interface CacheEntry {
  version: number;
  expiresAt: number;
}

const CACHE_TTL_MS = 45_000;

/**
 * Default token-version store (M13): in-process Map with a 45s safety TTL.
 * Version bumps call `invalidate` immediately. On a miss/expiry the store reads
 * only `token_version`/`status` from the primary key; any error fails closed.
 */
@Injectable()
export class PrismaTokenVersionStore extends TokenVersionStore {
  private readonly cache = new Map<string, CacheEntry>();

  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async isCurrent(userId: string, version: number): Promise<boolean> {
    const now = Date.now();
    const cached = this.cache.get(userId);
    if (cached && cached.expiresAt > now) {
      return cached.version === version;
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { tokenVersion: true, status: true },
    });
    if (!user || user.status !== 'active') {
      this.cache.delete(userId);
      return false;
    }
    this.cache.set(userId, {
      version: user.tokenVersion,
      expiresAt: now + CACHE_TTL_MS,
    });
    return user.tokenVersion === version;
  }

  invalidate(userId: string, version?: number): void {
    if (version === undefined) {
      this.cache.delete(userId);
      return;
    }
    this.cache.set(userId, {
      version,
      expiresAt: Date.now() + CACHE_TTL_MS,
    });
  }
}
