import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../../config/config.types';
import { JobsPort } from '../../../../shared/jobs/jobs.port';
import {
  EmailVerificationTokenRepository,
  PasswordResetTokenRepository,
} from '../../infrastructure/repositories/account-token.repository';

export const IDENTITY_AUTH_TOKEN_RETENTION_JOB =
  'identity.auth_tokens.retention';

/** Daily purge of expired/used password reset and email verification tokens. */
@Injectable()
export class IdentityAuthTokenRetentionJob implements OnApplicationBootstrap {
  constructor(
    private readonly jobs: JobsPort,
    private readonly resetTokens: PasswordResetTokenRepository,
    private readonly verificationTokens: EmailVerificationTokenRepository,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.config.jobs.enabled) return;
    await this.jobs.work(IDENTITY_AUTH_TOKEN_RETENTION_JOB, async () => {
      await this.purge();
    });
    await this.jobs.schedule(IDENTITY_AUTH_TOKEN_RETENTION_JOB, '20 3 * * *');
  }

  async purge(now = new Date()): Promise<number> {
    const [reset, verification] = await Promise.all([
      this.resetTokens.deleteExpired(now),
      this.verificationTokens.deleteExpired(now),
    ]);
    return reset + verification;
  }
}
