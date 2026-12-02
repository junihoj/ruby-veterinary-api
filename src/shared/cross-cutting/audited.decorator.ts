import { SetMetadata } from '@nestjs/common';

export interface AuditedMetadata {
  action: string;
  entityType: string;
  entityIdParam?: string;
}

export const AUDITED_KEY = 'audited';

/**
 * Override the action/resource names recorded by the audit interceptor.
 * Staff writes are audited automatically; this decorator is for routes where
 * the derived HTTP-path names are not expressive enough.
 */
export const Audited = (
  action: string,
  entityType: string,
  entityIdParam = 'id',
): MethodDecorator =>
  SetMetadata(AUDITED_KEY, { action, entityType, entityIdParam });
