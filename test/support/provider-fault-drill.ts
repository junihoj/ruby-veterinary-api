import type { INestApplicationContext } from '@nestjs/common';

/**
 * Reusable provider-failure drill helper (M15 15.2.2).
 *
 * Drills work on the already-resolved Nest provider singleton: they replace
 * one adapter method with a deterministic failure (`error`) or a bounded
 * synthetic timeout (`timeout`) and restore it afterwards. There is no
 * production fault-injection switch — this helper lives only in test/support,
 * refuses to run with NODE_ENV=production, and is only wired into e2e suites.
 */

export type FaultKind = 'error' | 'timeout';

export interface FaultOptions {
  /** How the fake adapter fails. Default `error`. */
  kind?: FaultKind;
  /**
   * Error the fake adapter throws/rejects with. A factory lets a timeout reuse
   * the adapter's own domain error (e.g. PaymentGatewayUnavailableError).
   */
  error?: Error | (() => Error);
  /** Rejection message used when `error` is not provided. */
  message?: string;
  /**
   * Bounded delay before a timeout rejects. Deliberately tiny: drills verify
   * error mapping at the caller, not wall-clock resilience, so CI stays fast.
   */
  timeoutMs?: number;
  /** How many calls fail before the real method runs again (default: always). */
  times?: number;
}

export interface FaultHandle {
  /** Calls observed by the fake adapter (failed plus delegated after exhaust). */
  calls(): number;
  /** Calls the fake adapter actually failed. */
  failures(): number;
  /** Restores the original method immediately. */
  restore(): void;
}

export const DEFAULT_DRILL_TIMEOUT_MS = 50;

/** Error produced by an injected fault, honouring adapter-specific errors. */
export function drillError(options: FaultOptions): Error {
  if (options.error) {
    return typeof options.error === 'function'
      ? options.error()
      : options.error;
  }
  const timedOut = options.kind === 'timeout';
  const error = new Error(
    options.message ??
      (timedOut ? 'Provider request timed out.' : 'Injected provider failure.'),
  );
  if (timedOut) error.name = 'TimeoutError';
  return error;
}

/**
 * Short, bounded rejection for drills. 50 ms default keeps CI well inside
 * Jest timeouts while still exercising the caller's async failure handling.
 */
export function rejectAfterTimeout(
  error: Error = drillError({ kind: 'timeout' }),
  timeoutMs = DEFAULT_DRILL_TIMEOUT_MS,
): Promise<never> {
  return new Promise<never>((_, reject) => {
    setTimeout(() => reject(error), timeoutMs);
  });
}

type ProviderToken<T> =
  (abstract new (...args: never[]) => T) | (new (...args: never[]) => T);

export class ProviderFaultDrill {
  private readonly restores: Array<() => void> = [];

  constructor(private readonly app: INestApplicationContext) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error(
        'Provider failure drills must not run with NODE_ENV=production.',
      );
    }
  }

  /**
   * Injects a fake adapter failure on a port token resolved from the app
   * (e.g. `PaymentGatewayPort`, `ObjectStoragePort`, `EmailPort`, `LlmPort`).
   */
  inject<T extends object, K extends Extract<keyof T, string>>(
    token: ProviderToken<T>,
    method: K,
    options: FaultOptions = {},
  ): FaultHandle {
    const target = this.app.get<T>(token, { strict: false });
    return this.injectOn(target, method, options);
  }

  /**
   * Injects a fake adapter failure on a concrete instance or method object
   * (used for unit-level adapter doubles and narrow mocks).
   */
  injectOn<T extends object, K extends Extract<keyof T, string>>(
    target: T,
    method: K,
    options: FaultOptions = {},
  ): FaultHandle {
    const holder = target as Record<string, (...args: unknown[]) => unknown>;
    const methodName = method as string;
    const original = holder[methodName];
    if (typeof original !== 'function') {
      throw new Error(`Cannot inject fault: ${methodName} is not a function.`);
    }

    let remaining = options.times ?? Number.POSITIVE_INFINITY;
    let calls = 0;
    let failures = 0;
    const spy = jest.spyOn(holder, methodName) as unknown as jest.SpyInstance;

    spy.mockImplementation((...args: unknown[]) => {
      calls += 1;
      if (remaining <= 0) {
        return original.apply(target, args) as unknown;
      }
      remaining -= 1;
      failures += 1;
      if (options.kind === 'timeout') {
        return rejectAfterTimeout(
          drillError(options),
          options.timeoutMs ?? DEFAULT_DRILL_TIMEOUT_MS,
        );
      }
      return Promise.reject(drillError(options));
    });

    let restored = false;
    const restore = (): void => {
      if (restored) return;
      restored = true;
      spy.mockRestore();
    };
    this.restores.push(restore);

    return {
      calls: () => calls,
      failures: () => failures,
      restore,
    };
  }

  /** Restores every injected fault; call from `afterEach`. */
  restoreAll(): void {
    for (const restore of this.restores.splice(0).reverse()) restore();
  }
}
