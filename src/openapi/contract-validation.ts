import type { OpenAPIObject } from '@nestjs/swagger';

export interface Operation {
  operationId?: string;
  security?: Array<Record<string, string[]>>;
  responses?: Record<string, ResponseObject>;
  'x-required-permissions'?: string[];
  [key: string]: unknown;
}

export interface ResponseObject {
  description?: string;
  content?: Record<string, unknown>;
}

export type PathItem = Record<string, unknown>;

export interface RouteSecurityMetadata {
  isPublic: boolean;
  isOptionalAuth: boolean;
  permissions: string[];
}

export interface ContractBaseline {
  operations: Record<
    string,
    {
      operationId: string;
      statuses: string[];
      responseProperties: Record<string, string[]>;
    }
  >;
}

const METHODS = new Set([
  'get',
  'post',
  'put',
  'patch',
  'delete',
  'options',
  'head',
]);

export function operations(
  document: OpenAPIObject,
): Array<{ path: string; method: string; operation: Operation }> {
  const result: Array<{ path: string; method: string; operation: Operation }> =
    [];
  for (const [path, item] of Object.entries(document.paths ?? {})) {
    for (const [method, operation] of Object.entries(item as PathItem)) {
      if (!METHODS.has(method.toLowerCase())) continue;
      result.push({
        path,
        method: method.toLowerCase(),
        operation: operation as Operation,
      });
    }
  }
  return result;
}

export function checkResponseShapes(document: OpenAPIObject): void {
  for (const { path, method, operation } of operations(document)) {
    const label = `${method.toUpperCase()} ${path}`;
    if (!operation.operationId) fail(`${label}: missing operationId`);
    if (!operation.responses || Object.keys(operation.responses).length === 0) {
      fail(`${label}: no responses documented`);
    }
    if (!Array.isArray(operation['x-required-permissions'])) {
      fail(`${label}: missing x-required-permissions`);
    }

    let hasSuccess = false;
    for (const [status, response] of Object.entries(operation.responses)) {
      if (/^2\d\d$/.test(status)) {
        hasSuccess = true;
        if (status === '204') {
          if (response.content) fail(`${label}: 204 must not declare content`);
        } else {
          const csv = response.content?.['text/csv'] as
            { schema?: unknown } | undefined;
          if (csv?.schema) continue;
          const media = response.content?.['application/json'] as
            { schema?: { required?: string[] } } | undefined;
          if (!media?.schema) {
            fail(`${label}: ${status} has no application/json schema`);
          }
          if (
            !media.schema.required?.includes('data') ||
            !media.schema.required?.includes('meta')
          ) {
            fail(`${label}: ${status} schema is not the response envelope`);
          }
        }
      }
      if (/^3\d\d$/.test(status)) {
        // Redirects are intentional successes (newsletter confirm/unsubscribe)
        // and must not pretend to return the JSON envelope. The M14 article
        // redirect documents a raw { canonicalSlug } body.
        hasSuccess = true;
        if (response.content) {
          const media = response.content['application/json'] as
            | {
                schema?: {
                  properties?: Record<string, unknown>;
                  required?: string[];
                };
              }
            | undefined;
          if (!media?.schema?.properties?.canonicalSlug) {
            fail(
              `${label}: ${status} redirect content must be the raw canonicalSlug body`,
            );
          }
        }
      }
      if (/^[45]\d\d$/.test(status)) {
        const media = response.content?.['application/json'] as
          { schema?: unknown } | undefined;
        if (!media?.schema) {
          fail(`${label}: ${status} has no ErrorEnvelope schema`);
        }
      }
    }
    if (!hasSuccess) fail(`${label}: no 2xx or 3xx response documented`);

    const security = operation.security ?? [];
    const bearer = security.some((entry) => 'bearerAuth' in entry);
    const permissions = operation['x-required-permissions'] ?? [];
    if (permissions.length > 0 && !bearer) {
      fail(
        `${label}: protected operation (${permissions.join(', ')}) lacks bearerAuth`,
      );
    }
  }
}

/**
 * Independent guard check: the exported security must be empty exactly for
 * public/optional-auth routes, and every permissioned route must carry bearer.
 */
export function checkSecurityConsistency(
  document: OpenAPIObject,
  metadata: Map<string, RouteSecurityMetadata>,
): void {
  for (const { path, method, operation } of operations(document)) {
    const label = `${method.toUpperCase()} ${path}`;
    const route = metadata.get(operation.operationId ?? '');
    if (!route) fail(`${label}: missing runtime route metadata`);

    const security = operation.security ?? [];
    const hasBearer = security.some((entry) => 'bearerAuth' in entry);
    const expectedProtected = !route.isPublic && !route.isOptionalAuth;

    if (expectedProtected !== hasBearer) {
      fail(
        `${label}: security is ${hasBearer ? 'protected' : 'public'} but the guard says ${
          expectedProtected ? 'protected' : 'public/optional'
        }`,
      );
    }
    if (route.permissions.length > 0 && !hasBearer) {
      fail(`${label}: permissions declared without bearerAuth`);
    }
  }
}

export function collectContract(document: OpenAPIObject): ContractBaseline {
  const result: ContractBaseline = { operations: {} };
  for (const { path, method, operation } of operations(document)) {
    const key = `${method.toUpperCase()} ${path}`;
    const responseProperties: Record<string, string[]> = {};
    for (const [status, response] of Object.entries(
      operation.responses ?? {},
    )) {
      const schema = (
        response.content?.['application/json'] as
          { schema?: { properties?: Record<string, unknown> } } | undefined
      )?.schema;
      if (schema?.properties) {
        responseProperties[status] = Object.keys(schema.properties).sort();
      }
    }
    result.operations[key] = {
      operationId: operation.operationId ?? '',
      statuses: Object.keys(operation.responses ?? {}).sort(),
      responseProperties,
    };
  }
  return result;
}

export function checkBreakingChanges(
  document: OpenAPIObject,
  baseline: ContractBaseline,
): string[] {
  const current = collectContract(document);
  const failures: string[] = [];

  for (const [key, previous] of Object.entries(baseline.operations)) {
    const next = current.operations[key];
    if (!next) {
      failures.push(`removed operation: ${key}`);
      continue;
    }
    if (next.operationId !== previous.operationId) {
      failures.push(
        `${key}: operationId changed ${previous.operationId} -> ${next.operationId}`,
      );
    }
    for (const status of previous.statuses) {
      if (!next.statuses.includes(status)) {
        failures.push(`${key}: removed response status ${status}`);
      }
    }
    for (const [status, properties] of Object.entries(
      previous.responseProperties,
    )) {
      const nextProperties = next.responseProperties[status] ?? [];
      for (const property of properties) {
        if (!nextProperties.includes(property)) {
          failures.push(
            `${key}: removed envelope property ${property} from ${status}`,
          );
        }
      }
    }
  }

  return failures;
}

function fail(message: string): never {
  throw new Error(message);
}
