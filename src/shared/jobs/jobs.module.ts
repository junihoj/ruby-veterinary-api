import { Global, Module } from '@nestjs/common';
import { IdempotencyRetentionJob } from './idempotency-retention.job';
import { JobsPort } from './jobs.port';
import { PgBossJobsAdapter } from './pg-boss-jobs.adapter';

/**
 * Durable job infrastructure (M8). Global so any context can enqueue work
 * without importing another feature module.
 */
@Global()
@Module({
  providers: [
    PgBossJobsAdapter,
    { provide: JobsPort, useExisting: PgBossJobsAdapter },
    IdempotencyRetentionJob,
  ],
  exports: [JobsPort],
})
export class JobsModule {}
