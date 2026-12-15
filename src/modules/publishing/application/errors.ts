import { HttpException, HttpStatus } from '@nestjs/common';

/**
 * Contract error factories (api-specification §Error Model). Publishing has
 * no extra business codes in M7: invalid references and duplicate slugs are
 * VALIDATION_FAILED; missing rows are RESOURCE_NOT_FOUND.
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

export function invalidToken(
  message = 'Invalid or expired token.',
): HttpException {
  return new HttpException(
    { code: 'INVALID_TOKEN', message },
    HttpStatus.BAD_REQUEST,
  );
}

export function unprocessable(code: string, message: string): HttpException {
  return new HttpException({ code, message }, HttpStatus.UNPROCESSABLE_ENTITY);
}

export function conflict(
  code: string,
  message: string,
  details?: Array<{ code?: string; field?: string; issue: string }>,
): HttpException {
  return new HttpException(
    { code, message, ...(details ? { details } : {}) },
    HttpStatus.CONFLICT,
  );
}
