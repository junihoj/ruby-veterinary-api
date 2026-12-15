import { HttpException, HttpStatus } from '@nestjs/common';

/**
 * Contract error factories (api-specification §Error Model). Every commerce
 * failure carries a stable `code` clients branch on; messages are
 * plain-language and safe to show end users.
 */

export function badRequest(message: string): HttpException {
  return new HttpException(
    { code: 'VALIDATION_FAILED', message },
    HttpStatus.BAD_REQUEST,
  );
}

export function notFound(message: string): HttpException {
  return new HttpException(
    { code: 'RESOURCE_NOT_FOUND', message },
    HttpStatus.NOT_FOUND,
  );
}

export function stockChanged(message: string): HttpException {
  return new HttpException(
    { code: 'STOCK_CHANGED', message },
    HttpStatus.CONFLICT,
  );
}

export function prescriptionPending(message: string): HttpException {
  return new HttpException(
    { code: 'PRESCRIPTION_PENDING', message },
    HttpStatus.UNPROCESSABLE_ENTITY,
  );
}

/** M11: a line priced in another currency cannot be added to an NGN order. */
export function currencyMismatch(message: string): HttpException {
  return new HttpException(
    { code: 'CURRENCY_MISMATCH', message },
    HttpStatus.UNPROCESSABLE_ENTITY,
  );
}

/** M11 fulfilment state machine: 409 with the allowed next states. */
export function invalidFulfilmentTransition(
  from: string,
  to: string,
  allowed: string[],
): HttpException {
  return new HttpException(
    {
      code: 'INVALID_FULFILMENT_TRANSITION',
      message: `${from} cannot move to ${to}.`,
      details: [{ issue: `allowed: ${allowed.join(', ')}` }],
    },
    HttpStatus.CONFLICT,
  );
}

/** 409 for a business state that cannot accept the requested operation. */
export function stateConflict(code: string, message: string): HttpException {
  return new HttpException({ code, message }, HttpStatus.CONFLICT);
}

/** 422 with machine-readable publish blockers (M12). */
export function productNotSellable(
  blockers: Array<{ code: string; field?: string; message: string }>,
): HttpException {
  return new HttpException(
    {
      code: 'PRODUCT_NOT_SELLABLE',
      message: 'This product is not ready to publish.',
      details: blockers,
    },
    HttpStatus.UNPROCESSABLE_ENTITY,
  );
}

/** 409 ITEM_UNAVAILABLE — a cart line's product/variant is no longer sellable. */
export function itemUnavailable(message: string): HttpException {
  return new HttpException(
    { code: 'ITEM_UNAVAILABLE', message },
    HttpStatus.CONFLICT,
  );
}

/** 422 with a stable business-rule code (e.g. SUBSCRIPTION_NOT_AVAILABLE). */
export function unprocessable(code: string, message: string): HttpException {
  return new HttpException({ code, message }, HttpStatus.UNPROCESSABLE_ENTITY);
}

export function idempotencyConflict(message: string): HttpException {
  return new HttpException(
    { code: 'IDEMPOTENCY_CONFLICT', message },
    HttpStatus.CONFLICT,
  );
}

export function dependencyUnavailable(message: string): HttpException {
  return new HttpException(
    { code: 'DEPENDENCY_UNAVAILABLE', message },
    HttpStatus.SERVICE_UNAVAILABLE,
  );
}

/** 422 EMAIL_VERIFICATION_REQUIRED - unverified account hit a gated flow (M14). */
export function emailVerificationRequired(message: string): HttpException {
  return new HttpException(
    { code: 'EMAIL_VERIFICATION_REQUIRED', message },
    HttpStatus.UNPROCESSABLE_ENTITY,
  );
}

/** 403 DOWNLOAD_NOT_AVAILABLE — grant revoked, expired, or exhausted. */
export function downloadNotAvailable(message: string): HttpException {
  return new HttpException(
    { code: 'DOWNLOAD_NOT_AVAILABLE', message },
    HttpStatus.FORBIDDEN,
  );
}
