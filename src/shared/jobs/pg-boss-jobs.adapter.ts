import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { PgBoss } from 'pg-boss';
import { APP_CONFIG, type AppConfig } from '../../config/config.types';
import { MetricsService } from '../observability/metrics.service';
import { EnqueueOptions, JobHandler, JobsPort } from './jobs.port';

/**
 * pg-boss adapter. The pool is only started when jobs are enabled; tests and
 * OpenAPI scripts set JOBS_ENABLED=false so no background connection is made.
 * A development boot survives an unreachable job database (warn + disable);
 * production fails closed so a broken scheduler is not silently ignored.
 */
@Injectable()
export class PgBossJobsAdapter
  implements JobsPort, OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(PgBossJobsAdapter.name);
  private boss: PgBoss | null = null;
  private starting: Promise<PgBoss | null> | null = null;
  private readonly queues = new Set<string>();

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly metrics: MetricsService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.config.jobs.enabled) return;
    await this.ensureStarted();
  }

  async onApplicationShutdown(): Promise<void> {
    if (!this.boss) return;
    await this.boss.stop({ graceful: true });
    this.boss = null;
  }

  async enqueue<T extends object>(
    name: string,
    data: T,
    options: EnqueueOptions = {},
  ): Promise<string | null> {
    const boss = await this.ensureStarted();
    if (!boss) return null;
    await this.ensureQueue(boss, name);
    return boss.send(name, data, {
      ...(options.singletonKey ? { singletonKey: options.singletonKey } : {}),
      ...(options.startAfter ? { startAfter: options.startAfter } : {}),
      ...(options.retryLimit !== undefined
        ? { retryLimit: options.retryLimit }
        : {}),
      ...(options.retryDelaySeconds !== undefined
        ? { retryDelay: options.retryDelaySeconds }
        : {}),
      ...(options.expireInSeconds !== undefined
        ? { expireInSeconds: options.expireInSeconds }
        : {}),
    });
  }

  async schedule<T extends object>(
    name: string,
    cron: string,
    data?: T,
  ): Promise<void> {
    const boss = await this.ensureStarted();
    if (!boss) return;
    await this.ensureQueue(boss, name);
    await boss.schedule(name, cron, data ?? null);
  }

  async work<T extends object>(
    name: string,
    handler: JobHandler<T>,
  ): Promise<void> {
    const boss = await this.ensureStarted();
    if (!boss) return;
    await this.ensureQueue(boss, name);
    await boss.work<T>(name, async (jobs) => {
      for (const job of jobs) {
        try {
          await handler(job.data);
          this.metrics.increment('job_completed_total', { job: name });
        } catch (error) {
          this.metrics.increment('job_failures_total', { job: name });
          throw error;
        }
      }
    });
  }

  private async ensureQueue(boss: PgBoss, name: string): Promise<void> {
    if (this.queues.has(name)) return;
    const existing = await boss.getQueue(name);
    if (!existing) await boss.createQueue(name);
    this.queues.add(name);
  }

  private ensureStarted(): Promise<PgBoss | null> {
    if (this.boss) return Promise.resolve(this.boss);
    if (this.starting) return this.starting;

    this.starting = (async () => {
      try {
        const boss = new PgBoss({
          connectionString: this.config.databaseUrl,
          schema: 'operations',
        });
        await boss.start();
        this.boss = boss;
        this.logger.log('pg-boss started in schema operations');
        return boss;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (this.config.nodeEnv === 'production') {
          throw new Error(`pg-boss failed to start: ${message}`);
        }
        this.logger.warn(
          `pg-boss disabled: ${message}. Jobs will not run in this process.`,
        );
        return null;
      } finally {
        this.starting = null;
      }
    })();
    return this.starting;
  }
}
