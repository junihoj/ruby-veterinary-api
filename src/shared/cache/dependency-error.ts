import { HttpException } from '@nestjs/common';

const DEPENDENCY_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EPIPE',
  '57P01',
  '57P03',
  '08003',
  '08006',
  'P2024',
]);

/**
 * Connectivity/timeout classification used by stale-on-error and the global
 * exception filter. Domain errors (4xx) are never treated as dependency
 * outages and therefore never masked by a stale public copy.
 */
export function isDependencyError(error: unknown): boolean {
  if (error instanceof HttpException) {
    if (error.getStatus() !== 503) return false;
    const body = error.getResponse();
    return (
      typeof body === 'object' &&
      body !== null &&
      (body as { code?: unknown }).code === 'DEPENDENCY_UNAVAILABLE'
    );
  }
  if (!error || typeof error !== 'object') return false;
  const candidate = error as {
    code?: unknown;
    name?: unknown;
    status?: unknown;
  };
  const code = typeof candidate.code === 'string' ? candidate.code : '';
  if (code && (code.startsWith('P1') || DEPENDENCY_CODES.has(code))) {
    return true;
  }
  const name = typeof candidate.name === 'string' ? candidate.name : '';
  return (
    name === 'TimeoutError' ||
    name === 'PrismaClientInitializationError' ||
    name === 'PrismaClientRustPanicError'
  );
}

export function isPayloadTooLargeError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as {
    type?: unknown;
    status?: unknown;
    statusCode?: unknown;
  };
  return (
    candidate.type === 'entity.too.large' ||
    candidate.status === 413 ||
    candidate.statusCode === 413
  );
}
