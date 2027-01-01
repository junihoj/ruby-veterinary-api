import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { createApp } from '../src/app.factory';
import { PrismaService } from '../src/prisma/prisma.service';
import type { ErrorEnvelope } from '../src/shared/cross-cutting/envelope';
import {
  CATALOG_MANAGER_EMAIL,
  CATALOG_MANAGER_PASSWORD,
} from '../prisma/seed-credentials';

process.env.JOBS_ENABLED = 'false';
const PREVIOUS_CACHE_TTL_SECONDS = process.env.CACHE_TTL_SECONDS;
// Force the fresh window to expire immediately so the next request exercises
// stale-if-error deterministically without sleeping.
process.env.CACHE_TTL_SECONDS = '0';
jest.setTimeout(180_000);

interface Envelope<T> {
  data: T;
  meta: { requestId: string; timestamp: string };
}

describe('Milestone 15 - resilience, security, and performance hooks (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const server = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = (await createApp()) as INestApplication<App>;
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
    if (PREVIOUS_CACHE_TTL_SECONDS === undefined) {
      delete process.env.CACHE_TTL_SECONDS;
    } else {
      process.env.CACHE_TTL_SECONDS = PREVIOUS_CACHE_TTL_SECONDS;
    }
  });

  afterEach(() => jest.restoreAllMocks());

  it('adds Helmet headers and enforces the CORS allowlist', async () => {
    const allowed = await server()
      .get('/api/v1/health/live')
      .set('Origin', 'http://localhost:3001')
      .expect(200);
    expect(allowed.headers['x-content-type-options']).toBe('nosniff');
    expect(allowed.headers['access-control-allow-origin']).toBe(
      'http://localhost:3001',
    );
    expect(allowed.headers['access-control-allow-credentials']).toBe('true');

    const preflight = await server()
      .options('/api/v1/chat/session')
      .set('Origin', 'http://localhost:3001')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type')
      .expect(204);
    expect(preflight.headers['access-control-allow-origin']).toBe(
      'http://localhost:3001',
    );
    expect(preflight.headers['access-control-allow-credentials']).toBe('true');

    const blocked = await server()
      .get('/api/v1/health/live')
      .set('Origin', 'https://evil.example')
      .expect(200);
    expect(blocked.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('rejects oversized request bodies with 413 PAYLOAD_TOO_LARGE', async () => {
    const res = await server()
      .post('/api/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ email: 'a'.repeat(1_200_000), password: 'x' }))
      .expect(413);
    expect((res.body as ErrorEnvelope).error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('serves stale public categories when the database is unavailable', async () => {
    const fresh = await server().get('/api/v1/categories').expect(200);
    expect(Array.isArray((fresh.body as Envelope<unknown[]>).data)).toBe(true);
    expect(
      (fresh.body as { meta: { requestId?: string } }).meta.requestId,
    ).toBeTruthy();

    jest.spyOn(prisma.category, 'findMany').mockRejectedValueOnce(
      Object.assign(new Error('database connection refused'), {
        code: 'P1001',
      }),
    );
    const stale = await server().get('/api/v1/categories').expect(200);
    expect(stale.headers['x-cache']).toBe('stale');
    expect(stale.headers['cache-control']).toBe(
      'public, max-age=0, stale-if-error=86400',
    );
    expect(Array.isArray((stale.body as Envelope<unknown[]>).data)).toBe(true);
  });

  it('maps a cache-miss dependency failure to 503 DEPENDENCY_UNAVAILABLE without internals', async () => {
    jest.spyOn(prisma.tag, 'findMany').mockRejectedValueOnce(
      Object.assign(new Error('connect ECONNREFUSED postgres://secret'), {
        code: 'ECONNREFUSED',
      }),
    );
    const res = await server().get('/api/v1/tags').expect(503);
    const error = (res.body as ErrorEnvelope).error;
    expect(error.code).toBe('DEPENDENCY_UNAVAILABLE');
    expect(error.message).not.toContain('postgres://');
    expect(error.message).not.toContain('ECONNREFUSED');
  });

  it('invalidates the public cache after an owning-context write', async () => {
    await server().get('/api/v1/categories').expect(200);
    const login = await server()
      .post('/api/v1/auth/login')
      .send({
        email: CATALOG_MANAGER_EMAIL,
        password: CATALOG_MANAGER_PASSWORD,
      })
      .expect(200);
    const token = (login.body as Envelope<{ tokens: { accessToken: string } }>)
      .data.tokens.accessToken;
    const slug = `m15-cache-invalidate-${Date.now()}`;
    const created = await server()
      .post('/api/v1/categories')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'M15 Cache Invalidate', slug })
      .expect(201);
    const id = (created.body as Envelope<{ id: string }>).data.id;
    const after = await server().get('/api/v1/categories').expect(200);
    const slugs = (after.body as Envelope<Array<{ slug: string }>>).data.map(
      (category) => category.slug,
    );
    expect(slugs).toContain(slug);
    await server()
      .delete(`/api/v1/admin/categories/${id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(204);
  });
});
