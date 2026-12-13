import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { createApp } from '../src/app.factory';
import { PrismaService } from '../src/prisma/prisma.service';
import { StaffBootstrapService } from '../src/modules/identity/application/services/staff-bootstrap.service';
import type { AuthTokensDto } from '../src/modules/identity/application/dto/auth-response.dto';
import type {
  StaffAccountDto,
  StaffInvitationIssuedDto,
} from '../src/modules/identity/application/dto/staff-account.dto';
import type { ErrorEnvelope } from '../src/shared/cross-cutting/envelope';
import {
  CATALOG_MANAGER_EMAIL,
  CATALOG_MANAGER_PASSWORD,
} from '../prisma/seed-credentials';

interface Envelope<T> {
  data: T;
  meta: { requestId: string; timestamp: string };
}

jest.setTimeout(120_000);

describe('Staff account administration (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let managerToken = '';
  let managerId = '';
  const runId = `${Date.now()}-${Math.floor(Math.random() * 1_000)}`;
  const createdEmails: string[] = [];

  const server = () => request(app.getHttpServer());
  const auth = (token?: string) =>
    token ? { Authorization: `Bearer ${token}` } : {};
  const get = (path: string, token?: string) =>
    server().get(`/api/v1${path}`).set(auth(token));
  const post = (path: string, token?: string) =>
    server().post(`/api/v1${path}`).set(auth(token));
  const patch = (path: string, token?: string) =>
    server().patch(`/api/v1${path}`).set(auth(token));

  const tokenFrom = (url: string): string => {
    const parsed = new URL(url);
    return parsed.searchParams.get('token') ?? '';
  };

  const createInvited = async (
    role = 'receptionist',
  ): Promise<{
    email: string;
    userId: string;
    invitationUrl: string;
  }> => {
    const email = `staff-${runId}-${createdEmails.length}@example.com`;
    createdEmails.push(email);
    const res = await post('/admin/staff-accounts', managerToken)
      .send({
        email,
        roles: [role],
        displayName: `Staff ${createdEmails.length}`,
      })
      .expect(201);
    const data = (res.body as Envelope<StaffInvitationIssuedDto>).data;
    expect(data.invitationUrl).toBeTruthy();
    return { email, userId: data.userId, invitationUrl: data.invitationUrl! };
  };

  beforeAll(async () => {
    app = (await createApp()) as INestApplication<App>;
    prisma = app.get(PrismaService);
    const login = await post('/auth/login')
      .send({
        email: CATALOG_MANAGER_EMAIL,
        password: CATALOG_MANAGER_PASSWORD,
      })
      .expect(200);
    const body = (login.body as Envelope<AuthTokensDto>).data;
    managerToken = body.tokens.accessToken;
    managerId = body.user.id;
  });

  afterAll(async () => {
    const users = await prisma.user.findMany({
      where: { email: { in: createdEmails } },
      select: { id: true },
    });
    const ids = users.map((user) => user.id);
    if (ids.length > 0) {
      await prisma.staffInvitation.deleteMany({
        where: { userId: { in: ids } },
      });
      await prisma.session.deleteMany({ where: { userId: { in: ids } } });
      await prisma.staffProfile.deleteMany({ where: { userId: { in: ids } } });
      await prisma.staffMembership.deleteMany({
        where: { userId: { in: ids } },
      });
      await prisma.userRole.deleteMany({ where: { userId: { in: ids } } });
      await prisma.user.deleteMany({ where: { id: { in: ids } } });
    }
    await app.close();
  });

  it('creates an invited account without a password and lists it', async () => {
    const invited = await createInvited();
    const detail = await get(
      `/admin/staff-accounts/${invited.userId}`,
      managerToken,
    ).expect(200);
    const account = (detail.body as Envelope<StaffAccountDto>).data;
    expect(account.status).toBe('invited');
    expect(account.roles).toEqual(['receptionist']);
    expect(account).not.toHaveProperty('password');
  });

  it('accepts the invitation once and logs in', async () => {
    const invited = await createInvited();
    const token = tokenFrom(invited.invitationUrl);
    const accept = await post('/auth/staff/accept-invitation')
      .send({ token, password: 'invited-password-123' })
      .expect(200);
    const authData = (accept.body as Envelope<AuthTokensDto>).data;
    expect(authData.user.kind).toBe('staff');

    await post('/auth/staff/accept-invitation')
      .send({ token, password: 'invited-password-123' })
      .expect(401);

    await post('/auth/login')
      .send({ email: invited.email, password: 'invited-password-123' })
      .expect(200);
  });

  it('grants and revokes roles and blocks self role changes', async () => {
    const invited = await createInvited();
    await patch(`/admin/staff-accounts/${invited.userId}/roles`, managerToken)
      .send({ grant: ['veterinarian'] })
      .expect(200);
    let detail = await get(
      `/admin/staff-accounts/${invited.userId}`,
      managerToken,
    ).expect(200);
    expect((detail.body as Envelope<StaffAccountDto>).data.roles).toContain(
      'veterinarian',
    );

    await patch(`/admin/staff-accounts/${invited.userId}/roles`, managerToken)
      .send({ revoke: ['veterinarian'] })
      .expect(200);
    detail = await get(
      `/admin/staff-accounts/${invited.userId}`,
      managerToken,
    ).expect(200);
    expect((detail.body as Envelope<StaffAccountDto>).data.roles).not.toContain(
      'veterinarian',
    );

    const self = await patch(
      `/admin/staff-accounts/${managerId}/roles`,
      managerToken,
    )
      .send({ grant: ['receptionist'] })
      .expect(403);
    expect((self.body as ErrorEnvelope).error.code).toBe(
      'SELF_ROLE_CHANGE_FORBIDDEN',
    );
  });

  it('refuses to deactivate the last active practice manager', async () => {
    const res = await post(
      `/admin/staff-accounts/${managerId}/deactivate`,
      managerToken,
    )
      .send({})
      .expect(409);
    expect((res.body as ErrorEnvelope).error.code).toBe(
      'LAST_PRACTICE_MANAGER',
    );
  });

  it('deactivation invalidates access and refresh tokens; reactivation restores login', async () => {
    const invited = await createInvited();
    const token = tokenFrom(invited.invitationUrl);
    const accept = await post('/auth/staff/accept-invitation')
      .send({ token, password: 'invited-password-123' })
      .expect(200);
    const tokens = (accept.body as Envelope<AuthTokensDto>).data.tokens;

    await post(
      `/admin/staff-accounts/${invited.userId}/deactivate`,
      managerToken,
    )
      .send({ reason: 'test' })
      .expect(200);

    await get('/auth/me', tokens.accessToken).expect(401);
    await post('/auth/refresh')
      .send({ refreshToken: tokens.refreshToken })
      .expect(401);
    await post('/auth/login')
      .send({ email: invited.email, password: 'invited-password-123' })
      .expect(401);

    await post(
      `/admin/staff-accounts/${invited.userId}/reactivate`,
      managerToken,
    )
      .send({})
      .expect(200);
    await post('/auth/login')
      .send({ email: invited.email, password: 'invited-password-123' })
      .expect(200);
  });

  it('resends an invitation and invalidates the previous token', async () => {
    const invited = await createInvited();
    const oldToken = tokenFrom(invited.invitationUrl);
    const resend = await post(
      `/admin/staff-accounts/${invited.userId}/resend-invitation`,
      managerToken,
    ).expect(201);
    const issued = (resend.body as Envelope<StaffInvitationIssuedDto>).data;
    const newToken = tokenFrom(issued.invitationUrl!);

    await post('/auth/staff/accept-invitation')
      .send({ token: oldToken, password: 'invited-password-123' })
      .expect(401);
    await post('/auth/staff/accept-invitation')
      .send({ token: newToken, password: 'invited-password-123' })
      .expect(200);
  });

  it('bootstrap refuses once an active practice manager exists', async () => {
    const service = app.get(StaffBootstrapService);
    const result = await service.bootstrap({
      email: `bootstrap-${runId}@example.com`,
      password: 'bootstrap-password-123',
    });
    expect(result.created).toBe(false);
  });
});
