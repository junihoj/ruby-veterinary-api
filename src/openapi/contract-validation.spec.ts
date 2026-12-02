import type { OpenAPIObject } from '@nestjs/swagger';
import {
  checkBreakingChanges,
  checkResponseShapes,
  checkSecurityConsistency,
  type ContractBaseline,
  type RouteSecurityMetadata,
} from './contract-validation';

function documentWith(operation: Record<string, unknown>): OpenAPIObject {
  return {
    openapi: '3.0.3',
    info: { title: 'test', version: '1' },
    paths: {
      '/widgets': { get: operation },
    },
  } as unknown as OpenAPIObject;
}

const validOperation = {
  operationId: 'listWidgets',
  responses: {
    '200': {
      content: {
        'application/json': {
          schema: {
            type: 'object',
            required: ['data', 'meta'],
            properties: { data: {}, meta: {} },
          },
        },
      },
    },
    '400': { content: { 'application/json': { schema: { $ref: '#/x' } } } },
  },
  security: [{ bearerAuth: [] }],
  'x-required-permissions': ['widgets:read'],
};

describe('contract validation', () => {
  it('accepts a complete operation', () => {
    expect(() =>
      checkResponseShapes(documentWith(validOperation)),
    ).not.toThrow();
  });

  it('rejects an operation without a response envelope schema', () => {
    const broken = {
      ...validOperation,
      responses: {
        '200': {
          content: { 'application/json': { schema: { type: 'object' } } },
        },
      },
    };
    expect(() => checkResponseShapes(documentWith(broken))).toThrow(
      /not the response envelope/,
    );
  });

  it('rejects an operation missing x-required-permissions', () => {
    const broken = { ...validOperation, 'x-required-permissions': undefined };
    expect(() => checkResponseShapes(documentWith(broken))).toThrow(
      /missing x-required-permissions/,
    );
  });

  it('rejects a protected route exported as public', () => {
    const metadata = new Map<string, RouteSecurityMetadata>([
      [
        'listWidgets',
        { isPublic: false, isOptionalAuth: false, permissions: [] },
      ],
    ]);
    expect(() =>
      checkSecurityConsistency(
        documentWith({ ...validOperation, security: [] }),
        metadata,
      ),
    ).toThrow(/security is public but the guard says protected/);
  });

  it('rejects a public route exported with bearerAuth', () => {
    const metadata = new Map<string, RouteSecurityMetadata>([
      [
        'listWidgets',
        { isPublic: true, isOptionalAuth: false, permissions: [] },
      ],
    ]);
    expect(() =>
      checkSecurityConsistency(documentWith(validOperation), metadata),
    ).toThrow(/security is protected but the guard says public/);
  });

  it('detects removed operations and changed operationIds', () => {
    const baseline: ContractBaseline = {
      operations: {
        'GET /widgets': {
          operationId: 'listWidgets',
          statuses: ['200', '400'],
          responseProperties: { '200': ['data', 'meta'] },
        },
        'GET /removed': {
          operationId: 'removed',
          statuses: ['200'],
          responseProperties: {},
        },
      },
    };
    const failures = checkBreakingChanges(
      documentWith({ ...validOperation, operationId: 'renamedWidgets' }),
      baseline,
    );
    expect(failures).toEqual(
      expect.arrayContaining([
        'removed operation: GET /removed',
        expect.stringContaining(
          'operationId changed listWidgets -> renamedWidgets',
        ),
      ]),
    );
  });
});
