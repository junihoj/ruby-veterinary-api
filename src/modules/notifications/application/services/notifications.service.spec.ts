import {
  buildAppConfig,
  EnvVariables,
  type AppConfig,
} from '../../../../config/config.types';
import type { TemplateContext } from '../../templates/contexts';
import { NotificationDelivered } from '../events/notification-delivered.event';
import { AlertRaised } from '../events/alert-raised.event';
import type { ClaimedDelivery } from '../../infrastructure/repositories/notification-delivery.repository';
import {
  NotificationsService,
  NOTIFICATION_DELIVERY_JOB,
} from './notifications.service';

const context: TemplateContext = {
  subjectLine: 'Subject',
  preheader: 'Preheader',
  recipientName: 'Mabel',
  headline: 'Headline',
  intro: 'Intro',
  details: [{ label: 'Pet', value: 'Biscuit' }],
  closing: 'Closing',
  reference: 'apt_1',
};

function config(overrides: Partial<EnvVariables> = {}): AppConfig {
  const env = new EnvVariables();
  env.JOBS_ENABLED = 'false';
  env.EMAIL_MAX_ATTEMPTS = '3';
  env.EMAIL_RETRY_BASE_MS = '1000';
  env.EMAIL_RETRY_MAX_MS = '5000';
  env.EMAIL_LEASE_SECONDS = '300';
  Object.assign(env, overrides);
  return buildAppConfig(env);
}

function mockArg<T>(mock: jest.Mock, call: number, arg: number): T {
  const calls = mock.mock.calls as unknown[][];
  return calls[call]?.[arg] as T;
}

function publishedEvent<T>(publish: jest.Mock, index = 0): T {
  return mockArg<T>(publish, index, 0);
}

function delivery(overrides: Partial<ClaimedDelivery> = {}): ClaimedDelivery {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    templateId: 'appointment-request-received',
    toAddress: 'owner@example.com',
    subject: 'Subject',
    status: 'queued',
    attempts: 0,
    nextAttemptAt: new Date(),
    providerMessageId: null,
    lastError: null,
    correlationType: null,
    correlationId: null,
    eventId: null,
    contextJson: context,
    createdAt: new Date('2026-12-01T10:00:00.000Z'),
    sentAt: null,
    ...overrides,
  };
}

function build(
  overrides: {
    appConfig?: AppConfig;
    renderer?: Record<string, jest.Mock>;
    deliveries?: Record<string, jest.Mock>;
    suppressions?: Record<string, jest.Mock>;
    email?: Record<string, jest.Mock>;
    jobs?: Record<string, jest.Mock>;
    events?: Record<string, jest.Mock>;
    uow?: { run: jest.Mock };
    metrics?: { increment: jest.Mock };
  } = {},
) {
  const configValue = overrides.appConfig ?? config();
  const renderer = overrides.renderer ?? {
    render: jest.fn().mockReturnValue({
      subject: 'Subject',
      html: '<p>Body</p>',
      text: 'Body',
      headers: {},
    }),
    definition: jest.fn().mockReturnValue({
      id: 'appointment-request-received',
      marketing: false,
      newsletter: false,
    }),
  };
  const deliveries = overrides.deliveries ?? {
    findByEventKey: jest.fn().mockResolvedValue(null),
    create: jest.fn().mockResolvedValue(delivery()),
    findById: jest.fn().mockResolvedValue(delivery()),
    claim: jest.fn(),
    markSent: jest.fn(),
    markFailed: jest.fn(),
    markDead: jest.fn(),
    markSuppressed: jest.fn(),
    retry: jest.fn(),
    list: jest.fn(),
    findDueIds: jest.fn().mockResolvedValue([]),
    recoverStale: jest.fn().mockResolvedValue([]),
  };
  const suppressions = overrides.suppressions ?? {
    isSuppressed: jest.fn().mockResolvedValue(false),
    suppress: jest.fn(),
  };
  const email = overrides.email ?? {
    send: jest.fn().mockResolvedValue({ messageId: 'message-1' }),
    health: jest.fn(),
  };
  const jobs = overrides.jobs ?? {
    enqueue: jest.fn().mockResolvedValue('job-1'),
  };
  const events = overrides.events ?? {
    publish: jest.fn().mockResolvedValue(undefined),
    publishAll: jest.fn().mockResolvedValue(undefined),
  };
  const uow = overrides.uow ?? {
    run: jest.fn((work: (tx: unknown) => unknown) => work({})),
  };
  const metrics = overrides.metrics ?? { increment: jest.fn() };
  const service = new NotificationsService(
    configValue,
    renderer as never,
    deliveries as never,
    suppressions as never,
    { resolveStaffAlertRecipients: jest.fn() } as never,
    email as never,
    jobs as never,
    events as never,
    uow as never,
    metrics as never,
  );
  return {
    service,
    config: configValue,
    renderer,
    deliveries,
    suppressions,
    email,
    jobs,
    events,
    metrics,
  };
}

describe('NotificationsService', () => {
  it('persists a failed delivery when rendering fails and never enqueues', async () => {
    const failed = delivery({ status: 'failed', lastError: 'bad context' });
    const { service, renderer, deliveries, jobs } = build({
      renderer: {
        render: jest.fn(() => {
          throw new Error('bad context');
        }),
        definition: jest.fn(),
      },
      deliveries: {
        findByEventKey: jest.fn(),
        create: jest.fn().mockResolvedValue(failed),
      },
    });

    await expect(
      service.send({
        templateId: 'appointment-request-received',
        to: 'owner@example.com',
        context,
      }),
    ).resolves.toMatchObject({ status: 'failed', lastError: 'bad context' });
    expect(renderer.render).toHaveBeenCalled();
    expect(deliveries.create).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'failed',
        lastError: 'bad context',
        subject: 'Notification failed: appointment-request-received',
        nextAttemptAt: new Date('9999-12-31T23:59:59.999Z'),
      }),
    );
    expect(jobs.enqueue).not.toHaveBeenCalled();
  });

  it('reuses an existing delivery for the same event/template/recipient', async () => {
    const existing = delivery({ eventId: 'event-1' });
    const { service, deliveries, jobs } = build({
      deliveries: {
        findByEventKey: jest.fn().mockResolvedValue(existing),
        create: jest.fn(),
      },
    });

    await expect(
      service.send({
        templateId: 'appointment-request-received',
        to: 'Owner@Example.com',
        context,
        eventId: 'event-1',
      }),
    ).resolves.toMatchObject({
      id: 'dlv_00000000-0000-4000-8000-000000000001',
    });
    expect(deliveries.findByEventKey).toHaveBeenCalledWith(
      'event-1',
      'appointment-request-received',
      'owner@example.com',
    );
    expect(deliveries.create).not.toHaveBeenCalled();
    expect(jobs.enqueue).not.toHaveBeenCalled();
  });

  it('marks a transport success and publishes NotificationDelivered with the provider id', async () => {
    const claimed = delivery({ status: 'sending', attempts: 1 });
    const { service, deliveries, email, events, metrics } = build({
      deliveries: {
        claim: jest.fn().mockResolvedValue(claimed),
        markSent: jest.fn(),
      },
    });

    await service.processDelivery(claimed.id);

    expect(email.send).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'owner@example.com', subject: 'Subject' }),
    );
    expect(deliveries.markSent).toHaveBeenCalledWith(
      claimed.id,
      1,
      'message-1',
      expect.any(Date),
      expect.anything(),
    );
    const event = publishedEvent<NotificationDelivered>(events.publish);
    expect(event).toBeInstanceOf(NotificationDelivered);
    expect(event.payload).toMatchObject({
      deliveryId: 'dlv_00000000-0000-4000-8000-000000000001',
      status: 'sent',
      providerMessageId: 'message-1',
    });
    expect(metrics.increment).toHaveBeenCalledWith('notification_sent_total', {
      template: 'appointment-request-received',
    });
  });

  it('suppresses marketing mail in the worker before calling the adapter', async () => {
    const claimed = delivery({ status: 'sending', attempts: 1 });
    const { service, deliveries, email, events, renderer } = build({
      deliveries: {
        claim: jest.fn().mockResolvedValue(claimed),
        markSuppressed: jest.fn(),
      },
      suppressions: {
        isSuppressed: jest.fn().mockResolvedValue(true),
        suppress: jest.fn(),
      },
      renderer: {
        render: jest.fn(),
        definition: jest.fn().mockReturnValue({
          id: 'newsletter-welcome',
          marketing: true,
          newsletter: true,
        }),
      },
    });

    await service.processDelivery(claimed.id);

    expect(email.send).not.toHaveBeenCalled();
    expect(renderer.render).not.toHaveBeenCalled();
    expect(deliveries.markSuppressed).toHaveBeenCalledWith(
      claimed.id,
      'Address is suppressed for marketing mail.',
      expect.anything(),
    );
    const event = publishedEvent<NotificationDelivered>(events.publish);
    expect(event).toBeInstanceOf(NotificationDelivered);
    expect(event.payload).toMatchObject({ status: 'suppressed' });
  });

  it('retries with exponential backoff plus jitter', async () => {
    const claimed = delivery({ status: 'sending', attempts: 1 });
    const random = jest.spyOn(Math, 'random').mockReturnValue(0.5);
    const { service, deliveries, jobs, events } = build({
      deliveries: {
        claim: jest.fn().mockResolvedValue(claimed),
        markFailed: jest.fn(),
      },
      email: {
        send: jest.fn().mockRejectedValue(new Error('smtp down')),
        health: jest.fn(),
      },
    });

    await service.processDelivery(claimed.id);

    expect(deliveries.markFailed).toHaveBeenCalledWith(
      claimed.id,
      1,
      expect.any(Date),
      'smtp down',
    );
    const nextAttempt = mockArg<Date>(deliveries.markFailed, 0, 2);
    const delay = nextAttempt.getTime() - Date.now();
    expect(delay).toBeGreaterThanOrEqual(1000);
    expect(delay).toBeLessThanOrEqual(1250);
    expect(jobs.enqueue).toHaveBeenCalledWith(
      NOTIFICATION_DELIVERY_JOB,
      { deliveryId: claimed.id },
      expect.objectContaining({ startAfter: nextAttempt }),
    );
    expect(events.publish).not.toHaveBeenCalled();
    random.mockRestore();
  });

  it('moves a delivery to dead and raises NotificationDelivered + AlertRaised', async () => {
    const claimed = delivery({ status: 'sending', attempts: 3 });
    const { service, deliveries, events, metrics } = build({
      deliveries: {
        claim: jest.fn().mockResolvedValue(claimed),
        markDead: jest.fn(),
      },
      email: {
        send: jest.fn().mockRejectedValue(new Error('permanent failure')),
        health: jest.fn(),
      },
    });

    await service.processDelivery(claimed.id);

    expect(deliveries.markDead).toHaveBeenCalledWith(
      claimed.id,
      3,
      'permanent failure',
      expect.anything(),
    );
    const delivered = publishedEvent<NotificationDelivered>(events.publish, 0);
    const alert = publishedEvent<AlertRaised>(events.publish, 1);
    expect(delivered).toBeInstanceOf(NotificationDelivered);
    expect(delivered.payload).toMatchObject({
      status: 'dead',
      error: 'permanent failure',
    });
    expect(alert).toBeInstanceOf(AlertRaised);
    expect(metrics.increment).toHaveBeenCalledWith('notification_dead_total', {
      template: 'appointment-request-received',
    });
  });

  it('requeues stale sending leases and all due failed deliveries during sweep', async () => {
    const { service, jobs } = build({
      deliveries: {
        recoverStale: jest.fn().mockResolvedValue(['stale-1']),
        findDueIds: jest.fn().mockResolvedValue(['due-1']),
      },
    });

    await service.sweep();

    expect(jobs.enqueue).toHaveBeenNthCalledWith(
      1,
      NOTIFICATION_DELIVERY_JOB,
      { deliveryId: 'stale-1' },
      expect.anything(),
    );
    expect(jobs.enqueue).toHaveBeenNthCalledWith(
      2,
      NOTIFICATION_DELIVERY_JOB,
      { deliveryId: 'due-1' },
      expect.anything(),
    );
  });
});
