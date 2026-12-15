import { INestApplication, Type } from '@nestjs/common';
import { METHOD_METADATA } from '@nestjs/common/constants';
import { DiscoveryService, MetadataScanner, Reflector } from '@nestjs/core';
import {
  DocumentBuilder,
  OpenAPIObject,
  SwaggerModule,
  getSchemaPath,
} from '@nestjs/swagger';
import {
  IS_OPTIONAL_AUTH_KEY,
  IS_PUBLIC_KEY,
  REQUIRES_KEY,
  type RequiresOptions,
} from '../shared/cross-cutting/decorators';
import {
  OPERATION_CONTRACTS,
  type OperationContract,
} from './operation-contracts';
import {
  ErrorBodyResponse,
  ErrorDetailResponse,
  ErrorEnvelopeResponse,
  PaginationMetaResponse,
  ResponseMetaResponse,
} from './response-models';

type HttpMethod =
  'get' | 'post' | 'put' | 'patch' | 'delete' | 'options' | 'head';

interface OperationLike {
  operationId?: string;
  security?: Array<Record<string, string[]>>;
  responses?: Record<string, unknown>;
  [key: string]: unknown;
}

interface RouteMetadata {
  readonly isPublic: boolean;
  readonly isOptionalAuth: boolean;
  readonly permissions: string[];
}

const HTTP_METHODS: readonly HttpMethod[] = [
  'get',
  'post',
  'put',
  'patch',
  'delete',
  'options',
  'head',
];

/**
 * Builds the canonical OpenAPI document.
 *
 * The controller decorators describe routes and bodies; this function adds the
 * parts that must be mechanically consistent with runtime behaviour:
 * - an envelope/schema for every 2xx response,
 * - `ErrorEnvelopeResponse` for every non-2xx response,
 * - `bearerAuth` exactly where AuthGuard is not bypassed,
 * - `x-required-permissions` from `@Requires`,
 * - custom security for cookies, payment signatures, Telegram secrets.
 */
export function buildOpenApiConfig() {
  return new DocumentBuilder()
    .setTitle('ruby-veterinary API')
    .setDescription(
      'Modular monolith API for the ruby-veterinary clinic platform. ' +
        'Every 2xx response is wrapped in `{ data, meta }`; every error uses ' +
        '`{ error: { code, message, details?, requestId } }`.',
    )
    .setVersion('1.0.0')
    .addServer('https://api.ruby-veterinary.example.com/api/v1', 'Production')
    .addServer('http://localhost:3000/api/v1', 'Local development')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Staff/client access token issued by /auth/login.',
      },
      'bearerAuth',
    )
    .addApiKey(
      {
        type: 'apiKey',
        in: 'cookie',
        name: 'rv_chat_session',
        description: 'Web chat session cookie.',
      },
      'chatSessionCookie',
    )
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Mobile chat session access token.',
      },
      'chatSession',
    )
    .addApiKey(
      {
        type: 'apiKey',
        in: 'header',
        name: 'x-provider-signature',
        description: 'HMAC-SHA256 signature over the raw webhook body.',
      },
      'paymentSignature',
    )
    .addApiKey(
      {
        type: 'apiKey',
        in: 'header',
        name: 'x-telegram-bot-api-secret-token',
        description: 'Telegram webhook secret configured with setWebhook.',
      },
      'telegramSecret',
    )
    .addApiKey(
      {
        type: 'apiKey',
        in: 'header',
        name: 'x-metrics-token',
        description: 'Configured METRICS_TOKEN; loopback otherwise.',
      },
      'metricsToken',
    )
    .addTag('Health', 'Liveness and readiness probes')
    .addTag('Auth', 'Registration, login, refresh, logout, current user')
    .addTag('Clinic', 'Public clinic content')
    .addTag('Catalog', 'Public product catalog')
    .addTag('Cart', 'Authenticated shopping cart')
    .addTag('Checkout', 'Checkout quoting and order placement')
    .addTag('Subscriptions', 'Order subscriptions and auto-refill')
    .addTag('Orders', 'Orders and downloads')
    .addTag('Intake', 'Public intake forms and staff triage')
    .addTag('Client & Patient Records', 'Client, pet, and medical records')
    .addTag('Pharmacy', 'Prescription authorisation')
    .addTag('Chat Sessions', 'Anonymous chat sessions')
    .addTag('Admin AI Documents', 'Knowledge-base documents')
    .addTag('Telegram Webhook', 'Staff handoff updates')
    .addTag('Publishing', 'Articles, taxonomy, and newsletter')
    .addTag('Notifications', 'Email delivery visibility and retry')
    .addTag('Webhooks', 'Inbound provider callbacks')
    .addTag('Operations', 'Audit and operational tooling')
    .build();
}

export function buildOpenApiDocument(app: INestApplication): OpenAPIObject {
  const contracts = Object.values(OPERATION_CONTRACTS);
  const models = Array.from(
    new Map(
      contracts
        .flatMap((contract) => [contract.model, contract.metaModel])
        .filter((model): model is Type<unknown> => Boolean(model))
        .map((model) => [model.name, model]),
    ).values(),
  );

  const document = SwaggerModule.createDocument(app, buildOpenApiConfig(), {
    extraModels: [
      ...models,
      ResponseMetaResponse,
      PaginationMetaResponse,
      ErrorEnvelopeResponse,
      ErrorBodyResponse,
      ErrorDetailResponse,
    ],
    deepScanRoutes: true,
  });

  document.openapi = '3.0.3';
  const routeMetadata = collectRouteMetadata(app);
  const canonicalTags = new Map(
    (document.tags ?? []).map((tag) => [tag.name.toLowerCase(), tag.name]),
  );

  const liveOperationIds = new Set<string>();
  for (const [path, pathItem] of Object.entries(document.paths ?? {})) {
    for (const method of HTTP_METHODS) {
      const operation = (pathItem as Record<string, unknown>)[method] as
        OperationLike | undefined;
      if (!operation || typeof operation !== 'object') continue;

      const tags = operation.tags;
      if (Array.isArray(tags)) {
        operation.tags = tags.map(
          (tag) => canonicalTags.get(String(tag).toLowerCase()) ?? String(tag),
        );
      }

      const operationId = operation.operationId;
      if (!operationId) {
        throw new Error(
          `OpenAPI operation at ${method.toUpperCase()} ${path} has no operationId.`,
        );
      }
      if (liveOperationIds.has(operationId)) {
        throw new Error(`Duplicate OpenAPI operationId: ${operationId}`);
      }
      liveOperationIds.add(operationId);

      const contract = OPERATION_CONTRACTS[operationId];
      if (!contract) {
        throw new Error(
          `No response contract for operation ${operationId} (${method.toUpperCase()} ${path}). ` +
            'Add it to src/openapi/operation-contracts.ts.',
        );
      }

      applySuccessSchema(operation, contract);
      applyErrorSchemas(operation);
      applySecurity(operation, operationId, routeMetadata);
    }
  }

  for (const operationId of Object.keys(OPERATION_CONTRACTS)) {
    if (!liveOperationIds.has(operationId)) {
      throw new Error(
        `Operation contract ${operationId} has no live route. Remove it or restore the route.`,
      );
    }
  }

  return document;
}

function applySuccessSchema(
  operation: OperationLike,
  contract: OperationContract,
): void {
  const { shape, model, metaModel, raw } = contract;
  const responses = (operation.responses ??= {});
  // Redirect endpoints (newsletter confirmation/unsubscribe) are successful
  // 3xx responses that intentionally carry no JSON envelope. M14 article
  // redirects document a raw canonicalSlug body separately.
  const successStatuses = Object.keys(responses).filter((status) =>
    /^[23]\d\d$/.test(status),
  );
  const statuses = successStatuses.length > 0 ? successStatuses : ['200'];

  for (const status of statuses) {
    const response = (responses[status] ??= {
      description: 'Successful response',
    }) as {
      description?: string;
      content?: Record<string, unknown>;
      headers?: Record<string, unknown>;
    };
    response.description ??= 'Successful response';

    if (raw === 'csv') {
      if (status === '200') {
        response.description = 'CSV attachment';
        response.content = {
          'text/csv': {
            schema: { type: 'string' },
          },
        };
      }
      continue;
    }

    if (raw === 'redirect' && status === '301') {
      response.description ??=
        'Historical published slug redirects to the canonical slug.';
      response.headers = {
        ...(response.headers ?? {}),
        Location: {
          description: 'Canonical article API path',
          schema: { type: 'string' },
        },
      };
      response.content = {
        'application/json': {
          schema: {
            type: 'object',
            required: ['canonicalSlug'],
            properties: {
              canonicalSlug: { type: 'string' },
            },
          },
        },
      };
      continue;
    }

    if (shape === 'none' || !model) {
      delete response.content;
      continue;
    }

    const dataSchema =
      shape === 'array' || shape === 'paginated'
        ? { type: 'array', items: { $ref: getSchemaPath(model) } }
        : { $ref: getSchemaPath(model) };

    response.content = {
      'application/json': {
        schema: {
          type: 'object',
          required: ['data', 'meta'],
          properties: {
            data: dataSchema,
            meta: {
              $ref: getSchemaPath(metaModel ?? ResponseMetaResponse),
            },
          },
        },
      },
    };
  }
}

function applyErrorSchemas(operation: OperationLike): void {
  const responses = (operation.responses ??= {}) as Record<
    string,
    { description?: string; content?: Record<string, unknown> }
  >;

  for (const [status, response] of Object.entries(responses)) {
    if (!/^[45]\d\d$/.test(status)) continue;
    response.description ??= 'Error response';
    response.content = {
      'application/json': {
        schema: { $ref: getSchemaPath(ErrorEnvelopeResponse) },
      },
    };
  }

  if (!responses['500']) {
    responses['500'] = {
      description: 'Unhandled server error',
      content: {
        'application/json': {
          schema: { $ref: getSchemaPath(ErrorEnvelopeResponse) },
        },
      },
    };
  }
}

function applySecurity(
  operation: OperationLike,
  operationId: string,
  metadata: Map<string, RouteMetadata>,
): void {
  const route = metadata.get(operationId);
  if (!route) {
    throw new Error(
      `No runtime route metadata for OpenAPI operation ${operationId}.`,
    );
  }

  const existing = (operation.security ?? []).filter((requirement) => {
    const names = Object.keys(requirement);
    return !names.includes('bearer') && !names.includes('bearerAuth');
  });

  if (route.isPublic || route.isOptionalAuth) {
    operation.security = existing.length > 0 ? existing : [];
  } else {
    operation.security = [...existing, { bearerAuth: [] }];
  }

  operation['x-required-permissions'] = route.permissions;
}

export function collectRouteMetadata(
  app: INestApplication,
): Map<string, RouteMetadata> {
  const discovery = app.get(DiscoveryService);
  const scanner = new MetadataScanner();
  const reflector = app.get(Reflector);
  const result = new Map<string, RouteMetadata>();

  for (const wrapper of discovery.getControllers()) {
    const instance = wrapper.instance as object | null;
    const metatype = wrapper.metatype as Type<unknown> | null;
    if (!instance || !metatype) continue;

    const prototype = Object.getPrototypeOf(instance) as object;
    for (const methodName of scanner.getAllMethodNames(prototype)) {
      const handler = (prototype as Record<string, unknown>)[methodName];
      if (typeof handler !== 'function') continue;

      const requestMethod = Reflect.getMetadata(METHOD_METADATA, handler) as
        number | undefined;
      if (requestMethod === undefined) continue;

      const operation = Reflect.getMetadata('swagger/apiOperation', handler) as
        { operationId?: string } | undefined;
      if (!operation?.operationId) continue;

      const isPublic =
        reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
          handler,
          metatype,
        ]) ?? false;
      const isOptionalAuth =
        reflector.getAllAndOverride<boolean>(IS_OPTIONAL_AUTH_KEY, [
          handler,
          metatype,
        ]) ?? false;
      const requires = reflector.getAllAndOverride<RequiresOptions>(
        REQUIRES_KEY,
        [handler, metatype],
      );

      result.set(operation.operationId, {
        isPublic,
        isOptionalAuth,
        permissions: [...(requires?.permissions ?? [])],
      });
    }
  }

  return result;
}
