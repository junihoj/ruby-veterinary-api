import { Global, Module } from '@nestjs/common';
import { TokenVersionStore } from '../../shared/auth/token-version.store';
import { PrismaTokenVersionStore } from './infrastructure/services/token-version.store';

/**
 * Identity-owned access-token state, exported globally so the shared AuthGuard
 * can ask one store whether a token's `ver` is still current (M13). Kept
 * separate from IdentityModule to avoid importing the whole feature module
 * into the shared auth wiring.
 */
@Global()
@Module({
  providers: [
    PrismaTokenVersionStore,
    { provide: TokenVersionStore, useExisting: PrismaTokenVersionStore },
  ],
  exports: [TokenVersionStore],
})
export class IdentityAccessModule {}
