import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { INestApplication, Logger } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { io, Socket } from 'socket.io-client';
import { createApp } from '../src/app.factory';
import { APP_CONFIG, type AppConfig } from '../src/config/config.types';
import { PrismaService } from '../src/prisma/prisma.service';
import { OutboxDispatcher } from '../src/shared/integration/outbox-dispatcher';
import { ObjectStoragePort } from '../src/shared/storage/object-storage.port';
import { MetricsService } from '../src/shared/observability/metrics.service';
import { PrefixedId } from '../src/shared/kernel/domain/prefixed-id';
import type { ErrorEnvelope } from '../src/shared/cross-cutting/envelope';
import {
  PaymentGatewayPort,
  PaymentGatewayUnavailableError,
} from '../src/modules/commerce/infrastructure/payment/payment-gateway.port';
import { signProviderPayload } from '../src/modules/commerce/infrastructure/payment/provider-signature';
import type {
  OrderDto,
  OrderRefundDto,
} from '../src/modules/commerce/application/dto/commerce.responses.dto';
import { EmailPort } from '../src/modules/notifications/infrastructure/email/email.port';
import { NotificationsService } from '../src/modules/notifications/application/services/notifications.service';
import { LlmPort } from '../src/modules/ai-assistant/application/ports/llm-port';
import { EmbeddingPort } from '../src/modules/ai-assistant/application/ports/embedding-port';
import { AiAssistantPort } from '../src/modules/ai-assistant/application/ports/ai-assistant-port';
import { AiDocumentRepository } from '../src/modules/ai-assistant/infrastructure/repositories/ai-document.repository';
import { IngestionWorker } from '../src/modules/ai-assistant/infrastructure/ingestion/ingestion.worker';
import {
  MessagingProviderPort,
  ProviderRequestError,
} from '../src/modules/care-messaging/application/ports/messaging-provider-port';
import { DataExportJob } from '../src/modules/identity/application/jobs/data-export.job';
import { IdentityExportCleanupJob } from '../src/modules/identity/application/jobs/identity-export-cleanup.job';
import { ChatUsageRepository } from '../src/modules/care-messaging/infrastructure/repositories/chat-usage.repository';
import type { AuthTokensDto } from '../src/modules/identity/application/dto/auth-response.dto';
import {
  CATALOG_MANAGER_EMAIL,
  CATALOG_MANAGER_PASSWORD,
  VETERINARIAN_EMAIL,
  VETERINARIAN_PASSWORD,
} from '../prisma/seed-credentials';
import {
  ProviderFaultDrill,
  type FaultKind,
  type FaultOptions,
} from './support/provider-fault-drill';

interface Envelope<T> {
  data: T;
  meta: { requestId?: string; timestamp?: string; cached?: boolean };
}

interface Frame {
  seq: number;
  type: string;
  role?: string;
  text?: string;
  final?: boolean;
  code?: string;
  state?: string;
  sources?: unknown[];
  messageSeq?: number;
  offerHandoff?: boolean;
  citations?: unknown[];
}

interface TurnResult {
  tokens: Frame[];
  citations: Frame[];
  dones: Frame[];
  errors: Frame[];
}

interface TelegramCall {
  method: string;
  payload: Record<string, unknown>;
}

const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const GROUNDED_QUESTION =
  'clinic open Monday Friday 8am 6pm Saturday 9am 2pm Sunday closed';

jest.setTimeout(240_000);

describe('Provider-failure drills (e2e, M15 15.2.2)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let config: AppConfig;
  let drill: ProviderFaultDrill;
  let metrics: MetricsService;

  let baseUrl = '';
  let staffToken = '';
  let vetToken = '';
  let drillVariantUuid = '';
  let mediaProductId = '';
  let aiDocumentId: string | null = null;

  let mock: Server;
  const telegramCalls: TelegramCall[] = [];
  let topicSequence = 0;
  const sockets: Socket[] = [];

  const originalTelegramEnv = {
    bot: process.env.TELEGRAM_BOT_TOKEN,
    group: process.env.TELEGRAM_FORUM_GROUP_ID,
    secret: process.env.TELEGRAM_WEBHOOK_SECRET,
    base: process.env.TELEGRAM_API_BASE_URL,
  };

  const runId = `${Date.now()}-${Math.floor(Math.random() * 1_000)}`;
  const password = 'm15-drill-password-123';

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

  const latestEvent = (eventName: string) =>
    prisma.outboxEvent.findFirst({
      where: { eventName },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });

  const countEvents = (eventName: string, aggregateId: string) =>
    prisma.outboxEvent.count({ where: { eventName, aggregateId } });

  const waitFor = async (
    predicate: () => boolean | Promise<boolean>,
    timeoutMs = 6_000,
  ): Promise<void> => {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
      if (await predicate()) return;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    throw new Error('Timed out waiting for condition.');
  };

  const login = async (
    email: string,
    loginPassword: string,
  ): Promise<{ token: string; userId: string }> => {
    const res = await post('/auth/login')
      .send({ email, password: loginPassword })
      .expect(200);
    const data = (res.body as Envelope<AuthTokensDto>).data;
    return {
      token: data.tokens.accessToken,
      userId: PrefixedId.tryAnyToUuid(data.user.id) as string,
    };
  };

  const registerShopper = async (label: string) => {
    const email = `m15-drill-${label}-${runId}@example.com`;
    await post('/auth/register').send({ email, password }).expect(201);
    const session = await login(email, password);
    return { email, ...session };
  };

  const readDrillVariant = () =>
    prisma.productVariant.findUniqueOrThrow({
      where: { id: drillVariantUuid },
    });

  const postPaymentWebhook = (payload: unknown) => {
    const raw = JSON.stringify(payload);
    const body = Buffer.from(raw, 'utf8');
    return server()
      .post('/api/v1/webhooks/payments')
      .set('Content-Type', 'application/json')
      .set(
        'X-Provider-Signature',
        signProviderPayload(
          body,
          process.env.PAYMENT_WEBHOOK_SECRET ??
            'dev-payment-webhook-secret-change-me',
        ),
      )
      .send(raw);
  };

  const cookieValue = (res: request.Response): string => {
    const header = res.headers['set-cookie'] as string[] | string | undefined;
    const cookies: string[] = Array.isArray(header)
      ? header
      : header
        ? [header]
        : [];
    const found = cookies.find((cookie) =>
      cookie.startsWith('rv_chat_session='),
    );
    if (!found) throw new Error('rv_chat_session cookie missing');
    return found.split(';')[0].split('=').slice(1).join('=');
  };

  const createWebSession = async (): Promise<{
    cookie: string;
    sessionId: string;
  }> => {
    const res = await server().post('/api/v1/chat/session').expect(200);
    const body = res.body as Envelope<{ sessionId: string }>;
    return { cookie: cookieValue(res), sessionId: body.data.sessionId };
  };

  const makeSocket = (
    authPayload: Record<string, unknown>,
    cookie: string,
  ): Socket => {
    const socket = io(`${baseUrl}/chat`, {
      path: '/api/v1/chat/socket.io',
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
      autoConnect: false,
      auth: authPayload,
      extraHeaders: { Cookie: `rv_chat_session=${cookie}` },
    });
    sockets.push(socket);
    return socket;
  };

  const once = <T>(
    socket: Socket,
    event: string,
    timeout = 8_000,
  ): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        socket.off(event, handler);
        reject(new Error(`Timed out waiting for "${event}"`));
      }, timeout);
      const handler = (payload: T) => {
        clearTimeout(timer);
        socket.off(event, handler);
        resolve(payload);
      };
      socket.on(event, handler);
    });

  const openConnectedSocket = async (): Promise<{
    socket: Socket;
    sessionId: string;
  }> => {
    const session = await createWebSession();
    const socket = makeSocket({ last_seen_seq: 0 }, session.cookie);
    const notice = once<Frame>(socket, 'notice');
    socket.connect();
    await notice;
    return { socket, sessionId: session.sessionId };
  };

  const runTurn = (socket: Socket, text: string): Promise<TurnResult> =>
    new Promise<TurnResult>((resolve, reject) => {
      const tokens: Frame[] = [];
      const citations: Frame[] = [];
      const dones: Frame[] = [];
      const errors: Frame[] = [];
      const timer = setTimeout(() => {
        cleanup();
        reject(new Error('Turn timed out'));
      }, 10_000);

      const onToken = (frame: Frame) => tokens.push(frame);
      const onCitation = (frame: Frame) => citations.push(frame);
      const onDone = (frame: Frame) => {
        dones.push(frame);
        if (dones.length >= 2) finish();
      };
      const onError = (frame: Frame) => {
        errors.push(frame);
        finish();
      };
      const cleanup = () => {
        clearTimeout(timer);
        socket.off('token', onToken);
        socket.off('citation', onCitation);
        socket.off('done', onDone);
        socket.off('error', onError);
      };
      const finish = () => {
        cleanup();
        resolve({ tokens, citations, dones, errors });
      };

      socket.on('token', onToken);
      socket.on('citation', onCitation);
      socket.on('done', onDone);
      socket.on('error', onError);
      socket.emit('msg', { text });
    });

  const assistantText = (turn: TurnResult): string =>
    turn.tokens
      .filter((frame) => frame.role === 'assistant')
      .map((frame) => frame.text ?? '')
      .join(' ');

  const errorOf = (res: request.Response) => (res.body as ErrorEnvelope).error;

  const paymentFault = (kind: FaultKind): FaultOptions => ({
    kind,
    error: () =>
      new PaymentGatewayUnavailableError('Payment gateway unavailable.'),
    timeoutMs: 25,
    times: 1,
  });

  /** Payment drill 1: hosted create-session failure/timeout at checkout. */
  const runCreateSessionDrill = async (kind: FaultKind): Promise<void> => {
    const shopper = await registerShopper(`checkout-${kind}`);
    await post('/cart/items', shopper.token)
      .send({ variantId: drillVariantId, quantity: 1 })
      .expect(201);

    const baseline = {
      stockQuantity: (await readDrillVariant()).stockQuantity,
      stockReserved: (await readDrillVariant()).stockReserved,
    };
    const handle = drill.inject(
      PaymentGatewayPort,
      'createPaymentSession',
      paymentFault(kind),
    );
    const key = `m15-drill-checkout-${kind}-${runId}`;
    const res = await post('/checkout', shopper.token)
      .set('Idempotency-Key', key)
      .send({ fulfilmentMethod: 'pickup' })
      .expect(503);

    const error = errorOf(res);
    expect(error.code).toBe('DEPENDENCY_UNAVAILABLE');
    expect(error.message).toContain('Payment is temporarily unavailable.');
    expect(error.message).toMatch(/or call the clinic on \+[0-9]+/);
    expect(error.message).not.toContain('Payment gateway unavailable.');
    expect(handle.failures()).toBe(1);

    const orders = await prisma.order.findMany({
      where: { userId: shopper.userId },
      include: { payments: true },
    });
    expect(orders).toHaveLength(1);
    const order = orders[0];
    expect(order.status).toBe('cancelled');
    expect(order.cancelReason).toBe('payment_gateway_unavailable');
    expect(order.cancelledAt).not.toBeNull();
    expect(order.reservationExpiresAt).toBeNull();
    expect(order.payments).toHaveLength(1);
    expect(order.payments[0].status).toBe('failed');
    expect(order.payments[0].failureCode).toBe('payment_gateway_unavailable');
    expect(order.payments[0].checkoutUrl).toBeNull();

    const variantAfter = await readDrillVariant();
    expect(variantAfter.stockReserved).toBe(baseline.stockReserved);
    expect(variantAfter.stockQuantity).toBe(baseline.stockQuantity);

    expect(await countEvents('OrderPlaced', order.id)).toBe(0);
    expect(await countEvents('PaymentCaptured', order.id)).toBe(0);

    // Retry safety: the failed attempt left no open cart and no payable
    // session, so replaying the same key cannot place a second order or touch
    // the provider again.
    await post('/checkout', shopper.token)
      .set('Idempotency-Key', key)
      .send({ fulfilmentMethod: 'pickup' })
      .expect(400);
    expect(
      await prisma.order.count({ where: { userId: shopper.userId } }),
    ).toBe(1);
    expect(await prisma.payment.count({ where: { orderId: order.id } })).toBe(
      1,
    );
    const variantAfterRetry = await readDrillVariant();
    expect(variantAfterRetry.stockReserved).toBe(baseline.stockReserved);
    expect(variantAfterRetry.stockQuantity).toBe(baseline.stockQuantity);
    expect(handle.calls()).toBe(1);
  };

  /** Payment drill 2: refund provider failure/timeout with ledger convergence. */
  const runRefundDrill = async (kind: FaultKind): Promise<void> => {
    const shopper = await registerShopper(`refund-${kind}`);
    const baseline = {
      stockQuantity: (await readDrillVariant()).stockQuantity,
      stockReserved: (await readDrillVariant()).stockReserved,
    };
    await post('/cart/items', shopper.token)
      .send({ variantId: drillVariantId, quantity: 1 })
      .expect(201);
    const placedRes = await post('/checkout', shopper.token)
      .send({ fulfilmentMethod: 'pickup' })
      .expect(201);
    const placed = (placedRes.body as Envelope<OrderDto>).data;
    const orderUuid = PrefixedId.tryAnyToUuid(placed.id) as string;
    const paymentRef = placed.payment?.gatewayPaymentRef as string;

    await postPaymentWebhook({
      id: `evt_${runId}-refund-${kind}-capture`,
      type: 'payment_intent.succeeded',
      data: { payment_ref: paymentRef, order_ref: placed.id },
    }).expect(200);
    const captured = await prisma.order.findUniqueOrThrow({
      where: { id: orderUuid },
      include: { payments: true },
    });
    expect(captured.status).toBe('paid');
    expect(captured.payments[0].status).toBe('captured');
    const paymentId = captured.payments[0].id;

    const handle = drill.inject(
      PaymentGatewayPort,
      'refund',
      paymentFault(kind),
    );
    const refundKey = `m15-drill-refund-${kind}-${runId}`;
    const failedRes = await post(
      `/admin/orders/${placed.id}/refunds`,
      staffToken,
    )
      .set('Idempotency-Key', refundKey)
      .send({ reason: 'customer_request', restock: true })
      .expect(503);
    const failure = errorOf(failedRes);
    expect(failure.code).toBe('DEPENDENCY_UNAVAILABLE');
    expect(failure.message).toContain(
      'The refund could not be confirmed by the payment provider. Please retry.',
    );
    expect(failure.message).not.toContain('Payment gateway unavailable.');
    expect(handle.failures()).toBe(1);

    let refunds = await prisma.paymentRefund.findMany({
      where: { orderId: orderUuid },
    });
    expect(refunds).toHaveLength(1);
    expect(refunds[0].status).toBe('failed');
    expect(refunds[0].providerRef).toBeNull();
    expect(refunds[0].failureReason).toBe('Payment gateway unavailable.');
    const failedRefundId = refunds[0].id;

    let payment = await prisma.payment.findUniqueOrThrow({
      where: { id: paymentId },
    });
    expect(payment.status).toBe('captured');
    expect(payment.refundedAmount.toString()).toBe('0');
    let order = await prisma.order.findUniqueOrThrow({
      where: { id: orderUuid },
    });
    expect(order.status).toBe('paid');
    expect(order.refundedTotal.toString()).toBe('0');
    expect(await countEvents('OrderRefunded', orderUuid)).toBe(0);

    // Replaying the same Idempotency-Key returns the recorded failed row and
    // does not call the provider, create a second ledger row, or change totals.
    const replayRes = await post(
      `/admin/orders/${placed.id}/refunds`,
      staffToken,
    )
      .set('Idempotency-Key', refundKey)
      .send({ reason: 'customer_request', restock: true })
      .expect(201);
    expect((replayRes.body as Envelope<OrderRefundDto>).data.id).toBe(
      PrefixedId.format('orderRefund', failedRefundId),
    );
    expect((replayRes.body as Envelope<OrderRefundDto>).data.status).toBe(
      'failed',
    );
    expect(handle.calls()).toBe(1);
    expect(
      await prisma.paymentRefund.count({ where: { orderId: orderUuid } }),
    ).toBe(1);
    payment = await prisma.payment.findUniqueOrThrow({
      where: { id: paymentId },
    });
    expect(payment.refundedAmount.toString()).toBe('0');
    expect(await countEvents('OrderRefunded', orderUuid)).toBe(0);

    // A fresh key after the provider recovers converges exactly once.
    const retryRes = await post(
      `/admin/orders/${placed.id}/refunds`,
      staffToken,
    )
      .set('Idempotency-Key', `${refundKey}-retry`)
      .send({ reason: 'customer_request', restock: true })
      .expect(201);
    const succeeded = (retryRes.body as Envelope<OrderRefundDto>).data;
    expect(succeeded.status).toBe('succeeded');
    expect(succeeded.amount).toBe(placed.grandTotal);
    refunds = await prisma.paymentRefund.findMany({
      where: { orderId: orderUuid },
      orderBy: { createdAt: 'desc' },
    });
    expect(refunds).toHaveLength(2);
    expect(refunds.filter((row) => row.status === 'succeeded')).toHaveLength(1);
    payment = await prisma.payment.findUniqueOrThrow({
      where: { id: paymentId },
    });
    expect(payment.status).toBe('refunded');
    expect(payment.refundedAmount.toFixed(2)).toBe(placed.grandTotal);
    order = await prisma.order.findUniqueOrThrow({
      where: { id: orderUuid },
    });
    expect(order.status).toBe('refunded');
    expect(order.refundedTotal.toFixed(2)).toBe(placed.grandTotal);
    expect(await countEvents('OrderRefunded', orderUuid)).toBe(1);
    expect(handle.calls()).toBe(2);

    // Explicit restock returns the captured unit to stock; reserved stays put.
    const afterRestock = await readDrillVariant();
    expect(afterRestock.stockQuantity).toBe(baseline.stockQuantity);
    expect(afterRestock.stockReserved).toBe(baseline.stockReserved);
  };

  let drillVariantId = '';

  beforeAll(async () => {
    mock = createServer((req, res) => {
      let raw = '';
      req.on('data', (chunk) => {
        raw += chunk;
      });
      req.on('end', () => {
        const method = req.url?.split('/').pop() ?? '';
        const payload = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
        telegramCalls.push({ method, payload });

        let result: unknown = true;
        if (method === 'createForumTopic') {
          topicSequence += 1;
          result = { message_thread_id: topicSequence, name: payload.name };
        } else if (method === 'sendMessage') {
          result = { message_id: telegramCalls.length };
        }
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ ok: true, result }));
      });
    });
    await new Promise<void>((resolve) => mock.listen(0, '127.0.0.1', resolve));
    const address = mock.address() as AddressInfo;
    process.env.TELEGRAM_BOT_TOKEN = 'drill-bot-token';
    process.env.TELEGRAM_FORUM_GROUP_ID = '-1009876543210';
    process.env.TELEGRAM_WEBHOOK_SECRET = 'drill-telegram-secret';
    process.env.TELEGRAM_API_BASE_URL = `http://127.0.0.1:${address.port}`;

    app = (await createApp()) as INestApplication<App>;
    await app.listen(0);
    const url = new URL(await app.getUrl());
    baseUrl = `http://127.0.0.1:${url.port}`;
    prisma = app.get(PrismaService);
    config = app.get<AppConfig>(APP_CONFIG);
    drill = new ProviderFaultDrill(app);
    metrics = app.get(MetricsService);
    topicSequence = 700_000 + Math.floor(Math.random() * 200_000);

    const variant = await prisma.productVariant.findUnique({
      where: { sku: 'SKU-JCC-L' },
    });
    const product = await prisma.product.findFirst({
      where: { published: true },
      select: { id: true },
    });
    if (!variant || !product) {
      throw new Error('Seed fixtures missing — run `pnpm db:seed`.');
    }
    drillVariantUuid = variant.id;
    drillVariantId = PrefixedId.format('variant', variant.id);
    mediaProductId = PrefixedId.format('product', product.id);

    staffToken = (await login(CATALOG_MANAGER_EMAIL, CATALOG_MANAGER_PASSWORD))
      .token;
  });

  afterEach(() => {
    drill.restoreAll();
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    if (aiDocumentId && vetToken) {
      await server()
        .delete(`/api/v1/admin/ai/documents/${aiDocumentId}`)
        .set(auth(vetToken))
        .then(
          () => undefined,
          () => undefined,
        );
    }
    for (const socket of sockets) socket.disconnect();
    await app.close();
    await new Promise<void>((resolve) => mock.close(() => resolve()));

    const restoreEnv = (key: string, value: string | undefined) => {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    };
    restoreEnv('TELEGRAM_BOT_TOKEN', originalTelegramEnv.bot);
    restoreEnv('TELEGRAM_FORUM_GROUP_ID', originalTelegramEnv.group);
    restoreEnv('TELEGRAM_WEBHOOK_SECRET', originalTelegramEnv.secret);
    restoreEnv('TELEGRAM_API_BASE_URL', originalTelegramEnv.base);
  });

  describe('payment provider outages', () => {
    it('compensates checkout, releases stock, and records no success when create-session throws', async () => {
      await runCreateSessionDrill('error');
    });

    it('compensates checkout, releases stock, and records no success when create-session times out', async () => {
      await runCreateSessionDrill('timeout');
    });

    it('records a failed refund and stays retry-safe when the provider throws', async () => {
      await runRefundDrill('error');
    });

    it('records a failed refund and stays retry-safe when the provider times out', async () => {
      await runRefundDrill('timeout');
    });
  });

  describe('object storage outages', () => {
    it('keeps media pending, returns safe 503s on confirm read failure/timeout, then recovers and cleans up', async () => {
      const requested = await post(
        `/admin/products/${mediaProductId}/media/request-upload`,
        staffToken,
      )
        .send({
          fileName: 'drill.png',
          mimeType: 'image/png',
          byteSize: 68,
          altText: `M15 drill ${runId}`,
          isPrimary: false,
        })
        .expect(201);
      const ticket = (
        requested.body as Envelope<{
          id: string;
          objectKey: string;
          uploadUrl: string;
        }>
      ).data;
      const mediaUuid = PrefixedId.tryAnyToUuid(ticket.id) as string;

      const upload = await fetch(ticket.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': 'image/png' },
        body: Buffer.from(PNG_BASE64, 'base64'),
      });
      expect(upload.ok).toBe(true);

      // Read failure at confirm: HEAD fails as a dependency outage.
      const headHandle = drill.inject(ObjectStoragePort, 'headObject', {
        kind: 'error',
        error: () =>
          Object.assign(
            new Error('connect ECONNREFUSED http://storage.internal:8333'),
            { code: 'ECONNREFUSED' },
          ),
        times: 1,
      });
      const headFailed = await post(
        `/admin/products/${mediaProductId}/media/${ticket.id}/confirm`,
        staffToken,
      ).expect(503);
      expect(errorOf(headFailed).code).toBe('DEPENDENCY_UNAVAILABLE');
      expect(errorOf(headFailed).message).not.toContain('storage.internal');
      expect(errorOf(headFailed).message).not.toContain('ECONNREFUSED');
      expect(headHandle.failures()).toBe(1);

      let row = await prisma.productMedia.findUniqueOrThrow({
        where: { id: mediaUuid },
      });
      expect(row.status).toBe('pending');
      expect(row.widthPx).toBeNull();
      expect(row.deletedAt).toBeNull();

      const storage = app.get(ObjectStoragePort);
      expect(await storage.exists(ticket.objectKey)).toBe(true);

      // Bounded timeout while reading the uploaded bytes.
      const getHandle = drill.inject(ObjectStoragePort, 'getObject', {
        kind: 'timeout',
        timeoutMs: 25,
        times: 1,
      });
      const getFailed = await post(
        `/admin/products/${mediaProductId}/media/${ticket.id}/confirm`,
        staffToken,
      ).expect(503);
      expect(errorOf(getFailed).code).toBe('DEPENDENCY_UNAVAILABLE');
      expect(errorOf(getFailed).code).not.toContain('TimeoutError');
      expect(getHandle.failures()).toBe(1);

      row = await prisma.productMedia.findUniqueOrThrow({
        where: { id: mediaUuid },
      });
      expect(row.status).toBe('pending');
      expect(row.deletedAt).toBeNull();
      expect(await storage.exists(ticket.objectKey)).toBe(true);

      // Recovery: once storage is healthy the same ticket confirms and the
      // original object is still intact for cleanup.
      const confirmed = await post(
        `/admin/products/${mediaProductId}/media/${ticket.id}/confirm`,
        staffToken,
      ).expect(200);
      expect((confirmed.body as Envelope<{ status: string }>).data.status).toBe(
        'ready',
      );
      await server()
        .delete(`/api/v1/admin/products/${mediaProductId}/media/${ticket.id}`)
        .set(auth(staffToken))
        .expect(204);
      row = await prisma.productMedia.findUniqueOrThrow({
        where: { id: mediaUuid },
      });
      expect(row.deletedAt).not.toBeNull();
      expect(await storage.exists(ticket.objectKey)).toBe(false);
    });

    it('marks a data export failed with no ready asset or email when object storage write fails', async () => {
      const shopper = await registerShopper('export');
      const queued = await get('/auth/me/data-export', shopper.token).expect(
        202,
      );
      expect((queued.body as Envelope<{ status: string }>).data).toEqual({
        status: 'queued',
      });
      const request = await prisma.dataExportRequest.findFirstOrThrow({
        where: { userId: shopper.userId },
        orderBy: [{ requestedAt: 'desc' }],
      });
      expect(request.status).toBe('queued');

      const putHandle = drill.inject(ObjectStoragePort, 'putObject', {
        kind: 'error',
        error: () =>
          new Error('connect ECONNREFUSED http://storage.internal:8333'),
        times: 1,
      });
      await app.get(DataExportJob).process(request.id, shopper.userId);
      expect(putHandle.failures()).toBe(1);

      const failed = await prisma.dataExportRequest.findUniqueOrThrow({
        where: { id: request.id },
      });
      expect(failed.status).toBe('failed');
      expect(failed.error).toBe(
        'Export generation failed. Please request a new export.',
      );
      expect(failed.objectKey).toBeNull();
      expect(failed.completedAt).toBeNull();
      expect(failed.expiresAt).toBeNull();
      expect(await countEvents('DataExportReady', request.id)).toBe(0);
      expect(
        await prisma.notificationDelivery.count({
          where: {
            toAddress: shopper.email,
            templateId: 'data-export-ready',
          },
        }),
      ).toBe(0);
      const storage = app.get(ObjectStoragePort);
      expect(
        await storage.exists(`exports/${shopper.userId}/${request.id}`),
      ).toBe(false);

      // Cleanup housekeeping is safe against a failed row and leaves nothing
      // for a later retry to leak.
      const cleanup = app.get(IdentityExportCleanupJob);
      await cleanup.purge(new Date(Date.now() + 48 * 3_600_000));
      const afterCleanup = await prisma.dataExportRequest.findUniqueOrThrow({
        where: { id: request.id },
      });
      expect(afterCleanup.status).toBe('failed');
      expect(afterCleanup.objectKey).toBeNull();
      expect(await countEvents('DataExportReady', request.id)).toBe(0);
    });
  });

  describe('Telegram outbound outage', () => {
    it('persists once, shows the relay error, logs staff mirror degradation, and resumes without divergence', async () => {
      const { socket, sessionId } = await openConnectedSocket();
      const handoffRequested = once<Frame>(socket, 'handoff');
      const handoffDone = once<Frame>(socket, 'done');
      socket.emit('handoff');
      const handoffFrame = await handoffRequested;
      await handoffDone;
      expect(handoffFrame.state).toBe('requested');

      const session = await prisma.chatSession.findUniqueOrThrow({
        where: { id: sessionId },
      });
      expect(session.status).toBe('handoff');
      const thread = await prisma.providerThread.findFirst({
        where: { conversationId: session.conversationId },
      });
      expect(thread?.provider).toBe('telegram');
      expect(
        telegramCalls.some((call) => call.method === 'createForumTopic'),
      ).toBe(true);

      // Visitor relay: bounded timeout surfaces as a visible WS error while
      // the visitor message is persisted once and the handoff stays open.
      const visitorFailedText = `visitor relay timeout ${runId}`;
      const relayHandle = drill.inject(MessagingProviderPort, 'sendMessage', {
        kind: 'timeout',
        timeoutMs: 25,
        error: () =>
          new ProviderRequestError(
            'Telegram sendMessage request failed: timeout',
            'sendMessage',
          ),
        times: 1,
      });
      const errorFrame = once<Frame>(socket, 'error');
      socket.emit('msg', { text: visitorFailedText });
      expect((await errorFrame).code).toBe('PROVIDER_ERROR');
      expect(relayHandle.failures()).toBe(1);

      expect(
        await prisma.inboxMessage.count({
          where: {
            conversationId: session.conversationId,
            bodyText: visitorFailedText,
          },
        }),
      ).toBe(1);
      expect(
        telegramCalls.some(
          (call) =>
            call.method === 'sendMessage' &&
            call.payload.text === `Visitor: ${visitorFailedText}`,
        ),
      ).toBe(false);
      expect(
        (
          await prisma.chatSession.findUniqueOrThrow({
            where: { id: sessionId },
          })
        ).status,
      ).toBe('handoff');
      expect(
        (
          await prisma.conversation.findUniqueOrThrow({
            where: { id: session.conversationId },
          })
        ).status,
      ).toBe('awaiting_handover');

      // Next visitor message uses the real adapter again and reaches Telegram
      // exactly once; neither message is duplicated.
      const visitorOkText = `visitor relay recovered ${runId}`;
      socket.emit('msg', { text: visitorOkText });
      await waitFor(() =>
        telegramCalls.some(
          (call) =>
            call.method === 'sendMessage' &&
            call.payload.text === `Visitor: ${visitorOkText}`,
        ),
      );
      expect(relayHandle.calls()).toBe(2);
      expect(
        await prisma.inboxMessage.count({
          where: {
            conversationId: session.conversationId,
            bodyText: { in: [visitorFailedText, visitorOkText] },
          },
        }),
      ).toBe(2);

      // Staff mirror: provider throw is caught after persisting once, logged
      // visibly, and the API response stays a success.
      const warnSpy = jest.spyOn(Logger.prototype, 'warn');
      const staffFailedText = `staff mirror failure ${runId}`;
      const mirrorHandle = drill.inject(MessagingProviderPort, 'sendMessage', {
        kind: 'error',
        error: () =>
          new ProviderRequestError(
            'Telegram sendMessage rejected: Internal Server Error',
            'sendMessage',
          ),
      });
      const mirrorFailed = await post(
        `/admin/inbox/conversations/cnv_${session.conversationId}/messages`,
        staffToken,
      )
        .send({ bodyText: staffFailedText })
        .expect(201);
      expect((mirrorFailed.body as Envelope<{ body: string }>).data.body).toBe(
        staffFailedText,
      );
      expect(mirrorHandle.failures()).toBe(1);
      expect(
        warnSpy.mock.calls.some((call) =>
          String(call[0]).includes('Provider mirror failed'),
        ),
      ).toBe(true);
      expect(
        await prisma.inboxMessage.count({
          where: {
            conversationId: session.conversationId,
            bodyText: staffFailedText,
          },
        }),
      ).toBe(1);
      expect(
        telegramCalls.some(
          (call) =>
            call.method === 'sendMessage' &&
            call.payload.text === staffFailedText,
        ),
      ).toBe(false);
      const handoff = await prisma.handoffSession.findFirstOrThrow({
        where: { conversationId: session.conversationId },
        orderBy: [{ requestedAt: 'desc' }],
      });
      expect(['requested', 'claimed']).toContain(handoff.status);

      // Restore: a follow-up staff reply mirrors to the same topic and the
      // failed one is not replayed or duplicated.
      mirrorHandle.restore();
      const staffOkText = `staff mirror recovered ${runId}`;
      await post(
        `/admin/inbox/conversations/cnv_${session.conversationId}/messages`,
        staffToken,
      )
        .send({ bodyText: staffOkText })
        .expect(201);
      expect(
        telegramCalls.some(
          (call) =>
            call.method === 'sendMessage' && call.payload.text === staffOkText,
        ),
      ).toBe(true);
      expect(
        await prisma.inboxMessage.count({
          where: {
            conversationId: session.conversationId,
            bodyText: { in: [staffFailedText, staffOkText] },
          },
        }),
      ).toBe(2);
      socket.disconnect();
    });
  });

  describe('SMTP delivery outage', () => {
    it('records failed then dead-letter deliveries truthfully while the intake persists and stays visible', async () => {
      const smtpError = `SMTP connect ECONNREFUSED drill ${runId}`;
      const emailHandle = drill.inject(EmailPort, 'send', {
        kind: 'error',
        error: () => new Error(smtpError),
      });

      const intakeEmail = `m15-intake-${runId}@example.com`;
      const created = await post('/clients/intake')
        .send({
          contactName: 'M15 Drill Owner',
          contactPhone: '+442079995678',
          contactEmail: intakeEmail,
          city: 'London',
          country: 'GB',
        })
        .expect(201);
      const intakeId = (
        created.body as Envelope<{ intakeSubmissionId: string }>
      ).data.intakeSubmissionId;
      const intakeUuid = PrefixedId.tryAnyToUuid(intakeId) as string;

      // The owner's intake persisted and the staff alert ledger records the
      // failed email dispatch truthfully.
      const intake = await prisma.intakeSubmission.findUnique({
        where: { id: intakeUuid },
      });
      expect(intake?.contactEmail).toBe(intakeEmail);

      const alerts = await prisma.formSubmissionAlert.findMany({
        where: { sourceType: 'intake_submission', sourceId: intakeUuid },
      });
      expect(alerts.length).toBeGreaterThanOrEqual(1);
      const alertIds = alerts.map((alert) => alert.id);
      const deliveries = await prisma.notificationDelivery.findMany({
        where: {
          templateId: 'intake-staff-alert',
          correlationType: 'form_submission_alert',
          correlationId: { in: alertIds },
        },
        orderBy: [{ createdAt: 'desc' }],
      });
      expect(deliveries.length).toBe(alerts.length);
      const target = deliveries[0];
      for (const delivery of deliveries) {
        expect(delivery.status).toBe('failed');
        expect(delivery.attempts).toBe(1);
        expect(delivery.sentAt).toBeNull();
        expect(delivery.providerMessageId).toBeNull();
        expect(delivery.lastError).toBe(smtpError);
      }
      for (const alert of alerts) {
        expect(alert.status).toBe('failed');
        expect(alert.lastError).toBe(smtpError);
      }
      expect(emailHandle.calls()).toBeGreaterThanOrEqual(1);

      // Never a false delivered state.
      expect(
        await prisma.outboxEvent.count({
          where: { eventName: 'NotificationDelivered', aggregateId: target.id },
        }),
      ).toBe(0);

      const deliveryRef = PrefixedId.format('notificationDelivery', target.id);
      const failedList = await get(
        '/admin/notifications/deliveries?status=failed&template=intake-staff-alert&limit=100',
        staffToken,
      ).expect(200);
      const failedPage = failedList.body as Envelope<
        Array<{
          id: string;
          status: string;
          attempts: number;
          lastError: string | null;
          sentAt: string | null;
        }>
      >;
      const visibleFailed = failedPage.data.find(
        (row) => row.id === deliveryRef,
      );
      expect(visibleFailed).toMatchObject({
        id: deliveryRef,
        status: 'failed',
        attempts: 1,
        lastError: smtpError,
        sentAt: null,
      });
      const dashboard = await get('/admin/dashboard', staffToken).expect(200);
      expect(
        (
          dashboard.body as Envelope<{
            notifications: { failuresLast24h: number };
          }>
        ).data.notifications.failuresLast24h,
      ).toBeGreaterThanOrEqual(1);

      // Exhaust retries against the still-failing transport: the row moves to
      // dead with truthful status and a staff-visible operations alert.
      const notifications = app.get(NotificationsService, { strict: false });
      for (
        let attempt = target.attempts;
        attempt < config.email.maxAttempts;
        attempt += 1
      ) {
        await prisma.notificationDelivery.update({
          where: { id: target.id },
          data: { nextAttemptAt: new Date(Date.now() - 60_000) },
        });
        await notifications.processDelivery(target.id);
      }
      const dead = await prisma.notificationDelivery.findUniqueOrThrow({
        where: { id: target.id },
      });
      expect(dead.status).toBe('dead');
      expect(dead.attempts).toBe(config.email.maxAttempts);
      expect(dead.sentAt).toBeNull();
      expect(dead.providerMessageId).toBeNull();
      expect(dead.lastError).toBe(smtpError);

      const deadEvent = await latestEvent('NotificationDelivered');
      expect(deadEvent).not.toBeNull();
      const deliveredEvents = await prisma.outboxEvent.findMany({
        where: { eventName: 'NotificationDelivered', aggregateId: target.id },
      });
      expect(deliveredEvents).toHaveLength(1);
      expect((deliveredEvents[0].payload as { status?: string }).status).toBe(
        'dead',
      );
      await drainOutbox();
      const deadAlert = await prisma.alert.findFirst({
        where: { type: 'notification_dead', sourceId: deliveryRef },
      });
      expect(deadAlert).not.toBeNull();
      expect(deadAlert?.severity).toBe('warning');

      const deadList = await get(
        '/admin/notifications/deliveries?status=dead&template=intake-staff-alert&limit=100',
        staffToken,
      ).expect(200);
      const deadRow = (
        deadList.body as Envelope<
          Array<{
            id: string;
            status: string;
            attempts: number;
            sentAt: string | null;
          }>
        >
      ).data.find((row) => row.id === deliveryRef);
      expect(deadRow).toMatchObject({
        id: deliveryRef,
        status: 'dead',
        attempts: config.email.maxAttempts,
        sentAt: null,
      });
      expect(
        (deliveredEvents[0].payload as { status?: string }).status,
      ).not.toBe('sent');
    });
  });

  describe('AI provider outages', () => {
    const groundedTitle = `M15 drill clinic hours ${runId}`;

    const failureMetricCount = (): number => {
      const match = metrics
        .render()
        .match(/^ai_provider_failures_total (\d+)$/m);
      return match ? Number(match[1]) : 0;
    };

    const runAiOutageDrill = async (kind: FaultKind): Promise<void> => {
      const { socket, sessionId } = await openConnectedSocket();
      const session = await prisma.chatSession.findUniqueOrThrow({
        where: { id: sessionId },
      });
      const usage = app.get(ChatUsageRepository, { strict: false });
      const usageSpy = jest.spyOn(usage, 'record');

      const beforeMetric = failureMetricCount();
      const beforeAiEvents = await prisma.outboxEvent.count({
        where: { eventName: 'AiProviderUnavailable' },
      });
      const beforeSessions = await prisma.handoffSession.count({
        where: { conversationId: session.conversationId },
      });
      const llmHandle = drill.inject(
        LlmPort,
        'complete',
        kind === 'timeout'
          ? { kind: 'timeout', timeoutMs: 25, times: 1 }
          : {
              kind: 'error',
              error: () => new Error('LLM provider unavailable.'),
              times: 1,
            },
      );

      const turn = await runTurn(socket, GROUNDED_QUESTION);
      expect(turn.errors).toHaveLength(0);
      expect(turn.dones).toHaveLength(2);
      expect(turn.citations).toHaveLength(0);
      const text = assistantText(turn);
      expect(text).toContain('The assistant is temporarily unavailable.');
      expect(text).toContain('A team member will follow up with you shortly.');
      expect(text).toContain(config.clinic.phone);
      expect(text).not.toContain('According to our clinic information');
      const assistantDone = turn.dones.find(
        (frame) => frame.offerHandoff === true,
      );
      expect(assistantDone).toBeDefined();
      expect(assistantDone?.citations).toBeUndefined();
      expect(llmHandle.failures()).toBe(1);

      // Persisted once: one visitor turn and one assistant fallback message,
      // no duplicate, no fabricated citations, no automatic handoff ticket.
      const messages = await prisma.inboxMessage.findMany({
        where: { conversationId: session.conversationId },
        orderBy: [{ conversationSeq: 'asc' }],
      });
      const visitorMessages = messages.filter(
        (message) => message.senderType === 'visitor',
      );
      const assistantMessages = messages.filter(
        (message) =>
          message.senderType === 'bot' &&
          message.frameType === 'token' &&
          message.seq !== null,
      );
      expect(visitorMessages).toHaveLength(1);
      expect(visitorMessages[0].bodyText).toBe(GROUNDED_QUESTION);
      expect(assistantMessages).toHaveLength(1);
      expect(assistantMessages[0].bodyText).toBe(text.trim());
      expect(assistantMessages[0].citations ?? []).toEqual([]);
      expect(
        await prisma.handoffSession.count({
          where: { conversationId: session.conversationId },
        }),
      ).toBe(beforeSessions);

      // Zero token charge: the daily usage ledger is only written for
      // non-zero prompt/completion tokens.
      expect(usageSpy).not.toHaveBeenCalled();

      // Metric and hourly-deduped alert are observable.
      expect(failureMetricCount()).toBe(beforeMetric + 1);
      await drainOutbox();
      const aiEvents = await prisma.outboxEvent.findMany({
        where: { eventName: 'AiProviderUnavailable' },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      });
      expect(aiEvents.length).toBeGreaterThanOrEqual(beforeAiEvents + 1);
      const latest = aiEvents[0];
      const bucket = (latest.payload as { hourBucket?: string }).hourBucket;
      expect(bucket).toBeTruthy();
      const alerts = await prisma.alert.findMany({
        where: {
          type: 'ai_provider_unavailable',
          dedupeKey: `ai_provider_unavailable:${String(bucket)}`,
        },
      });
      expect(alerts).toHaveLength(1);
      expect(alerts[0].severity).toBe('warning');
      socket.disconnect();
    };

    beforeAll(async () => {
      vetToken = (await login(VETERINARIAN_EMAIL, VETERINARIAN_PASSWORD)).token;
      const content = [
        '# Clinic opening hours',
        '',
        'Our clinic is open Monday to Friday from 8am to 6pm.',
        'On Saturday we are open from 9am to 2pm.',
        'We are closed on Sundays and public holidays.',
        'Emergency walk-ins are seen immediately.',
        '',
      ].join('\n');
      const ingested = await post('/admin/ai/documents', vetToken)
        .field(
          'metadata',
          JSON.stringify({
            title: groundedTitle,
            category: 'hours',
            effectiveDate: '2026-01-01',
          }),
        )
        .attach('file', Buffer.from(content, 'utf8'), {
          filename: 'm15-drill-hours.md',
          contentType: 'text/markdown',
        })
        .expect(201);
      const document = (ingested.body as Envelope<{ id: string }>).data;
      aiDocumentId = document.id;
      await post(`/admin/ai/documents/${document.id}/approve`, vetToken).expect(
        200,
      );

      const worker = app.get(IngestionWorker);
      const repository = app.get(AiDocumentRepository);
      const embeddings = app.get(EmbeddingPort);
      for (let attempt = 0; attempt < 20; attempt += 1) {
        await worker.processOnce();
        if (
          (
            await repository.findChunksNeedingEmbedding(
              document.id,
              embeddings.modelId,
            )
          ).length === 0
        ) {
          break;
        }
      }
      expect(
        (
          await repository.findChunksNeedingEmbedding(
            document.id,
            embeddings.modelId,
          )
        ).length,
      ).toBe(0);

      // Sanity: without a fault this question is grounded and cites our doc.
      const answer = await app.get(AiAssistantPort).answer({
        question: GROUNDED_QUESTION,
      });
      expect(answer.citations.length).toBeGreaterThan(0);
    });

    it('returns the fixed safe reply with handoff offer, no citations, zero charge, metric, and alert when the provider throws', async () => {
      await runAiOutageDrill('error');
    });

    it('returns the same fixed safe reply and hourly-deduped alert when the provider times out', async () => {
      await runAiOutageDrill('timeout');
    });
  });
});
