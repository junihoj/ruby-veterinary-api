import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { createApp } from '../src/app.factory';
import { PrismaService } from '../src/prisma/prisma.service';
import { OutboxDispatcher } from '../src/shared/integration/outbox-dispatcher';
import type { ErrorEnvelope } from '../src/shared/cross-cutting/envelope';
import { PrefixedId } from '../src/shared/kernel/domain/prefixed-id';
import type { AuthTokensDto } from '../src/modules/identity/application/dto/auth-response.dto';
import {
  CATALOG_MANAGER_EMAIL,
  CATALOG_MANAGER_PASSWORD,
} from '../prisma/seed-credentials';
import { AlertService } from '../src/modules/operations/application/alert.service';
import { PharmacySlaScanJob } from '../src/modules/operations/application/jobs/pharmacy-sla-scan.job';
import { LowStockScanJob } from '../src/modules/operations/application/jobs/low-stock-scan.job';

interface Envelope<T> {
  data: T;
  meta: {
    requestId: string;
    timestamp: string;
    cached?: boolean;
    pagination?: { limit: number; cursor: string | null; hasMore: boolean };
  };
}

interface InboxConversation {
  id: string;
  state: string;
  channel: string;
  assigneeUserId: string | null;
  handoff: { id: string; status: string } | null;
}

interface InboxMessage {
  id: string;
  conversationSeq: number;
  frameType: string;
  visibility: string;
  body: string;
}

jest.setTimeout(120_000);

describe('Operations - alerts, dashboard, shared inbox (e2e, M10)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let staffToken = '';
  let clientToken = '';
  let staffUserId = '';

  const runId = `${Date.now()}-${Math.floor(Math.random() * 1_000)}`;
  const clientEmail = `m10-client-${runId}@example.com`;
  const password = 'm10-password-123';

  const server = () => request(app.getHttpServer());
  const auth = (token?: string) =>
    token ? { Authorization: `Bearer ${token}` } : {};
  const get = (path: string, token?: string) =>
    server().get(`/api/v1${path}`).set(auth(token));
  const post = (path: string, token?: string) =>
    server().post(`/api/v1${path}`).set(auth(token));

  const drainOutbox = async (): Promise<void> => {
    const dispatcher = app.get(OutboxDispatcher);
    for (let pass = 0; pass < 100; pass += 1) {
      if ((await dispatcher.dispatchOnce()) === 0) return;
    }
    throw new Error('Outbox did not drain within 100 passes.');
  };

  const errorBody = (res: request.Response) =>
    (res.body as ErrorEnvelope).error;

  beforeAll(async () => {
    app = (await createApp()) as INestApplication<App>;
    prisma = app.get(PrismaService);

    const staffLogin = await post('/auth/login')
      .send({
        email: CATALOG_MANAGER_EMAIL,
        password: CATALOG_MANAGER_PASSWORD,
      })
      .expect(200);
    staffToken = (staffLogin.body as Envelope<AuthTokensDto>).data.tokens
      .accessToken;
    const staff = await prisma.user.findUniqueOrThrow({
      where: { email: CATALOG_MANAGER_EMAIL },
      select: { id: true },
    });
    staffUserId = staff.id;

    await post('/auth/register')
      .send({ email: clientEmail, password })
      .expect(201);
    const clientLogin = await post('/auth/login')
      .send({ email: clientEmail, password })
      .expect(200);
    clientToken = (clientLogin.body as Envelope<AuthTokensDto>).data.tokens
      .accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  describe('alerts', () => {
    it('dedupes repeats, filters, acknowledges, resolves, and audits staff writes', async () => {
      const alerts = app.get(AlertService);
      const sourceId = randomUUID();
      const input = {
        type: 'payment_failed' as const,
        severity: 'warning' as const,
        title: 'Payment failed',
        summary: 'Card declined.',
        sourceType: 'payment',
        sourceId,
        dedupeKey: `payment:${sourceId}`,
        payload: { paymentId: sourceId },
      };
      const first = await alerts.raise(input);
      const second = await alerts.raise({
        ...input,
        severity: 'critical',
        summary: 'Card declined twice.',
      });
      expect(first.repeated).toBe(false);
      expect(second.repeated).toBe(true);
      expect(second.alert.repeatCount).toBe(1);
      expect(second.alert.severity).toBe('critical');
      await drainOutbox();

      const list = await get(
        `/admin/alerts?type=payment_failed&status=open&limit=50`,
        staffToken,
      ).expect(200);
      const rows = (list.body as Envelope<Array<{ id: string }>>).data;
      expect(rows.some((row) => row.id === first.alert.id)).toBe(true);

      const detail = await get(
        `/admin/alerts/${first.alert.id}`,
        staffToken,
      ).expect(200);
      expect((detail.body as Envelope<{ id: string }>).data.id).toBe(
        first.alert.id,
      );

      const acknowledged = await post(
        `/admin/alerts/${first.alert.id}/acknowledge`,
        staffToken,
      ).expect(200);
      expect(
        (acknowledged.body as Envelope<{ status: string }>).data.status,
      ).toBe('acknowledged');

      const resolved = await post(
        `/admin/alerts/${first.alert.id}/resolve`,
        staffToken,
      ).expect(200);
      expect((resolved.body as Envelope<{ status: string }>).data.status).toBe(
        'resolved',
      );

      // Resolving is idempotent; acknowledging a resolved alert conflicts.
      await post(`/admin/alerts/${first.alert.id}/resolve`, staffToken).expect(
        200,
      );
      const conflict = await post(
        `/admin/alerts/${first.alert.id}/acknowledge`,
        staffToken,
      ).expect(409);
      expect(errorBody(conflict).code).toBe('ALERT_ALREADY_RESOLVED');

      const audit = await prisma.auditLog.findFirst({
        where: {
          action: 'ops.alert.resolve',
          entityId: PrefixedId.toUuid(first.alert.id),
        },
      });
      expect(audit).not.toBeNull();
    });

    it('denies clients (ops:read/ops:alerts are staff-only)', async () => {
      await get('/admin/alerts', clientToken).expect(403);
      await get('/admin/alerts', undefined).expect(401);
    });
  });

  describe('dashboard', () => {
    it('returns every section and proves the cache path', async () => {
      const first = await get('/admin/dashboard', staffToken).expect(200);
      const firstBody = first.body as Envelope<{
        alerts: { total: number };
        intake: { newAppointmentRequests: number };
        orders: { awaitingPayment: number };
        notifications: { failuresLast24h: number };
        generatedAt: string;
      }>;
      expect(firstBody.meta.cached).toBe(false);
      expect(firstBody.data.alerts.total).toBeGreaterThanOrEqual(0);
      expect(firstBody.data.intake).toBeDefined();
      expect(firstBody.data.orders).toBeDefined();
      expect(
        firstBody.data.notifications.failuresLast24h,
      ).toBeGreaterThanOrEqual(0);

      const second = await get('/admin/dashboard', staffToken).expect(200);
      expect((second.body as Envelope<unknown>).meta.cached).toBe(true);

      await get('/admin/dashboard', clientToken).expect(403);
    });
  });

  describe('shared inbox', () => {
    const conversationId = randomUUID();
    const sessionId = randomUUID();
    const handoffId = randomUUID();
    const contactIdentity = `web-m10-${runId}`;

    beforeAll(async () => {
      const now = new Date();
      await prisma.conversation.create({
        data: {
          id: conversationId,
          channel: 'web_chat',
          contactIdentity,
          contactName: 'M10 Inbox Visitor',
          direction: 'inbound',
          status: 'awaiting_handover',
          lastInboundAt: now,
          lastMessageSeq: BigInt(2),
          chatSessions: {
            create: {
              id: sessionId,
              tokenHash: `m10-token-${runId}`,
              clientType: 'web',
              status: 'handoff',
              lastSeq: BigInt(2),
              expiresAt: new Date(Date.now() + 3_600_000),
              handoffStartedAt: now,
            },
          },
          handoffs: {
            create: {
              id: handoffId,
              provider: 'telegram',
              requestedReason: 'owner_request',
              requestedAt: now,
              status: 'requested',
            },
          },
        },
      });
      for (const [index, body] of [
        'Hello, my dog is limping.',
        'He started limping yesterday.',
      ].entries()) {
        await prisma.inboxMessage.create({
          data: {
            conversationId,
            sessionId,
            seq: BigInt(index + 1),
            conversationSeq: BigInt(index + 1),
            frameType: 'token',
            direction: 'inbound',
            senderType: 'visitor',
            bodyText: body,
            dedupeKey: `m10:${runId}:${index}`,
          },
        });
      }
    });

    it('lists, filters, and pages the conversation by conversation_seq', async () => {
      const list = await get(
        `/admin/inbox/conversations?state=waiting&search=${contactIdentity}`,
        staffToken,
      ).expect(200);
      const rows = (list.body as Envelope<InboxConversation[]>).data;
      const row = rows.find((item) => item.id === `cnv_${conversationId}`);
      expect(row).toBeDefined();
      expect(row?.state).toBe('waiting');
      expect(row?.channel).toBe('web');

      const detail = await get(
        `/admin/inbox/conversations/cnv_${conversationId}`,
        staffToken,
      ).expect(200);
      const detailData = (detail.body as Envelope<InboxConversation>).data;
      expect(detailData.handoff?.id).toBe(`hof_${handoffId}`);

      const firstPage = await get(
        `/admin/inbox/conversations/cnv_${conversationId}/messages?limit=1`,
        staffToken,
      ).expect(200);
      const pageBody = firstPage.body as Envelope<InboxMessage[]>;
      expect(pageBody.data).toHaveLength(1);
      expect(pageBody.meta.pagination?.hasMore).toBe(true);
      const cursor = pageBody.meta.pagination?.cursor ?? '';
      const secondPage = await get(
        `/admin/inbox/conversations/cnv_${conversationId}/messages?limit=10&afterSeq=${cursor}`,
        staffToken,
      ).expect(200);
      expect((secondPage.body as Envelope<InboxMessage[]>).data[0].body).toBe(
        'He started limping yesterday.',
      );
    });

    it('claims once, replies, notes, releases, and closes through the same handlers', async () => {
      const claim = await post(
        `/admin/inbox/conversations/cnv_${conversationId}/claim`,
        staffToken,
      ).expect(200);
      const claimed = (claim.body as Envelope<InboxConversation>).data;
      expect(claimed.state).toBe('claimed');
      expect(claimed.assigneeUserId).toBe(`usr_${staffUserId}`);

      const conflict = await post(
        `/admin/inbox/conversations/cnv_${conversationId}/claim`,
        staffToken,
      ).expect(409);
      expect(errorBody(conflict).code).toBe('HANDOFF_ALREADY_CLAIMED');

      const beforeReply = await prisma.conversation.findUniqueOrThrow({
        where: { id: conversationId },
        select: { lastMessageSeq: true },
      });
      const reply = await post(
        `/admin/inbox/conversations/cnv_${conversationId}/messages`,
        staffToken,
      )
        .send({ bodyText: 'Bring him in this afternoon.' })
        .expect(201);
      const stored = (reply.body as Envelope<InboxMessage>).data;
      expect(stored.conversationSeq).toBe(
        Number(beforeReply.lastMessageSeq) + 1,
      );
      expect(stored.visibility).toBe('client');
      expect(stored.frameType).toBe('staff_message');

      const note = await post(
        `/admin/inbox/conversations/cnv_${conversationId}/notes`,
        staffToken,
      )
        .send({ bodyText: 'Owner prefers a call after 5pm.' })
        .expect(201);
      const noteData = (note.body as Envelope<InboxMessage>).data;
      expect(noteData.frameType).toBe('note');
      expect(noteData.visibility).toBe('internal');

      const released = await post(
        `/admin/inbox/conversations/cnv_${conversationId}/release`,
        staffToken,
      ).expect(200);
      expect((released.body as Envelope<InboxConversation>).data.state).toBe(
        'waiting',
      );

      await post(
        `/admin/inbox/conversations/cnv_${conversationId}/claim`,
        staffToken,
      ).expect(200);
      const closed = await post(
        `/admin/inbox/conversations/cnv_${conversationId}/close`,
        staffToken,
      )
        .send({ reason: 'resolved' })
        .expect(200);
      expect((closed.body as Envelope<InboxConversation>).data.state).toBe(
        'closed',
      );

      const session = await prisma.chatSession.findUniqueOrThrow({
        where: { id: sessionId },
      });
      expect(session.status).toBe('closed');
      const handoff = await prisma.handoffSession.findUniqueOrThrow({
        where: { id: handoffId },
      });
      expect(handoff.status).toBe('resolved');
      expect(handoff.closedReason).toBe('resolved');
    });

    it('denies clients inbox access', async () => {
      await get('/admin/inbox/conversations', clientToken).expect(403);
      await post(
        `/admin/inbox/conversations/cnv_${conversationId}/claim`,
        clientToken,
      ).expect(403);
    });
  });

  describe('monitoring scans', () => {
    it('raises pharmacy_sla_breach per stale request and repeats on rescan', async () => {
      const prescriptionRequestId = randomUUID();
      await prisma.prescriptionRequest.create({
        data: {
          id: prescriptionRequestId,
          orderId: randomUUID(),
          orderItemIds: [],
          userId: randomUUID(),
          petId: randomUUID(),
          veterinarianUserId: randomUUID(),
          status: 'pending',
          requestedAt: new Date(Date.now() - 30 * 3_600_000),
        },
      });

      const scan = app.get(PharmacySlaScanJob).scan();
      await scan;

      const alert = await prisma.alert.findFirstOrThrow({
        where: {
          type: 'pharmacy_sla_breach',
          sourceId: prescriptionRequestId,
        },
      });
      expect(alert.severity).toBe('warning');

      await app.get(PharmacySlaScanJob).scan();
      const repeated = await prisma.alert.findUniqueOrThrow({
        where: { id: alert.id },
      });
      expect(repeated.repeatCount).toBeGreaterThanOrEqual(1);
      expect(repeated.status).toBe('open');
    });

    it('raises low_stock for a variant below its threshold', async () => {
      const variant = await prisma.productVariant.findFirstOrThrow({
        where: { active: true },
        select: {
          id: true,
          lowStockThreshold: true,
          stockQuantity: true,
        },
      });
      await prisma.productVariant.update({
        where: { id: variant.id },
        data: { lowStockThreshold: 1_000_000 },
      });
      try {
        await app.get(LowStockScanJob).scan();
        const alert = await prisma.alert.findFirstOrThrow({
          where: { type: 'low_stock', sourceId: variant.id },
        });
        expect(alert.severity).toBe('info');
      } finally {
        await prisma.productVariant.update({
          where: { id: variant.id },
          data: { lowStockThreshold: variant.lowStockThreshold },
        });
      }
    });

    it('raises outbox_dead when an event exhausts its retries', async () => {
      const poisoned = await prisma.outboxEvent.create({
        data: {
          eventName: `UnknownM10Event-${runId}`,
          aggregateType: 'test',
          payload: { runId },
          occurredAt: new Date(),
          attempts: 9,
        },
      });

      await drainOutbox();

      const alert = await prisma.alert.findFirstOrThrow({
        where: { type: 'outbox_dead', sourceId: poisoned.id },
      });
      expect(alert.severity).toBe('critical');
    });
  });
});
