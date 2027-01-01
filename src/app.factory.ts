import { INestApplication, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { SwaggerModule } from '@nestjs/swagger';
import type { NextFunction, Request, Response } from 'express';
import { isPayloadTooLargeError } from './shared/cache/dependency-error';
import { AppModule } from './app.module';
import { APP_CONFIG, AppConfig } from './config/config.types';
import { buildOpenApiDocument } from './openapi/openapi-document';
import { ApiExceptionFilter } from './shared/cross-cutting/api-exception.filter';
import { EnvelopeInterceptor } from './shared/cross-cutting/envelope.interceptor';
import { configureTrustProxy } from './shared/cross-cutting/trust-proxy';

/**
 * Builds the fully-wired application (§9). Shared by main.ts, the OpenAPI
 * export, and the e2e suite so every consumer exercises the exact production
 * pipeline: prefix, CORS, validation, envelope, exception filter, throttler,
 * and both global guards. Lives outside main.ts so importing it never runs
 * `bootstrap()` (no listener side effects during tests).
 */
export async function createApp(): Promise<INestApplication> {
  // rawBody keeps the exact request bytes for the payments webhook
  // signature (HMAC-SHA256) and idempotency request hashing (M3a).
  // bodyParser is registered explicitly below so the configured body limit is
  // applied while Nest keeps the exact raw bytes for webhook signatures.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true,
    bodyParser: false,
  });

  // Rule 5.1 — versioned base path.
  app.setGlobalPrefix('api/v1');

  const config = app.get<AppConfig>(APP_CONFIG);

  // Behind the trusted front proxy/BFF, trust exactly one hop so Express
  // derives `req.ip` from the right-most X-Forwarded-For entry (the value the
  // trusted proxy appended). This makes throttling, audit IP hashing and auth
  // audit attribution key on the real client instead of the BFF container,
  // while client-supplied left-most values are ignored.
  configureTrustProxy(app, config.trustProxy);

  // M15 security hardening. CSP is left off so the Swagger UI at /docs can
  // load; cross-origin resource policy allows public media on the front end.
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );

  // Strict CORS allowlist (production rejects wildcard/empty origins at boot).
  // Credentials are required for the documented direct-browser chat session
  // cookie + Socket.IO exception to the BFF-only rule.
  app.enableCors({ origin: config.corsOrigins, credentials: true });

  // Explicit request-size limits; oversized bodies map to 413 PAYLOAD_TOO_LARGE.
  app.useBodyParser('json', { limit: config.requestBodyLimitBytes });
  app.useBodyParser('urlencoded', {
    limit: config.requestBodyLimitBytes,
    extended: true,
  });

  // §9 — DTO validation at the HTTP boundary.
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // §9 — success envelope + error envelope.
  app.useGlobalInterceptors(new EnvelopeInterceptor());
  app.useGlobalFilters(new ApiExceptionFilter());

  // Register routes, guards, filters, and middleware on the HTTP adapter.
  // Required before handing the server to supertest and before DiscoveryService
  // can enumerate controllers for the contract metadata pass.
  await app.init();

  // Body-parser rejections happen before Nest's controller layer; map them to
  // the same error envelope as controller exceptions.
  app.use(
    (
      error: unknown,
      req: Request & { requestId?: string },
      res: Response,
      next: NextFunction,
    ) => {
      if (isPayloadTooLargeError(error)) {
        res.status(413).json({
          error: {
            code: 'PAYLOAD_TOO_LARGE',
            message: 'Request body is too large.',
            requestId: req.requestId ?? '',
          },
        });
        return;
      }
      next(error);
    },
  );

  // Swagger at /docs (gated by SWAGGER_ENABLED). The same builder feeds the
  // committed export, so the served docs and contract cannot drift.
  if (config.swaggerEnabled) {
    SwaggerModule.setup('docs', app, buildOpenApiDocument(app));
  }

  return app;
}
