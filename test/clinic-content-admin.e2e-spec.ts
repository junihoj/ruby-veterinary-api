import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { createApp } from '../src/app.factory';
import { PrismaService } from '../src/prisma/prisma.service';
import type { AuthTokensDto } from '../src/modules/identity/application/dto/auth-response.dto';
import type {
  AdminDocumentDto,
  AdminServiceDto,
  AdminStaffProfileDto,
  ClinicContactDto,
  ClinicHoursDto,
} from '../src/modules/clinic-content/application/dto/clinic-content.dto';
import type { ErrorEnvelope } from '../src/shared/cross-cutting/envelope';
import { PrefixedId } from '../src/shared/kernel/domain/prefixed-id';
import {
  CATALOG_MANAGER_EMAIL,
  CATALOG_MANAGER_PASSWORD,
  VETERINARIAN_EMAIL,
  VETERINARIAN_PASSWORD,
} from '../prisma/seed-credentials';

interface Envelope<T> {
  data: T;
  meta: { requestId: string; timestamp: string };
}

const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

jest.setTimeout(180_000);

describe('Clinic content administration (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let managerToken = '';
  let managerId = '';
  let vetToken = '';
  let clinicId = '';
  const runId = `${Date.now()}-${Math.floor(Math.random() * 1_000)}`;
  const createdServiceSlugs: string[] = [];
  const createdDocumentSlugs: string[] = [];
  let originalContact: Record<string, unknown> | null = null;
  let originalHours: Array<{
    weekday: number;
    opensAt: Date;
    closesAt: Date;
    closed: boolean;
  }> = [];
  let createdProfileId: string | null = null;

  const server = () => request(app.getHttpServer());
  const auth = (token?: string) =>
    token ? { Authorization: `Bearer ${token}` } : {};
  const get = (path: string, token?: string) =>
    server().get(`/api/v1${path}`).set(auth(token));
  const post = (path: string, token?: string) =>
    server().post(`/api/v1${path}`).set(auth(token));
  const patch = (path: string, token?: string) =>
    server().patch(`/api/v1${path}`).set(auth(token));
  const put = (path: string, token?: string) =>
    server().put(`/api/v1${path}`).set(auth(token));
  const del = (path: string, token?: string) =>
    server().delete(`/api/v1${path}`).set(auth(token));

  const upload = async (
    presignPath: string,
    token: string,
    body: Record<string, unknown>,
  ): Promise<{ objectKey: string; uploadUrl: string; id?: string }> => {
    const res = await post(presignPath, token).send(body).expect(201);
    const ticket = (
      res.body as Envelope<{
        id?: string;
        objectKey: string;
        uploadUrl: string;
        expiresIn: number;
      }>
    ).data;
    const putRes = await fetch(ticket.uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': String(body.mimeType) },
      body: Buffer.from(PNG_BASE64, 'base64'),
    });
    expect(putRes.ok).toBe(true);
    return ticket;
  };

  beforeAll(async () => {
    app = (await createApp()) as INestApplication<App>;
    prisma = app.get(PrismaService);
    const clinic = await prisma.clinic.findFirstOrThrow();
    clinicId = clinic.id;
    originalContact = {
      email: clinic.email,
      mapUrl: clinic.mapUrl,
      socialLinksJson: clinic.socialLinksJson,
      mainPhone: clinic.mainPhone,
    };
    originalHours = await prisma.businessHour.findMany({
      where: { clinicId },
      select: {
        weekday: true,
        opensAt: true,
        closesAt: true,
        closed: true,
      },
    });

    const managerLogin = await post('/auth/login')
      .send({
        email: CATALOG_MANAGER_EMAIL,
        password: CATALOG_MANAGER_PASSWORD,
      })
      .expect(200);
    const manager = (managerLogin.body as Envelope<AuthTokensDto>).data;
    managerToken = manager.tokens.accessToken;
    managerId = manager.user.id;

    const vetLogin = await post('/auth/login')
      .send({ email: VETERINARIAN_EMAIL, password: VETERINARIAN_PASSWORD })
      .expect(200);
    vetToken = (vetLogin.body as Envelope<AuthTokensDto>).data.tokens
      .accessToken;
  });

  afterAll(async () => {
    if (createdServiceSlugs.length > 0) {
      await prisma.service.deleteMany({
        where: { slug: { in: createdServiceSlugs } },
      });
    }
    if (createdDocumentSlugs.length > 0) {
      await prisma.downloadableDocument.deleteMany({
        where: { slug: { in: createdDocumentSlugs } },
      });
    }
    if (createdProfileId) {
      await prisma.staffProfile.deleteMany({ where: { id: createdProfileId } });
    }
    await prisma.hourException.deleteMany({
      where: { clinicId, label: { startsWith: `m13-${runId}` } },
    });
    if (originalContact) {
      await prisma.clinic.update({
        where: { id: clinicId },
        data: originalContact,
      });
    }
    if (originalHours.length > 0) {
      await prisma.businessHour.deleteMany({ where: { clinicId } });
      await prisma.businessHour.createMany({
        data: originalHours.map((row) => ({ clinicId, ...row })),
      });
    }
    await app.close();
  });

  it('edits services with content:write but publishes only with content:publish', async () => {
    const slug = `m13-service-${runId}`;
    createdServiceSlugs.push(slug);
    const create = await post('/admin/services', vetToken)
      .send({
        name: `M13 service ${runId}`,
        slug,
        summary: 'Draft service',
        category: 'consultation',
      })
      .expect(201);
    const service = (create.body as Envelope<AdminServiceDto>).data;
    expect(service.published).toBe(false);

    const publishField = await post('/admin/services', managerToken)
      .send({
        name: `M13 service published ${runId}`,
        summary: 'Should reject published',
        category: 'consultation',
        published: true,
      })
      .expect(400);
    expect((publishField.body as ErrorEnvelope).error.code).toBe(
      'VALIDATION_FAILED',
    );

    await patch(`/admin/services/${service.id}`, vetToken)
      .send({ summary: 'Updated by a clinician' })
      .expect(200);

    const forbidden = await post(
      `/admin/services/${service.id}/publish`,
      vetToken,
    )
      .send({})
      .expect(403);
    expect((forbidden.body as ErrorEnvelope).error.code).toBe('STAFF_ONLY');

    await post(`/admin/services/${service.id}/publish`, managerToken)
      .send({})
      .expect(200);
    await post(`/admin/services/${service.id}/unpublish`, managerToken)
      .send({})
      .expect(200);

    const deleteForbidden = await del(
      `/admin/services/${service.id}`,
      vetToken,
    ).expect(403);
    expect((deleteForbidden.body as ErrorEnvelope).error.code).toBe(
      'STAFF_ONLY',
    );
    await del(`/admin/services/${service.id}`, managerToken).expect(204);
  });

  it('uploads a service image, enforces alt text, and exposes it publicly', async () => {
    const slug = `m13-image-service-${runId}`;
    createdServiceSlugs.push(slug);
    const create = await post('/admin/services', managerToken)
      .send({
        name: `M13 image service ${runId}`,
        slug,
        summary: 'Service with an image',
        category: 'consultation',
      })
      .expect(201);
    const service = (create.body as Envelope<AdminServiceDto>).data;

    await upload(
      `/admin/services/${service.id}/image/request-upload`,
      managerToken,
      {
        fileName: 'service.png',
        mimeType: 'image/png',
        byteSize: 68,
        decorative: false,
      },
    );
    const confirm = await post(
      `/admin/services/${service.id}/image/confirm`,
      managerToken,
    ).expect(200);
    expect((confirm.body as Envelope<AdminServiceDto>).data.imageStatus).toBe(
      'ready',
    );

    const blocked = await post(
      `/admin/services/${service.id}/publish`,
      managerToken,
    )
      .send({})
      .expect(422);
    expect((blocked.body as ErrorEnvelope).error.code).toBe(
      'MEDIA_ALT_TEXT_REQUIRED',
    );

    await patch(`/admin/services/${service.id}/image`, managerToken)
      .send({ altText: 'A calm consultation room' })
      .expect(200);
    await post(`/admin/services/${service.id}/publish`, managerToken)
      .send({})
      .expect(200);

    const publicRead = await get(`/services/${slug}`).expect(200);
    const detail = (
      publicRead.body as Envelope<{ image: { url: string } | null }>
    ).data;
    expect(detail.image?.url).toBeTruthy();

    await del(`/admin/services/${service.id}`, managerToken).expect(204);
  });

  it('creates, publishes, and deletes a staff profile', async () => {
    const create = await post('/admin/staff-profiles', managerToken)
      .send({
        userId: managerId,
        displayName: `Manager ${runId}`,
        title: 'Practice Manager',
        specialisms: ['Operations'],
        published: true,
      })
      .expect(400);
    expect((create.body as ErrorEnvelope).error.code).toBe('VALIDATION_FAILED');

    const created = await post('/admin/staff-profiles', managerToken)
      .send({
        userId: managerId,
        displayName: `Manager ${runId}`,
        title: 'Practice Manager',
        specialisms: ['Operations'],
      })
      .expect(201);
    const profile = (created.body as Envelope<AdminStaffProfileDto>).data;
    createdProfileId = PrefixedId.tryAnyToUuid(profile.id);
    expect(profile.slug).toMatch(/^manager-.+$/);
    expect(profile.published).toBe(false);

    const forbidden = await post(
      `/admin/staff-profiles/${profile.id}/publish`,
      vetToken,
    )
      .send({})
      .expect(403);
    expect((forbidden.body as ErrorEnvelope).error.code).toBe('STAFF_ONLY');

    await post(`/admin/staff-profiles/${profile.id}/publish`, managerToken)
      .send({})
      .expect(200);
    const publicProfile = await get(
      `/staff/${profile.slug}`,
      managerToken,
    ).expect(200);
    expect((publicProfile.body as Envelope<{ slug: string }>).data.slug).toBe(
      profile.slug,
    );
    const locked = await patch(
      `/admin/staff-profiles/${profile.id}`,
      managerToken,
    )
      .send({ slug: `changed-${runId}` })
      .expect(409);
    expect((locked.body as ErrorEnvelope).error.code).toBe('STAFF_SLUG_LOCKED');
    await del(`/admin/staff-profiles/${profile.id}`, managerToken).expect(204);
    createdProfileId = null;
  });

  it('replaces weekly hours and manages date-range exceptions', async () => {
    const standard = Array.from({ length: 7 }, (_, weekday) => ({
      weekday,
      closed: false,
      opensAt: '09:00',
      closesAt: '17:00',
    }));
    const replace = await put('/admin/clinic/hours', managerToken)
      .send({ standard })
      .expect(200);
    const hours = (
      replace.body as Envelope<{
        standard: Array<{ weekday: number }>;
      }>
    ).data;
    expect(hours.standard).toHaveLength(7);

    const exception = await post('/admin/clinic/hour-exceptions', managerToken)
      .send({
        startsOn: '2099-01-10',
        endsOn: '2099-01-11',
        closed: true,
        label: `m13-${runId}`,
      })
      .expect(201);
    const exceptionId = (exception.body as Envelope<{ id: string }>).data.id;

    const overlap = await post('/admin/clinic/hour-exceptions', managerToken)
      .send({
        startsOn: '2099-01-11',
        endsOn: '2099-01-12',
        closed: true,
        label: `m13-${runId}-overlap`,
      })
      .expect(422);
    expect((overlap.body as ErrorEnvelope).error.code).toBe(
      'HOUR_EXCEPTION_OVERLAP',
    );

    const publicHours = await get('/clinic/hours').expect(200);
    const payload = (publicHours.body as Envelope<ClinicHoursDto>).data;
    expect(payload.exceptions.length).toBeGreaterThan(0);
    expect(payload.upcomingExceptions.length).toBeGreaterThan(0);
    expect(['standard', 'exception']).toContain(payload.effectiveToday.source);

    await del(
      `/admin/clinic/hour-exceptions/${exceptionId}`,
      managerToken,
    ).expect(204);
  });

  it('updates contact details and reflects them on the public endpoint', async () => {
    const update = await patch('/admin/clinic/contact', managerToken)
      .send({
        email: `clinic-${runId}@example.com`,
        mapUrl: 'https://maps.example.com/ruby',
        socialLinks: { facebook: 'https://facebook.com/ruby' },
      })
      .expect(200);
    expect((update.body as Envelope<ClinicContactDto>).data.email).toBe(
      `clinic-${runId}@example.com`,
    );

    const publicRead = await get('/clinic/contact').expect(200);
    const contact = (publicRead.body as Envelope<ClinicContactDto>).data;
    expect(contact.email).toBe(`clinic-${runId}@example.com`);
    expect(contact.mapUrl).toBe('https://maps.example.com/ruby');
    expect(contact.socialLinks?.facebook).toBe('https://facebook.com/ruby');
  });

  it('creates, replaces, versions, and soft-deletes a document', async () => {
    const slug = `m13-doc-${runId}`;
    createdDocumentSlugs.push(slug);
    const first = await upload('/admin/documents/presign', managerToken, {
      fileName: 'care-guide.pdf',
      mimeType: 'application/pdf',
      byteSize: 12,
    });
    const rejected = await post('/admin/documents', managerToken)
      .send({
        title: `M13 care guide published ${runId}`,
        objectKey: first.objectKey,
        mimeType: 'application/pdf',
        byteSize: 12,
        published: true,
      })
      .expect(400);
    expect((rejected.body as ErrorEnvelope).error.code).toBe(
      'VALIDATION_FAILED',
    );

    const create = await post('/admin/documents', managerToken)
      .send({
        title: `M13 care guide ${runId}`,
        slug,
        objectKey: first.objectKey,
        mimeType: 'application/pdf',
        byteSize: 12,
      })
      .expect(201);
    const document = (create.body as Envelope<AdminDocumentDto>).data;
    expect(document.published).toBe(false);

    const forbiddenPublish = await post(
      `/admin/documents/${document.id}/publish`,
      vetToken,
    )
      .send({})
      .expect(403);
    expect((forbiddenPublish.body as ErrorEnvelope).error.code).toBe(
      'STAFF_ONLY',
    );

    const published = await post(
      `/admin/documents/${document.id}/publish`,
      managerToken,
    )
      .send({})
      .expect(200);
    expect((published.body as Envelope<AdminDocumentDto>).data.published).toBe(
      true,
    );
    await post(`/admin/documents/${document.id}/publish`, managerToken)
      .send({})
      .expect(200);

    const patchPublished = await patch(
      `/admin/documents/${document.id}`,
      managerToken,
    )
      .send({ published: false })
      .expect(400);
    expect((patchPublished.body as ErrorEnvelope).error.code).toBe(
      'VALIDATION_FAILED',
    );

    const second = await upload('/admin/documents/presign', managerToken, {
      fileName: 'care-guide-v2.pdf',
      mimeType: 'application/pdf',
      byteSize: 12,
    });
    const replaced = await post(
      `/admin/documents/${document.id}/replace`,
      managerToken,
    )
      .send({
        objectKey: second.objectKey,
        mimeType: 'application/pdf',
        byteSize: 12,
      })
      .expect(200);
    const replacedDoc = (replaced.body as Envelope<AdminDocumentDto>).data;
    expect(replacedDoc.versions.length).toBe(1);
    expect(replacedDoc.published).toBe(true);

    const unpublished = await post(
      `/admin/documents/${document.id}/unpublish`,
      managerToken,
    )
      .send({})
      .expect(200);
    expect(
      (unpublished.body as Envelope<AdminDocumentDto>).data.published,
    ).toBe(false);
    await post(`/admin/documents/${document.id}/unpublish`, managerToken)
      .send({})
      .expect(200);
    const missing = await post(
      '/admin/documents/doc_00000000-0000-4000-8000-000000000000/unpublish',
      managerToken,
    )
      .send({})
      .expect(404);
    expect((missing.body as ErrorEnvelope).error.code).toBe(
      'RESOURCE_NOT_FOUND',
    );

    await del(`/admin/documents/${document.id}`, managerToken).expect(204);
  });
});
