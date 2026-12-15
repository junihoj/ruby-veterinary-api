import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { gunzipSync } from 'node:zlib';
import { createApp } from '../src/app.factory';
import { PrismaService } from '../src/prisma/prisma.service';
import { OutboxDispatcher } from '../src/shared/integration/outbox-dispatcher';
import { ObjectStoragePort } from '../src/shared/storage/object-storage.port';
import type { ErrorEnvelope } from '../src/shared/cross-cutting/envelope';
import { PrefixedId } from '../src/shared/kernel/domain/prefixed-id';
import type {
  AuthTokensDto,
  AuthUserDto,
} from '../src/modules/identity/application/dto/auth-response.dto';
import type { OrderDto } from '../src/modules/commerce/application/dto/commerce.responses.dto';
import type { SubscriptionDto } from '../src/modules/commerce/application/dto/commerce.responses.dto';
import type {
  ArticleDetailDto,
  ArticleSlugRedirectDto,
} from '../src/modules/publishing/application/dto/publishing.responses.dto';
import { DataExportJob } from '../src/modules/identity/application/jobs/data-export.job';
import { IdentitySessionRetentionJob } from '../src/modules/identity/application/jobs/identity-session-retention.job';
import { IdentityAuthTokenRetentionJob } from '../src/modules/identity/application/jobs/identity-auth-token-retention.job';
import { IdentityExportCleanupJob } from '../src/modules/identity/application/jobs/identity-export-cleanup.job';
import { IdempotencyRetentionJob } from '../src/shared/jobs/idempotency-retention.job';
import { ChatRetentionJob } from '../src/modules/care-messaging/application/jobs/chat-retention.job';
import { IdentityFacadePort } from '../src/modules/identity/application/facades/identity-facade-port';
import { RequestAccountDeletionCommand } from '../src/modules/identity/application/handlers/account-lifecycle.handlers';
import {
  CATALOG_MANAGER_EMAIL,
  CATALOG_MANAGER_PASSWORD,
  VETERINARIAN_EMAIL,
} from '../prisma/seed-credentials';

interface Envelope<T> {
  data: T;
  meta: {
    requestId: string;
    timestamp: string;
    counts?: {
      pending: number;
      confirmed: number;
      unsubscribed: number;
      total: number;
    };
    pagination?: { limit: number; cursor: string | null; hasMore: boolean };
  };
}

process.env.JOBS_ENABLED = 'false';
jest.setTimeout(180_000);

describe('Milestone 14 - publishing completion and identity extras (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  const runId = `${Date.now()}-${Math.floor(Math.random() * 1_000)}`;
  const password = 'm14-password-123';

  let staffToken = '';
  let staffUserId = '';
  let dogCareId = '';
  let rxVariantId = '';
  let chewVariantId = '';
  let chewProductId = '';
  let simpleVariantId = '';
  let simpleProductId = '';
  let vetUserId = '';

  let ipCounter = 1;
  const nextIp = (): string => {
    const n = ipCounter;
    ipCounter += 1;
    return `10.${(n >> 16) & 255}.${(n >> 8) & 255}.${n & 255}`;
  };

  const server = () => request(app.getHttpServer());
  const auth = (token?: string) =>
    token ? { Authorization: `Bearer ${token}` } : {};
  const get = (path: string, token?: string, ip = nextIp()) =>
    server().get(`/api/v1${path}`).set(auth(token)).set('X-Forwarded-For', ip);
  const post = (path: string, token?: string, ip = nextIp()) =>
    server().post(`/api/v1${path}`).set(auth(token)).set('X-Forwarded-For', ip);
  const patch = (path: string, token?: string, ip = nextIp()) =>
    server()
      .patch(`/api/v1${path}`)
      .set(auth(token))
      .set('X-Forwarded-For', ip);
  const del = (path: string, token?: string, ip = nextIp()) =>
    server()
      .delete(`/api/v1${path}`)
      .set(auth(token))
      .set('X-Forwarded-For', ip);

  const errorBody = (res: request.Response) =>
    (res.body as ErrorEnvelope).error;

  const drainOutbox = async (): Promise<void> => {
    const dispatcher = app.get(OutboxDispatcher);
    for (let pass = 0; pass < 100; pass += 1) {
      if ((await dispatcher.dispatchOnce()) === 0) return;
    }
    throw new Error('Outbox did not drain within 100 passes.');
  };

  const latestEvent = async (eventName: string, aggregateId?: string) =>
    prisma.outboxEvent.findFirst({
      where: {
        eventName,
        ...(aggregateId ? { aggregateId } : {}),
      },
      orderBy: { createdAt: 'desc' },
    });

  const tokenFromUrl = (url: string): string => {
    const parsed = new URL(url);
    const token = parsed.searchParams.get('token');
    if (!token) throw new Error(`No token in ${url}`);
    return token;
  };

  const registerClient = async (email: string) => {
    const res = await post('/auth/register')
      .send({ email, password, displayName: 'M14 Client' })
      .expect(201);
    const user = (res.body as Envelope<AuthUserDto>).data;
    return user;
  };

  const loginClient = async (email: string, pw = password) => {
    const res = await post('/auth/login')
      .send({ email, password: pw })
      .expect(200);
    return (res.body as Envelope<AuthTokensDto>).data;
  };

  beforeAll(async () => {
    app = (await createApp()) as INestApplication<App>;
    (
      app.getHttpAdapter().getInstance() as {
        set: (name: string, value: unknown) => void;
      }
    ).set('trust proxy', 1);
    prisma = app.get(PrismaService);

    const [dogCare, rxVariant, chewVariant, simpleVariant, vet] =
      await Promise.all([
        prisma.category.findUnique({ where: { slug: 'dog-care' } }),
        prisma.productVariant.findUnique({ where: { sku: 'SKU-ABX-100' } }),
        prisma.productVariant.findUnique({ where: { sku: 'SKU-WCH-100' } }),
        prisma.productVariant.findUnique({ where: { sku: 'SKU-JCC-S' } }),
        prisma.user.findUnique({ where: { email: VETERINARIAN_EMAIL } }),
      ]);
    if (!dogCare || !rxVariant || !chewVariant || !simpleVariant || !vet) {
      throw new Error(
        'M14 seed fixtures missing - run `pnpm db:seed` against the test DB first.',
      );
    }
    dogCareId = PrefixedId.format('category', dogCare.id);
    rxVariantId = PrefixedId.format('variant', rxVariant.id);
    chewVariantId = PrefixedId.format('variant', chewVariant.id);
    chewProductId = PrefixedId.format('product', chewVariant.productId);
    simpleVariantId = PrefixedId.format('variant', simpleVariant.id);
    simpleProductId = PrefixedId.format('product', simpleVariant.productId);
    vetUserId = vet.id;

    const staffLogin = await post('/auth/login')
      .send({
        email: CATALOG_MANAGER_EMAIL,
        password: CATALOG_MANAGER_PASSWORD,
      })
      .expect(200);
    const staffAuth = (staffLogin.body as Envelope<AuthTokensDto>).data;
    staffToken = staffAuth.tokens.accessToken;
    staffUserId = PrefixedId.tryAnyToUuid(staffAuth.user.id) as string;
  });

  afterAll(async () => {
    await app.close();
  });

  describe('publishing slug history, redirects, deletes, and newsletter admin', () => {
    const oldSlug = `m14-old-${runId}`;
    const newSlug = `m14-new-${runId}`;
    let publishedArticleId = '';

    it('records slug history, serves raw 301 redirects, and prevents cross-article collisions', async () => {
      const created = await post('/articles', staffToken)
        .send({
          title: `M14 Article ${runId}`,
          slug: oldSlug,
          bodyMd: 'Initial body',
          categoryId: dogCareId,
        })
        .expect(201);
      const article = (created.body as Envelope<ArticleDetailDto>).data;
      publishedArticleId = article.id;
      await post(`/articles/${article.id}/publish`, staffToken).expect(200);

      const renamed = await patch(`/articles/${article.id}`, staffToken)
        .send({ slug: newSlug })
        .expect(200);
      expect((renamed.body as Envelope<ArticleDetailDto>).data.slug).toBe(
        newSlug,
      );

      const redirect = await get(`/articles/${oldSlug}`).expect(301);
      expect(redirect.headers.location).toBe(`/api/v1/articles/${newSlug}`);
      expect(redirect.headers['cache-control']).toBe('public, max-age=60');
      expect(redirect.body).toEqual({ canonicalSlug: newSlug });

      const current = await get(`/articles/${newSlug}`).expect(200);
      expect((current.body as Envelope<ArticleDetailDto>).data.slug).toBe(
        newSlug,
      );

      const redirects = await get('/articles/redirects').expect(200);
      expect(redirects.headers['cache-control']).toBe('public, max-age=60');
      const mapping = (
        redirects.body as Envelope<ArticleSlugRedirectDto[]>
      ).data.find((entry) => entry.oldSlug === oldSlug);
      expect(mapping?.canonicalSlug).toBe(newSlug);

      await post('/articles', staffToken)
        .send({
          title: 'Collision attempt',
          slug: oldSlug,
          bodyMd: 'Body',
        })
        .expect(400);

      // Same-owner reclaim removes the self-redirect history row.
      await patch(`/articles/${article.id}`, staffToken)
        .send({ slug: oldSlug })
        .expect(200);
      await get(`/articles/${oldSlug}`).expect(200);
      const history = await prisma.articleSlugHistory.findUnique({
        where: { slug: oldSlug },
      });
      expect(history).toBeNull();
    });

    it('keeps draft historical slugs at 404 and out of redirects listing', async () => {
      const draftOld = `m14-draft-old-${runId}`;
      const draftNew = `m14-draft-new-${runId}`;
      const created = await post('/articles', staffToken)
        .send({
          title: 'Draft history',
          slug: draftOld,
          bodyMd: 'Draft body',
        })
        .expect(201);
      const draft = (created.body as Envelope<ArticleDetailDto>).data;
      await patch(`/articles/${draft.id}`, staffToken)
        .send({ slug: draftNew })
        .expect(200);
      await get(`/articles/${draftOld}`).expect(404);
      const redirects = await get('/articles/redirects').expect(200);
      expect(
        (redirects.body as Envelope<ArticleSlugRedirectDto[]>).data.some(
          (entry) => entry.oldSlug === draftOld,
        ),
      ).toBe(false);
    });

    it('hard-deletes only never-published drafts and audits the delete', async () => {
      const title = `Deletable ${runId}`;
      const created = await post('/articles', staffToken)
        .send({ title, slug: `m14-deletable-${runId}`, bodyMd: 'Body' })
        .expect(201);
      const draft = (created.body as Envelope<ArticleDetailDto>).data;
      const draftUuid = PrefixedId.tryAnyToUuid(draft.id) as string;

      const clientRes = await post('/auth/register')
        .send({
          email: `m14-delete-${runId}@example.com`,
          password,
        })
        .expect(201);
      expect((clientRes.body as Envelope<AuthUserDto>).data.emailVerified).toBe(
        false,
      );
      const clientLogin = await post('/auth/login')
        .send({ email: `m14-delete-${runId}@example.com`, password })
        .expect(200);
      const clientToken = (clientLogin.body as Envelope<AuthTokensDto>).data
        .tokens.accessToken;
      await del(`/admin/articles/${draft.id}`, clientToken).expect(403);

      await del(`/admin/articles/${draft.id}`, staffToken).expect(204);
      expect(
        await prisma.article.findUnique({ where: { id: draftUuid } }),
      ).toBeNull();
      const audit = await prisma.auditLog.findFirst({
        where: {
          action: 'article.delete',
          entityId: draftUuid,
          actorUserId: staffUserId,
        },
      });
      expect(audit).not.toBeNull();

      const publishedDelete = await del(
        `/admin/articles/${publishedArticleId}`,
        staffToken,
      ).expect(409);
      expect(errorBody(publishedDelete).code).toBe('ARTICLE_PUBLISHED');
    });

    it('deletes or reassigns categories and tags with usage-count conflicts and dedupe', async () => {
      const catA = (
        await post('/categories', staffToken)
          .send({ name: `M14 Cat A ${runId}`, slug: `m14-cat-a-${runId}` })
          .expect(201)
      ).body as Envelope<{ id: string }>;
      const catB = (
        await post('/categories', staffToken)
          .send({ name: `M14 Cat B ${runId}`, slug: `m14-cat-b-${runId}` })
          .expect(201)
      ).body as Envelope<{ id: string }>;
      const article = (
        await post('/articles', staffToken)
          .send({
            title: `Category reassign ${runId}`,
            slug: `m14-cat-article-${runId}`,
            bodyMd: 'Body',
            categoryId: catA.data.id,
          })
          .expect(201)
      ).body as Envelope<ArticleDetailDto>;

      const inUse = await del(
        `/admin/categories/${catA.data.id}`,
        staffToken,
      ).expect(409);
      expect(errorBody(inUse).code).toBe('CATEGORY_IN_USE');
      expect(errorBody(inUse).details?.some((d) => d.issue === 'total=1')).toBe(
        true,
      );
      await del(
        `/admin/categories/${catA.data.id}?reassignTo=cat_not-a-uuid`,
        staffToken,
      ).expect(400);
      await del(
        `/admin/categories/${catA.data.id}?reassignTo=${catA.data.id}`,
        staffToken,
      ).expect(400);
      await del(
        `/admin/categories/${catA.data.id}?reassignTo=${catB.data.id}`,
        staffToken,
      ).expect(204);
      const moved = await get(
        `/admin/articles/${article.data.id}`,
        staffToken,
      ).expect(200);
      expect((moved.body as Envelope<ArticleDetailDto>).data.category?.id).toBe(
        catB.data.id,
      );

      const tagA = (
        await post('/tags', staffToken)
          .send({ name: `M14 Tag A ${runId}`, slug: `m14-tag-a-${runId}` })
          .expect(201)
      ).body as Envelope<{ id: string }>;
      const tagB = (
        await post('/tags', staffToken)
          .send({ name: `M14 Tag B ${runId}`, slug: `m14-tag-b-${runId}` })
          .expect(201)
      ).body as Envelope<{ id: string }>;
      const article1 = (
        await post('/articles', staffToken)
          .send({
            title: `Tag dedupe 1 ${runId}`,
            slug: `m14-tag-article-1-${runId}`,
            bodyMd: 'Body',
            tagIds: [tagA.data.id, tagB.data.id],
          })
          .expect(201)
      ).body as Envelope<ArticleDetailDto>;
      const article2 = (
        await post('/articles', staffToken)
          .send({
            title: `Tag dedupe 2 ${runId}`,
            slug: `m14-tag-article-2-${runId}`,
            bodyMd: 'Body',
            tagIds: [tagA.data.id],
          })
          .expect(201)
      ).body as Envelope<ArticleDetailDto>;

      const tagInUse = await del(
        `/admin/tags/${tagA.data.id}`,
        staffToken,
      ).expect(409);
      expect(errorBody(tagInUse).code).toBe('TAG_IN_USE');
      expect(
        errorBody(tagInUse).details?.some((d) => d.issue === 'total=2'),
      ).toBe(true);
      await del(
        `/admin/tags/${tagA.data.id}?reassignTo=${tagB.data.id}`,
        staffToken,
      ).expect(204);
      const after1 = await get(
        `/admin/articles/${article1.data.id}`,
        staffToken,
      ).expect(200);
      expect(
        (after1.body as Envelope<ArticleDetailDto>).data.tags.filter(
          (t) => t.id === tagB.data.id,
        ).length,
      ).toBe(1);
      const after2 = await get(
        `/admin/articles/${article2.data.id}`,
        staffToken,
      ).expect(200);
      expect(
        (after2.body as Envelope<ArticleDetailDto>).data.tags.map((t) => t.id),
      ).toContain(tagB.data.id);
    });

    it('lists and exports newsletter subscribers with counts, CSV safety, and redacted audit', async () => {
      const emailConfirmed = `m14-nls-confirmed-${runId}@example.com`;
      const emailFormula = `m14-nls-formula-${runId}@example.com`;
      const emailUnsub = `m14-nls-unsub-${runId}@example.com`;
      await prisma.newsletterSubscriber.createMany({
        data: [
          {
            email: emailConfirmed,
            status: 'confirmed',
            consentedAt: new Date(),
            confirmedAt: new Date(),
            source: 'footer',
          },
          {
            email: emailFormula,
            status: 'pending',
            consentedAt: new Date(),
            source: '=HYPERLINK("http://evil.example","x")',
          },
          {
            email: emailUnsub,
            status: 'unsubscribed',
            consentedAt: new Date(),
            source: 'article',
          },
        ],
      });

      const list = await get(
        `/admin/newsletter/subscribers?status=confirmed&q=m14-nls-confirmed-${runId}`,
        staffToken,
      ).expect(200);
      expect(list.headers['cache-control']).toBe('no-store');
      const page = list.body as Envelope<Array<{ email: string }>>;
      expect(page.data).toHaveLength(1);
      expect(page.data[0].email).toBe(emailConfirmed);
      expect(page.meta.counts).toMatchObject({
        pending: 0,
        confirmed: 1,
        unsubscribed: 0,
        total: 1,
      });

      const exportRes = await get(
        `/admin/newsletter/subscribers/export?q=${runId}`,
        staffToken,
      )
        .buffer(true)
        .parse((res, cb) => {
          let data = '';
          res.on('data', (chunk: Buffer) => {
            data += chunk.toString('utf8');
          });
          res.on('end', () => cb(null, data));
        })
        .expect(200);
      expect(exportRes.headers['content-type']).toContain(
        'text/csv; charset=utf-8',
      );
      expect(exportRes.headers['content-disposition']).toBe(
        'attachment; filename="newsletter-subscribers.csv"',
      );
      const csv = exportRes.body as string;
      expect(csv.split('\r\n')[0]).toBe(
        'email,status,source,consented_at,confirmed_at,created_at',
      );
      expect(csv).toContain(`'=HYPERLINK(""http://evil.example"",""x"")`);
      expect(csv).toContain(emailUnsub);

      const audit = await prisma.auditLog.findFirst({
        where: {
          action: 'newsletter.subscribers.export',
          actorUserId: staffUserId,
        },
        orderBy: { createdAt: 'desc' },
      });
      expect(audit).not.toBeNull();
      const auditText = JSON.stringify(audit?.afterJson);
      expect(auditText).toContain('rowCount');
      expect(auditText).not.toContain(`m14-nls-${runId}@example.com`);
      expect(auditText).not.toContain(runId);
    });
  });

  describe('identity lifecycle, verification gating, export, deletion, and housekeeping', () => {
    const userEmail = `m14-auth-${runId}@example.com`;
    const unverifiedEmail = `m14-unverified-${runId}@example.com`;
    const deletionEmail = `m14-delete-user-${runId}@example.com`;
    let userToken = '';
    let userRefreshToken = '';
    let userUuid = '';
    let unverifiedToken = '';
    let unverifiedUuid = '';
    let verificationToken = '';
    let resetToken = '';
    let healthObjectKey = '';

    it('registers unverified users with verification token and events, then verifies/resends', async () => {
      const user = await registerClient(userEmail);
      userUuid = PrefixedId.tryAnyToUuid(user.id) as string;
      expect(user.emailVerified).toBe(false);
      const dbUser = await prisma.user.findUniqueOrThrow({
        where: { id: userUuid },
      });
      expect(dbUser.emailVerifiedAt).toBeNull();
      expect(
        await prisma.emailVerificationToken.count({
          where: { userId: userUuid },
        }),
      ).toBe(1);
      expect(await latestEvent('ClientRegistered', userUuid)).not.toBeNull();
      const requested = await latestEvent(
        'EmailVerificationRequested',
        userUuid,
      );
      expect(requested).not.toBeNull();
      verificationToken = tokenFromUrl(
        (requested?.payload as { verificationUrl: string }).verificationUrl,
      );

      const auth = await loginClient(userEmail);
      expect(auth.user.emailVerified).toBe(false);
      userToken = auth.tokens.accessToken;
      userRefreshToken = auth.tokens.refreshToken;

      await drainOutbox();
      const deliveries = await prisma.notificationDelivery.findMany({
        where: { toAddress: userEmail },
      });
      expect(deliveries.map((d) => d.templateId)).toEqual(
        expect.arrayContaining(['account-welcome', 'email-verification']),
      );

      await post('/auth/email/verify').send({ token: 'bad-token' }).expect(400);
      const verified = await post('/auth/email/verify')
        .send({ token: verificationToken })
        .expect(200);
      expect((verified.body as Envelope<{ status: string }>).data).toEqual({
        status: 'verified',
      });
      const afterVerify = await prisma.user.findUniqueOrThrow({
        where: { id: userUuid },
      });
      expect(afterVerify.emailVerifiedAt).not.toBeNull();
      expect(await latestEvent('ClientEmailVerified', userUuid)).not.toBeNull();
      const reused = await post('/auth/email/verify')
        .send({ token: verificationToken })
        .expect(400);
      expect(errorBody(reused).code).toBe('INVALID_TOKEN');

      // Resend is neutral for verified users and issues no new event.
      const beforeEvents = await prisma.outboxEvent.count({
        where: {
          eventName: 'EmailVerificationRequested',
          aggregateId: userUuid,
        },
      });
      const resendVerified = await post('/auth/email/resend', userToken).expect(
        202,
      );
      expect(
        (resendVerified.body as Envelope<{ status: string }>).data,
      ).toEqual({ status: 'accepted' });
      expect(
        await prisma.outboxEvent.count({
          where: {
            eventName: 'EmailVerificationRequested',
            aggregateId: userUuid,
          },
        }),
      ).toBe(beforeEvents);

      const me = await get('/auth/me', userToken).expect(200);
      expect((me.body as Envelope<AuthUserDto>).data.emailVerified).toBe(true);
    });

    it('handles neutral forgot, resend replacement, single-use reset, and session/version invalidation', async () => {
      await post('/auth/password/forgot')
        .send({ email: 'not-an-email' })
        .expect(400);

      const unknown = await post('/auth/password/forgot')
        .send({ email: `m14-unknown-${runId}@example.com` })
        .expect(202);
      expect((unknown.body as Envelope<{ status: string }>).data).toEqual({
        status: 'accepted',
      });

      await drainOutbox();
      const forgot = await post('/auth/password/forgot')
        .send({ email: userEmail })
        .expect(202);
      expect(forgot.headers['cache-control']).toBe('no-store');
      const resetEvent = await latestEvent('PasswordResetRequested', userUuid);
      expect(resetEvent).not.toBeNull();
      resetToken = tokenFromUrl(
        (resetEvent?.payload as { resetUrl: string }).resetUrl,
      );
      expect(
        await prisma.passwordResetToken.count({ where: { userId: userUuid } }),
      ).toBe(1);
      const stored = await prisma.passwordResetToken.findFirstOrThrow({
        where: { userId: userUuid },
      });
      expect(stored.tokenHash).not.toBe(resetToken);

      await drainOutbox();
      expect(
        await prisma.notificationDelivery.count({
          where: { toAddress: userEmail, templateId: 'password-reset' },
        }),
      ).toBe(1);

      const badReset = await post('/auth/password/reset')
        .send({
          token: `${resetToken}tampered`,
          newPassword: 'new-password-123',
        })
        .expect(400);
      expect(errorBody(badReset).code).toBe('INVALID_TOKEN');

      // Wrong-purpose token rejected.
      const secondEmail = `m14-purpose-${runId}@example.com`;
      const secondUser = await registerClient(secondEmail);
      const secondUuid = PrefixedId.tryAnyToUuid(secondUser.id) as string;
      const secondRequested = await latestEvent(
        'EmailVerificationRequested',
        secondUuid,
      );
      const verifyPurposeToken = tokenFromUrl(
        (secondRequested?.payload as { verificationUrl: string })
          .verificationUrl,
      );
      await post('/auth/password/reset')
        .send({ token: verifyPurposeToken, newPassword: 'new-password-123' })
        .expect(400);

      // Resend replaces outstanding verification tokens for unverified users.
      const secondAuth = await loginClient(secondEmail);
      await post('/auth/email/resend', secondAuth.tokens.accessToken).expect(
        202,
      );
      const secondTokens = await prisma.emailVerificationToken.findMany({
        where: { userId: secondUuid },
        orderBy: { createdAt: 'asc' },
      });
      expect(secondTokens).toHaveLength(2);
      expect(secondTokens[0].usedAt).not.toBeNull();
      expect(secondTokens[1].usedAt).toBeNull();

      const reset = await post('/auth/password/reset')
        .send({ token: resetToken, newPassword: 'new-password-123' })
        .expect(204);
      expect(reset.headers['cache-control']).toBe('no-store');
      const updated = await prisma.user.findUniqueOrThrow({
        where: { id: userUuid },
      });
      expect(updated.tokenVersion).toBe(1);
      const liveSessions = await prisma.session.count({
        where: { userId: userUuid, revokedAt: null },
      });
      expect(liveSessions).toBe(0);
      expect(await latestEvent('PasswordChanged', userUuid)).not.toBeNull();

      // Old access token is rejected immediately via token-version store.
      const staleMe = await get('/auth/me', userToken).expect(401);
      expect(errorBody(staleMe).code).toBe('INVALID_CREDENTIALS');
      const staleRefresh = await post('/auth/refresh')
        .send({ refreshToken: userRefreshToken })
        .expect(401);
      expect(errorBody(staleRefresh).code).toBe('INVALID_CREDENTIALS');

      await drainOutbox();
      expect(
        await prisma.notificationDelivery.count({
          where: { toAddress: userEmail, templateId: 'password-changed' },
        }),
      ).toBe(1);

      await post('/auth/password/reset')
        .send({ token: resetToken, newPassword: 'another-password-123' })
        .expect(400);

      const oldLogin = await post('/auth/login')
        .send({ email: userEmail, password })
        .expect(401);
      expect(errorBody(oldLogin).code).toBe('INVALID_CREDENTIALS');
      const fresh = await loginClient(userEmail, 'new-password-123');
      userToken = fresh.tokens.accessToken;
      userRefreshToken = fresh.tokens.refreshToken;
    });

    it('gates unverified Rx checkout and subscriptions, then allows after verification', async () => {
      const unverified = await registerClient(unverifiedEmail);
      unverifiedUuid = PrefixedId.tryAnyToUuid(unverified.id) as string;
      const auth = await loginClient(unverifiedEmail);
      unverifiedToken = auth.tokens.accessToken;

      const client = await prisma.client.create({
        data: {
          userId: unverifiedUuid,
          displayName: 'Unverified Owner',
          email: unverifiedEmail,
          phone: '+442079999001',
          source: 'intake',
          status: 'active',
        },
      });
      const pet = await prisma.pet.create({
        data: {
          clientId: client.id,
          name: 'Scout',
          species: 'dog',
          status: 'active',
        },
      });
      await prisma.primaryVeterinarianLink.create({
        data: {
          petId: pet.id,
          veterinarianUserId: vetUserId,
          effectiveFrom: new Date('2026-01-01'),
          effectiveTo: null,
        },
      });
      const petId = PrefixedId.format('pet', pet.id);

      await post('/cart/items', unverifiedToken)
        .send({ variantId: rxVariantId, quantity: 1, petId })
        .expect(201);
      const gatedCheckout = await post('/checkout', unverifiedToken)
        .send({
          fulfilmentMethod: 'ship',
          shippingAddress: {
            line1: '1 Ruby Lane',
            city: 'London',
            postalCode: 'SW1A 1AA',
            country: 'GB',
          },
        })
        .expect(422);
      expect(errorBody(gatedCheckout).code).toBe('EMAIL_VERIFICATION_REQUIRED');
      expect(
        await prisma.order.count({ where: { userId: unverifiedUuid } }),
      ).toBe(0);

      // Non-Rx checkout remains allowed for unverified accounts.
      await del('/cart', unverifiedToken).expect(204);
      await post('/cart/items', unverifiedToken)
        .send({ variantId: simpleVariantId, quantity: 1 })
        .expect(201);
      const nonRx = await post('/checkout', unverifiedToken)
        .send({ fulfilmentMethod: 'pickup' })
        .expect(201);
      expect((nonRx.body as Envelope<OrderDto>).data.status).toBe(
        'pending_payment',
      );

      const gatedSub = await post('/subscriptions', unverifiedToken)
        .send({ variantId: chewVariantId, frequency: 'monthly' })
        .expect(422);
      expect(errorBody(gatedSub).code).toBe('EMAIL_VERIFICATION_REQUIRED');
      expect(
        await prisma.subscription.count({ where: { userId: unverifiedUuid } }),
      ).toBe(0);

      const verifyEvent = await latestEvent(
        'EmailVerificationRequested',
        unverifiedUuid,
      );
      const token = tokenFromUrl(
        (verifyEvent?.payload as { verificationUrl: string }).verificationUrl,
      );
      await post('/auth/email/verify').send({ token }).expect(200);

      const sub = await post('/subscriptions', unverifiedToken)
        .send({ variantId: chewVariantId, frequency: 'monthly' })
        .expect(201);
      expect((sub.body as Envelope<SubscriptionDto>).data.status).toBe(
        'active',
      );

      await del('/cart', unverifiedToken).expect(204);
      await post('/cart/items', unverifiedToken)
        .send({ variantId: rxVariantId, quantity: 1, petId })
        .expect(201);
      const rxOrder = await post('/checkout', unverifiedToken)
        .send({
          fulfilmentMethod: 'ship',
          shippingAddress: {
            line1: '1 Ruby Lane',
            city: 'London',
            postalCode: 'SW1A 1AA',
            country: 'GB',
          },
        })
        .expect(201);
      expect((rxOrder.body as Envelope<OrderDto>).data.status).toBe(
        'awaiting_prescription',
      );
    });

    it('queues, processes, delivers, and cleans up an account data export', async () => {
      const queued = await get('/auth/me/data-export', userToken).expect(202);
      expect((queued.body as Envelope<{ status: string }>).data).toEqual({
        status: 'queued',
      });
      const again = await get('/auth/me/data-export', userToken).expect(202);
      expect((again.body as Envelope<{ status: string }>).data).toEqual({
        status: 'queued',
      });
      const rows = await prisma.dataExportRequest.findMany({
        where: { userId: userUuid },
      });
      expect(rows).toHaveLength(1);
      expect(rows[0].status).toBe('queued');

      const job = app.get(DataExportJob);
      await job.process(rows[0].id, userUuid);
      const completed = await prisma.dataExportRequest.findUniqueOrThrow({
        where: { id: rows[0].id },
      });
      expect(completed.status).toBe('completed');
      expect(completed.objectKey).toBe(`exports/${userUuid}/${rows[0].id}`);
      expect(completed.expiresAt).not.toBeNull();

      const exportEvent = await latestEvent('DataExportReady');
      expect(exportEvent).not.toBeNull();
      const payload = exportEvent?.payload as {
        userId: string;
        downloadUrl: string;
        expiresAt: string;
      };
      expect(payload.userId).toBe(PrefixedId.format('user', userUuid));
      expect(payload.downloadUrl).toContain('X-Amz-Signature');
      expect(new Date(payload.expiresAt).getTime()).toBeGreaterThan(Date.now());

      const storage = app.get(ObjectStoragePort);
      const archive = await storage.getObject(completed.objectKey as string);
      const parsed = JSON.parse(gunzipSync(archive).toString('utf8')) as Record<
        string,
        unknown
      >;
      expect(parsed.identity).toMatchObject({ email: userEmail });
      expect(parsed).toHaveProperty('clientRecords');
      expect(parsed).toHaveProperty('careCoordination');
      expect(parsed).toHaveProperty('commerce');
      expect(parsed).toHaveProperty('pharmacy');
      expect(parsed).toHaveProperty('careMessaging');
      expect(parsed).toHaveProperty('publishing');
      const text = JSON.stringify(parsed);
      expect(text).not.toContain('passwordHash');
      expect(text).not.toContain('tokenHash');
      expect(text).not.toContain('refreshToken');

      await drainOutbox();
      expect(
        await prisma.notificationDelivery.count({
          where: { toAddress: userEmail, templateId: 'data-export-ready' },
        }),
      ).toBe(1);

      const cleanup = app.get(IdentityExportCleanupJob);
      const afterExpiry = new Date(
        (completed.expiresAt as Date).getTime() + 1000,
      );
      await cleanup.purge(afterExpiry);
      const cleaned = await prisma.dataExportRequest.findUniqueOrThrow({
        where: { id: rows[0].id },
      });
      expect(cleaned.objectKey).toBeNull();
      expect(await storage.exists(completed.objectKey as string)).toBe(false);

      // Failure path records safe text only.
      const failing = await prisma.dataExportRequest.create({
        data: { userId: userUuid, status: 'queued' },
      });
      await job.process(failing.id, '00000000-0000-4000-8000-000000000000');
      const failed = await prisma.dataExportRequest.findUniqueOrThrow({
        where: { id: failing.id },
      });
      expect(failed.status).toBe('failed');
      expect(failed.error).toBe(
        'Export generation failed. Please request a new export.',
      );
    });

    it('disables the account immediately, applies retention-aware deletion consumers, and stays idempotent', async () => {
      const user = await registerClient(deletionEmail);
      const userId = PrefixedId.tryAnyToUuid(user.id) as string;
      const auth = await loginClient(deletionEmail);
      const token = auth.tokens.accessToken;
      await prisma.user.update({
        where: { id: userId },
        data: { emailVerifiedAt: new Date() },
      });

      await prisma.newsletterSubscriber.create({
        data: {
          email: deletionEmail,
          status: 'confirmed',
          consentedAt: new Date(),
          confirmedAt: new Date(),
          source: 'footer',
        },
      });
      const client = await prisma.client.create({
        data: {
          userId,
          displayName: 'Delete Me',
          email: deletionEmail,
          phone: '+442079999002',
          source: 'intake',
          status: 'active',
        },
      });
      const pet = await prisma.pet.create({
        data: { clientId: client.id, name: 'Pixel', species: 'cat' },
      });
      healthObjectKey = `m14-test-health-${runId}`;
      const storage = app.get(ObjectStoragePort);
      await storage.putObject(
        healthObjectKey,
        Buffer.from('scan'),
        'application/pdf',
      );
      const history = await prisma.medicalHistoryRecord.create({
        data: {
          petId: pet.id,
          title: 'Old scan',
          objectKey: healthObjectKey,
          mimeType: 'application/pdf',
          byteSize: 4,
          source: 'owner_upload',
        },
      });
      const appointment = await prisma.appointmentRequest.create({
        data: {
          userId,
          contactName: 'Delete Me',
          contactPhone: '+442079999002',
          contactEmail: deletionEmail,
          petName: 'Pixel',
          reason: 'Checkup',
          status: 'received',
        },
      });
      const conversation = await prisma.conversation.create({
        data: {
          channel: 'web_chat',
          contactIdentity: `m14-chat-${runId}`,
          userId,
          status: 'closed',
          lastInboundAt: new Date(),
        },
      });
      await prisma.inboxMessage.createMany({
        data: [
          {
            conversationId: conversation.id,
            direction: 'inbound',
            senderType: 'owner',
            bodyText: 'client visible',
            visibility: 'client',
            dedupeKey: `m14-chat-client-${runId}`,
          },
          {
            conversationId: conversation.id,
            direction: 'outbound',
            senderType: 'staff',
            bodyText: 'internal note',
            visibility: 'internal',
            dedupeKey: `m14-chat-internal-${runId}`,
          },
        ],
      });
      const subscription = await prisma.subscription.create({
        data: {
          userId,
          productId: PrefixedId.tryAnyToUuid(chewProductId) as string,
          variantId: PrefixedId.tryAnyToUuid(chewVariantId) as string,
          frequency: 'monthly',
          status: 'active',
          nextOrderAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        },
      });
      await post('/cart/items', token)
        .send({ variantId: simpleVariantId, quantity: 1 })
        .expect(201);
      const orderRes = await post('/checkout', token)
        .send({ fulfilmentMethod: 'pickup' })
        .expect(201);
      const order = (orderRes.body as Envelope<OrderDto>).data;
      const orderUuid = PrefixedId.tryAnyToUuid(order.id) as string;
      const orderItem = await prisma.orderItem.findFirstOrThrow({
        where: { orderId: orderUuid },
      });
      const grant = await prisma.productDownloadGrant.create({
        data: {
          orderItemId: orderItem.id,
          productId: PrefixedId.tryAnyToUuid(simpleProductId) as string,
        },
      });

      await drainOutbox();
      const deletion = await post('/auth/me/deletion-request', token).expect(
        202,
      );
      expect((deletion.body as Envelope<{ status: string }>).data).toEqual({
        status: 'requested',
      });
      const disabled = await prisma.user.findUniqueOrThrow({
        where: { id: userId },
      });
      expect(disabled.status).toBe('deleted');
      expect(disabled.deletedAt).not.toBeNull();
      expect(disabled.passwordHash).toBeNull();
      expect(disabled.displayName).toBeNull();
      expect(disabled.phone).toBeNull();
      expect(disabled.email).toBe(deletionEmail);
      expect(disabled.tokenVersion).toBe(1);
      expect(
        await prisma.session.count({ where: { userId, revokedAt: null } }),
      ).toBe(0);
      expect(await prisma.deletionRequest.count({ where: { userId } })).toBe(1);
      const event = await latestEvent('AccountDeletionRequested', userId);
      expect(event).not.toBeNull();

      // Idempotent second command does not duplicate rows/events.
      const identity = app.get(IdentityFacadePort);
      await identity.requestAccountDeletion(
        new RequestAccountDeletionCommand(userId),
      );
      expect(await prisma.deletionRequest.count({ where: { userId } })).toBe(1);
      expect(
        await prisma.outboxEvent.count({
          where: { eventName: 'AccountDeletionRequested', aggregateId: userId },
        }),
      ).toBe(1);

      // Login/refresh are dead immediately.
      await post('/auth/login')
        .send({ email: deletionEmail, password })
        .expect(401);
      await post('/auth/refresh')
        .send({ refreshToken: auth.tokens.refreshToken })
        .expect(401);

      await drainOutbox();
      const subscriber = await prisma.newsletterSubscriber.findUniqueOrThrow({
        where: { email: deletionEmail },
      });
      expect(subscriber.status).toBe('unsubscribed');
      const cancelled = await prisma.subscription.findUniqueOrThrow({
        where: { id: subscription.id },
      });
      expect(cancelled.status).toBe('cancelled');
      expect(cancelled.cancelReason).toBe('Account deletion requested.');
      const revokedGrant = await prisma.productDownloadGrant.findUniqueOrThrow({
        where: { id: grant.id },
      });
      expect(revokedGrant.revokedAt).not.toBeNull();
      expect(
        await prisma.order.findUnique({ where: { id: orderUuid } }),
      ).not.toBeNull();

      const anonClient = await prisma.client.findUniqueOrThrow({
        where: { id: client.id },
      });
      expect(anonClient.status).toBe('deleted');
      expect(anonClient.displayName).toBe('Deleted user');
      expect(anonClient.email).toBeNull();
      expect(anonClient.phone).toBe('redacted');
      const pseudonymousPet = await prisma.pet.findUniqueOrThrow({
        where: { id: pet.id },
      });
      expect(pseudonymousPet.clientId).toBe(client.id);
      const anonHistory = await prisma.medicalHistoryRecord.findUniqueOrThrow({
        where: { id: history.id },
      });
      expect(anonHistory.objectKey).toBe(`deleted/${history.id}`);
      expect(await storage.exists(healthObjectKey)).toBe(false);

      const redactedAppointment =
        await prisma.appointmentRequest.findUniqueOrThrow({
          where: { id: appointment.id },
        });
      expect(redactedAppointment.contactName).toBe('Deleted user');
      expect(redactedAppointment.contactPhone).toBe('redacted');

      expect(
        await prisma.conversation.findUnique({
          where: { id: conversation.id },
        }),
      ).toBeNull();
      expect(
        await prisma.inboxMessage.count({
          where: { conversationId: conversation.id },
        }),
      ).toBe(0);
    });

    it('purges expired sessions, auth tokens, exports, idempotency keys, and old chat data while preserving fresh/active rows', async () => {
      const now = new Date();
      const past = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000);
      const future = new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000);
      const old = new Date(now.getTime() - 40 * 24 * 60 * 60 * 1000);

      const sessionExpired = await prisma.session.create({
        data: {
          userId: userUuid,
          refreshTokenHash: `m14-expired-${runId}`,
          expiresAt: past,
        },
      });
      const sessionFresh = await prisma.session.create({
        data: {
          userId: userUuid,
          refreshTokenHash: `m14-fresh-${runId}`,
          expiresAt: future,
        },
      });
      const sessionsJob = app.get(IdentitySessionRetentionJob);
      await sessionsJob.purge(now);
      expect(
        await prisma.session.findUnique({ where: { id: sessionExpired.id } }),
      ).toBeNull();
      expect(
        await prisma.session.findUnique({ where: { id: sessionFresh.id } }),
      ).not.toBeNull();

      const resetExpired = await prisma.passwordResetToken.create({
        data: {
          userId: userUuid,
          tokenHash: `m14-reset-expired-${runId}`,
          jti: randomUUID(),
          expiresAt: past,
        },
      });
      const resetFresh = await prisma.passwordResetToken.create({
        data: {
          userId: userUuid,
          tokenHash: `m14-reset-fresh-${runId}`,
          jti: randomUUID(),
          expiresAt: future,
        },
      });
      const verifyExpired = await prisma.emailVerificationToken.create({
        data: {
          userId: userUuid,
          tokenHash: `m14-verify-expired-${runId}`,
          jti: randomUUID(),
          expiresAt: past,
        },
      });
      const tokensJob = app.get(IdentityAuthTokenRetentionJob);
      await tokensJob.purge(now);
      expect(
        await prisma.passwordResetToken.findUnique({
          where: { id: resetExpired.id },
        }),
      ).toBeNull();
      expect(
        await prisma.passwordResetToken.findUnique({
          where: { id: resetFresh.id },
        }),
      ).not.toBeNull();
      expect(
        await prisma.emailVerificationToken.findUnique({
          where: { id: verifyExpired.id },
        }),
      ).toBeNull();

      const exportExpired = await prisma.dataExportRequest.create({
        data: {
          userId: userUuid,
          status: 'completed',
          objectKey: `exports/${userUuid}/expired-${runId}`,
          requestedAt: past,
          completedAt: past,
          expiresAt: past,
        },
      });
      const exportFresh = await prisma.dataExportRequest.create({
        data: {
          userId: userUuid,
          status: 'completed',
          objectKey: `exports/${userUuid}/fresh-${runId}`,
          requestedAt: now,
          completedAt: now,
          expiresAt: future,
        },
      });
      const cleanupJob = app.get(IdentityExportCleanupJob);
      await cleanupJob.purge(now);
      const cleanedExport = await prisma.dataExportRequest.findUniqueOrThrow({
        where: { id: exportExpired.id },
      });
      expect(cleanedExport.objectKey).toBeNull();
      const freshExport = await prisma.dataExportRequest.findUniqueOrThrow({
        where: { id: exportFresh.id },
      });
      expect(freshExport.objectKey).toContain('fresh');

      const idemOld = await prisma.idempotencyKey.create({
        data: {
          scope: `m14-old-${runId}`,
          key: 'k1',
          requestHash: 'h',
          responseStatus: 200,
          createdAt: old,
        },
      });
      const idemFresh = await prisma.idempotencyKey.create({
        data: {
          scope: `m14-fresh-${runId}`,
          key: 'k2',
          requestHash: 'h',
          responseStatus: 200,
          createdAt: now,
        },
      });
      const idemJob = app.get(IdempotencyRetentionJob);
      await idemJob.purge();
      expect(
        await prisma.idempotencyKey.findUnique({ where: { id: idemOld.id } }),
      ).toBeNull();
      expect(
        await prisma.idempotencyKey.findUnique({ where: { id: idemFresh.id } }),
      ).not.toBeNull();

      const oldClosed = await prisma.conversation.create({
        data: {
          channel: 'web_chat',
          contactIdentity: `m14-old-closed-${runId}`,
          status: 'closed',
          lastInboundAt: old,
          createdAt: old,
          updatedAt: old,
        },
      });
      const oldMessage = await prisma.inboxMessage.create({
        data: {
          conversationId: oldClosed.id,
          direction: 'inbound',
          senderType: 'owner',
          bodyText: 'old message',
          dedupeKey: `m14-old-msg-${runId}`,
        },
      });
      const oldSession = await prisma.chatSession.create({
        data: {
          tokenHash: `m14-old-chat-${runId}`,
          clientType: 'web',
          conversationId: oldClosed.id,
          status: 'expired',
          expiresAt: past,
        },
      });
      const oldThread = await prisma.providerThread.create({
        data: {
          conversationId: oldClosed.id,
          provider: 'telegram',
          providerThreadId: `m14-thread-${runId}`,
        },
      });
      const freshConv = await prisma.conversation.create({
        data: {
          channel: 'web_chat',
          contactIdentity: `m14-fresh-conv-${runId}`,
          status: 'closed',
          lastInboundAt: now,
          createdAt: now,
          updatedAt: now,
        },
      });
      const activeSessionConv = await prisma.conversation.create({
        data: {
          channel: 'web_chat',
          contactIdentity: `m14-active-conv-${runId}`,
          status: 'closed',
          lastInboundAt: old,
          createdAt: old,
          updatedAt: old,
        },
      });
      const activeChatSession = await prisma.chatSession.create({
        data: {
          tokenHash: `m14-active-chat-${runId}`,
          clientType: 'web',
          conversationId: activeSessionConv.id,
          status: 'active',
          expiresAt: future,
        },
      });
      const openHandoffConv = await prisma.conversation.create({
        data: {
          channel: 'telegram',
          contactIdentity: `m14-open-handoff-${runId}`,
          status: 'awaiting_handover',
          lastInboundAt: old,
          createdAt: old,
          updatedAt: old,
        },
      });
      const openHandoff = await prisma.handoffSession.create({
        data: {
          conversationId: openHandoffConv.id,
          requestedReason: 'owner_request',
          requestedAt: old,
          status: 'requested',
        },
      });

      const chatJob = app.get(ChatRetentionJob);
      await chatJob.purge(now);
      expect(
        await prisma.conversation.findUnique({ where: { id: oldClosed.id } }),
      ).toBeNull();
      expect(
        await prisma.inboxMessage.findUnique({ where: { id: oldMessage.id } }),
      ).toBeNull();
      expect(
        await prisma.chatSession.findUnique({ where: { id: oldSession.id } }),
      ).toBeNull();
      expect(
        await prisma.providerThread.findUnique({ where: { id: oldThread.id } }),
      ).toBeNull();
      expect(
        await prisma.conversation.findUnique({ where: { id: freshConv.id } }),
      ).not.toBeNull();
      expect(
        await prisma.conversation.findUnique({
          where: { id: activeSessionConv.id },
        }),
      ).not.toBeNull();
      expect(
        await prisma.chatSession.findUnique({
          where: { id: activeChatSession.id },
        }),
      ).not.toBeNull();
      expect(
        await prisma.conversation.findUnique({
          where: { id: openHandoffConv.id },
        }),
      ).not.toBeNull();
      expect(
        await prisma.handoffSession.findUnique({
          where: { id: openHandoff.id },
        }),
      ).not.toBeNull();
    });

    it('returns 429 RATE_LIMITED with Retry-After on auth throttle overflow', async () => {
      const fixedIp = `10.250.250.${Math.floor(Math.random() * 200) + 1}`;
      let limitedCode = '';
      let sawRetryAfter = false;
      for (let i = 0; i < 12 && limitedCode === ''; i += 1) {
        const res = await post(
          '/auth/password/forgot',
          undefined,
          fixedIp,
        ).send({
          email: `m14-ratelimit-${runId}-${i}@example.com`,
        });
        if (res.status === 429) {
          limitedCode = errorBody(res).code;
          sawRetryAfter = res.headers['retry-after'] !== undefined;
        } else {
          expect(res.status).toBe(202);
        }
      }
      expect(limitedCode).toBe('RATE_LIMITED');
      expect(sawRetryAfter).toBe(true);
    });
  });
});
