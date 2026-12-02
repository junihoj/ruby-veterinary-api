import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { APP_CONFIG, AppConfig } from './config/config.types';
import { buildOpenApiDocument } from './openapi/openapi-document';
import { ApiExceptionFilter } from './shared/cross-cutting/api-exception.filter';
import { EnvelopeInterceptor } from './shared/cross-cutting/envelope.interceptor';

/**
 * Builds the fully-wired application (§9). Shared by main.ts, the OpenAPI
 * export, and the e2e suite so every consumer exercises the exact production
 * pipeline: prefix, CORS, validation, envelope, exception filter, throttler,
 * and both global guards. Lives outside main.ts so importing it never runs
 * `bootstrap()` (no listener side effects during tests).
 */
export async function createApp() {
  // rawBody keeps the exact request bytes for the payments webhook
  // signature (HMAC-SHA256) and idempotency request hashing (M3a).
  const app = await NestFactory.create(AppModule, { rawBody: true });

  // Rule 5.1 — versioned base path.
  app.setGlobalPrefix('api/v1');

  // CORS — dev front end origins from config.
  const config = app.get<AppConfig>(APP_CONFIG);
  app.enableCors({ origin: config.corsOrigins });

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

  // Swagger at /docs (gated by SWAGGER_ENABLED). The same builder feeds the
  // committed export, so the served docs and contract cannot drift.
  if (config.swaggerEnabled) {
    SwaggerModule.setup('docs', app, buildOpenApiDocument(app));
  }

  return app;
}
