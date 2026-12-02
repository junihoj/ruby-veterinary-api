export interface EnqueueOptions {
  /** Collapse duplicate jobs sharing this key while one is pending. */
  singletonKey?: string;
  /** Delay before the job becomes available. */
  startAfter?: Date | number | string;
  retryLimit?: number;
  retryDelaySeconds?: number;
  expireInSeconds?: number;
}

export type JobHandler<T = object> = (data: T) => Promise<void>;

/** Durable background work (M8). Implemented by pg-boss. */
export abstract class JobsPort {
  abstract enqueue<T extends object>(
    name: string,
    data: T,
    options?: EnqueueOptions,
  ): Promise<string | null>;

  abstract schedule<T extends object>(
    name: string,
    cron: string,
    data?: T,
  ): Promise<void>;

  abstract work<T extends object>(
    name: string,
    handler: JobHandler<T>,
  ): Promise<void>;
}
