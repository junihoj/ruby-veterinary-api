import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { createApp } from '../src/app.factory';
import { PrismaService } from '../src/prisma/prisma.service';
import type { AuthTokensDto } from '../src/modules/identity/application/dto/auth-response.dto';
import type { AdminServiceDto } from '../src/modules/clinic-content/application/dto/clinic-content.dto';
import type { ArticleDetailDto } from '../src/modules/publishing/application/dto/publishing.responses.dto';
import type { ProductMediaDto } from '../src/modules/commerce/application/dto/commerce.responses.dto';
import type { ErrorEnvelope } from '../src/shared/cross-cutting/envelope';
import { PrefixedId } from '../src/shared/kernel/domain/prefixed-id';
import {
  CATALOG_MANAGER_EMAIL,
  CATALOG_MANAGER_PASSWORD,
} from '../prisma/seed-credentials';

interface Envelope<T> {
  data: T;
  meta: { requestId: string; timestamp: string };
}

const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

jest.setTimeout(180_000);

describe('Owner-local media uploads (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let token = '';
  const runId = `${Date.now()}-${Math.floor(Math.random() * 1_000)}`;
  let productId = '';
  let categoryId = '';
  let serviceId: string | null = null;
  let profileUserId: string | null = null;
  let profileId: string | null = null;
  let articleId: string | null = null;

  const server = () => request(app.getHttpServer());
  const auth = () => ({ Authorization: `Bearer ${token}` });
  const get = (path: string) => server().get(`/api/v1${path}`).set(auth());
  const post = (path: string) => server().post(`/api/v1${path}`).set(auth());
  const patch = (path: string) => server().patch(`/api/v1${path}`).set(auth());
  const del = (path: string) => server().delete(`/api/v1${path}`).set(auth());

  const uploadTo = async (
    uploadUrl: string,
    mimeType = 'image/png',
  ): Promise<void> => {
    const res = await fetch(uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': mimeType },
      body: Buffer.from(PNG_BASE64, 'base64'),
    });
    expect(res.ok).toBe(true);
  };

  beforeAll(async () => {
    app = (await createApp()) as INestApplication<App>;
    prisma = app.get(PrismaService);
    const product = await prisma.product.findFirst({
      where: { published: true },
    });
    const category = await prisma.category.findFirst();
    if (!product || !category) {
      throw new Error('Seed fixtures missing — run `pnpm db:seed`.');
    }
    productId = PrefixedId.format('product', product.id);
    categoryId = PrefixedId.format('category', category.id);

    const login = await post('/auth/login')
      .send({
        email: CATALOG_MANAGER_EMAIL,
        password: CATALOG_MANAGER_PASSWORD,
      })
      .expect(200);
    token = (login.body as Envelope<AuthTokensDto>).data.tokens.accessToken;
  });

  afterAll(async () => {
    if (articleId) {
      await prisma.articleImage.deleteMany({ where: { articleId } });
      await prisma.article.deleteMany({ where: { id: articleId } });
    }
    if (serviceId) {
      await prisma.service.deleteMany({ where: { id: serviceId } });
    }
    if (profileId) {
      await prisma.staffProfile.deleteMany({ where: { id: profileId } });
    }
    if (profileUserId) {
      await prisma.staffInvitation.deleteMany({
        where: { userId: profileUserId },
      });
      await prisma.staffProfile.deleteMany({
        where: { userId: profileUserId },
      });
      await prisma.staffMembership.deleteMany({
        where: { userId: profileUserId },
      });
      await prisma.userRole.deleteMany({ where: { userId: profileUserId } });
      await prisma.user.deleteMany({ where: { id: profileUserId } });
    }
    await app.close();
  });

  it('requests, uploads, confirms, and removes product media', async () => {
    const request = await post(
      `/admin/products/${productId}/media/request-upload`,
    )
      .send({
        fileName: 'product.png',
        mimeType: 'image/png',
        byteSize: 68,
        altText: 'Product photo',
        isPrimary: false,
      })
      .expect(201);
    const ticket = (
      request.body as Envelope<{
        id: string;
        objectKey: string;
        uploadUrl: string;
      }>
    ).data;
    await uploadTo(ticket.uploadUrl);

    const confirm = await post(
      `/admin/products/${productId}/media/${ticket.id}/confirm`,
    ).expect(200);
    const media = (confirm.body as Envelope<ProductMediaDto>).data;
    expect(media.status).toBe('ready');

    await del(`/admin/products/${productId}/media/${ticket.id}`).expect(204);
    await get(`/media/${ticket.id}`).expect(404);
  });

  it('requests, uploads, and confirms a service image', async () => {
    const slug = `m13-media-service-${runId}`;
    const create = await post('/admin/services')
      .send({
        name: `Media service ${runId}`,
        slug,
        summary: 'Media service',
        category: 'consultation',
      })
      .expect(201);
    const service = (create.body as Envelope<AdminServiceDto>).data;
    serviceId = PrefixedId.tryAnyToUuid(service.id);

    const request = await post(
      `/admin/services/${service.id}/image/request-upload`,
    )
      .send({
        fileName: 'service.png',
        mimeType: 'image/png',
        byteSize: 68,
        decorative: true,
      })
      .expect(201);
    const ticket = (request.body as Envelope<{ uploadUrl: string }>).data;
    await uploadTo(ticket.uploadUrl);

    const confirm = await post(
      `/admin/services/${service.id}/image/confirm`,
    ).expect(200);
    const updated = (confirm.body as Envelope<AdminServiceDto>).data;
    expect(updated.imageStatus).toBe('ready');
    expect(updated.image?.decorative).toBe(true);
  });

  it('requests, uploads, and confirms a staff photo', async () => {
    const email = `media-staff-${runId}@example.com`;
    const invite = await post('/admin/staff-accounts')
      .send({ email, roles: ['receptionist'] })
      .expect(201);
    const userId = (invite.body as Envelope<{ userId: string }>).data.userId;
    profileUserId = PrefixedId.tryAnyToUuid(userId);

    const create = await post('/admin/staff-profiles')
      .send({
        userId,
        displayName: `Media Staff ${runId}`,
        title: 'Receptionist',
      })
      .expect(201);
    const profile = (create.body as Envelope<{ id: string }>).data;
    profileId = PrefixedId.tryAnyToUuid(profile.id);

    const request = await post(
      `/admin/staff-profiles/${profile.id}/photo/request-upload`,
    )
      .send({
        fileName: 'staff.png',
        mimeType: 'image/png',
        byteSize: 68,
        altText: 'Staff portrait',
      })
      .expect(201);
    const ticket = (request.body as Envelope<{ uploadUrl: string }>).data;
    await uploadTo(ticket.uploadUrl);

    const confirm = await post(
      `/admin/staff-profiles/${profile.id}/photo/confirm`,
    ).expect(200);
    const updated = (confirm.body as Envelope<{ photoStatus: string | null }>)
      .data;
    expect(updated.photoStatus).toBe('ready');
  });

  it('enforces article image alt text on publish', async () => {
    const slug = `m13-media-article-${runId}`;
    const create = await post('/articles')
      .send({
        title: `Media article ${runId}`,
        slug,
        bodyMd: 'Body copy.',
        categoryId,
      })
      .expect(201);
    const article = (create.body as Envelope<ArticleDetailDto>).data;
    articleId = PrefixedId.tryAnyToUuid(article.id);

    const request = await post(
      `/admin/articles/${article.id}/images/request-upload`,
    )
      .send({
        fileName: 'article.png',
        mimeType: 'image/png',
        byteSize: 68,
        role: 'cover',
        decorative: false,
      })
      .expect(201);
    const ticket = (request.body as Envelope<{ id: string; uploadUrl: string }>)
      .data;
    await uploadTo(ticket.uploadUrl);
    await post(
      `/admin/articles/${article.id}/images/${ticket.id}/confirm`,
    ).expect(200);

    const blocked = await post(`/articles/${article.id}/publish`)
      .send({})
      .expect(422);
    expect((blocked.body as ErrorEnvelope).error.code).toBe(
      'MEDIA_ALT_TEXT_REQUIRED',
    );

    await patch(`/admin/articles/${article.id}/images/${ticket.id}`)
      .send({ altText: 'A dog resting after a check-up' })
      .expect(200);
    const published = await post(`/articles/${article.id}/publish`)
      .send({})
      .expect(200);
    const detail = (published.body as Envelope<ArticleDetailDto>).data;
    expect(detail.images.length).toBe(1);
    expect(detail.images[0].url).toBeTruthy();

    await del(`/admin/articles/${article.id}/images/${ticket.id}`).expect(204);
  });
});
