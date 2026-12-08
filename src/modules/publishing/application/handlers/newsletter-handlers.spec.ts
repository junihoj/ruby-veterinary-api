import { buildAppConfig, EnvVariables } from '../../../../config/config.types';
import type { IntegrationEventPublisher } from '../../../../shared/integration/integration-event-publisher';
import { ConfirmNewsletterCommand } from '../commands/confirm-newsletter.command';
import { UnsubscribeNewsletterCommand } from '../commands/unsubscribe-newsletter.command';
import { NewsletterSubscribed } from '../events/newsletter-subscribed.event';
import { ConfirmNewsletterHandler } from './confirm-newsletter.handler';
import { UnsubscribeNewsletterHandler } from './unsubscribe-newsletter.handler';
import { NewsletterTokenService } from '../../infrastructure/services/newsletter-token.service';
import type { NewsletterRepository } from '../../infrastructure/repositories/newsletter.repository';

const subscriberId = '00000000-0000-4000-8000-000000000001';

function tokens(): NewsletterTokenService {
  const env = new EnvVariables();
  env.NEWSLETTER_TOKEN_SECRET = 'unit-test-secret';
  return new NewsletterTokenService(buildAppConfig(env));
}

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: subscriberId,
    email: 'mabel@example.com',
    status: 'pending',
    source: 'footer',
    consentedAt: new Date('2026-12-01T10:00:00.000Z'),
    confirmedAt: null,
    createdAt: new Date('2026-12-01T10:00:00.000Z'),
    updatedAt: new Date('2026-12-01T10:00:00.000Z'),
    ...overrides,
  };
}

function firstPublished<T>(publish: jest.Mock): T {
  const calls = publish.mock.calls as unknown[][];
  return calls[0]?.[0] as T;
}

function makeEvents() {
  const publish = jest.fn().mockResolvedValue(undefined);
  const publisher = {
    publish,
    publishAll: jest.fn().mockResolvedValue(undefined),
  } as unknown as IntegrationEventPublisher;
  return { publish, publisher };
}

const uow = {
  run: jest.fn((work: (tx: unknown) => unknown) => work({})),
} as never;

describe('ConfirmNewsletterHandler', () => {
  beforeEach(() => jest.clearAllMocks());

  it('confirms a pending subscriber and emits NewsletterSubscribed with the unsubscribe URL', async () => {
    const pending = row();
    const confirmed = row({
      status: 'confirmed',
      confirmedAt: new Date('2026-12-02T10:00:00.000Z'),
    });
    const tokensService = tokens();
    const token = tokensService.createConfirmToken(pending);
    const confirm = jest.fn().mockResolvedValue(confirmed);
    const subscribers = {
      findById: jest.fn().mockResolvedValue(pending),
      confirm,
    } as unknown as NewsletterRepository;
    const { publish, publisher } = makeEvents();
    const handler = new ConfirmNewsletterHandler(
      subscribers,
      tokensService,
      publisher,
      uow,
    );

    await expect(
      handler.execute(new ConfirmNewsletterCommand(token)),
    ).resolves.toEqual({ email: 'mabel@example.com', status: 'confirmed' });
    expect(confirm).toHaveBeenCalledWith(subscriberId, expect.anything());
    const event = firstPublished<NewsletterSubscribed>(publish);
    expect(event).toBeInstanceOf(NewsletterSubscribed);
    expect(event.payload).toMatchObject({
      subscriberId: `nls_${subscriberId}`,
      email: 'mabel@example.com',
      source: 'footer',
    });
    expect(event.payload.unsubscribeUrl).toMatch(
      /^http:\/\/localhost:3000\/api\/v1\/newsletter\/unsubscribe\?token=/,
    );
  });

  it('returns the confirmed subscription without emitting twice', async () => {
    const confirmed = row({ status: 'confirmed' });
    const tokensService = tokens();
    const token = tokensService.createConfirmToken(confirmed);
    const confirm = jest.fn();
    const subscribers = {
      findById: jest.fn().mockResolvedValue(confirmed),
      confirm,
    } as unknown as NewsletterRepository;
    const { publish, publisher } = makeEvents();
    const handler = new ConfirmNewsletterHandler(
      subscribers,
      tokensService,
      publisher,
      uow,
    );

    await expect(
      handler.execute(new ConfirmNewsletterCommand(token)),
    ).resolves.toEqual({ email: 'mabel@example.com', status: 'confirmed' });
    expect(confirm).not.toHaveBeenCalled();
    expect(publish).not.toHaveBeenCalled();
  });

  it.each([
    ['tampered', 'not-a-token'],
    ['wrong purpose', null],
  ])('rejects a %s token as INVALID_TOKEN', async (_label, token) => {
    const pending = row();
    const tokensService = tokens();
    const confirm = jest.fn();
    const subscribers = {
      findById: jest.fn().mockResolvedValue(pending),
      confirm,
    } as unknown as NewsletterRepository;
    const { publish, publisher } = makeEvents();
    const handler = new ConfirmNewsletterHandler(
      subscribers,
      tokensService,
      publisher,
      uow,
    );
    const supplied = token ?? tokensService.createUnsubscribeToken(pending);

    await expect(
      handler.execute(new ConfirmNewsletterCommand(supplied)),
    ).rejects.toMatchObject({
      status: 400,
      response: { code: 'INVALID_TOKEN' },
    });
    expect(confirm).not.toHaveBeenCalled();
    expect(publish).not.toHaveBeenCalled();
  });

  it('rejects a stale token after re-subscription', async () => {
    const pending = row();
    const tokensService = tokens();
    const token = tokensService.createConfirmToken(pending);
    const confirm = jest.fn();
    const subscribers = {
      findById: jest
        .fn()
        .mockResolvedValue(
          row({ consentedAt: new Date('2026-12-03T10:00:00.000Z') }),
        ),
      confirm,
    } as unknown as NewsletterRepository;
    const { publisher } = makeEvents();
    const handler = new ConfirmNewsletterHandler(
      subscribers,
      tokensService,
      publisher,
      uow,
    );

    await expect(
      handler.execute(new ConfirmNewsletterCommand(token)),
    ).rejects.toMatchObject({ status: 400 });
    expect(confirm).not.toHaveBeenCalled();
  });
});

describe('UnsubscribeNewsletterHandler', () => {
  beforeEach(() => jest.clearAllMocks());

  it('unsubscribes and suppresses marketing mail for a valid token', async () => {
    const confirmed = row({ status: 'confirmed' });
    const tokensService = tokens();
    const token = tokensService.createUnsubscribeToken(confirmed);
    const unsubscribe = jest
      .fn()
      .mockResolvedValue(row({ status: 'unsubscribed' }));
    const subscribers = {
      findById: jest.fn().mockResolvedValue(confirmed),
      unsubscribe,
    } as unknown as NewsletterRepository;
    const notifications = {
      suppressMarketing: jest.fn().mockResolvedValue(undefined),
    } as never;
    const handler = new UnsubscribeNewsletterHandler(
      subscribers,
      tokensService,
      notifications,
      uow,
    );

    await expect(
      handler.execute(new UnsubscribeNewsletterCommand(token)),
    ).resolves.toEqual({ status: 'unsubscribed' });
    expect(unsubscribe).toHaveBeenCalledWith(subscriberId, expect.anything());
    expect(
      (notifications as unknown as { suppressMarketing: jest.Mock })
        .suppressMarketing,
    ).toHaveBeenCalledWith('mabel@example.com', 'newsletter_unsubscribe');
  });

  it('re-upserts suppression even when the subscriber is already unsubscribed', async () => {
    const unsubscribed = row({ status: 'unsubscribed' });
    const tokensService = tokens();
    const token = tokensService.createUnsubscribeToken(unsubscribed);
    const unsubscribe = jest.fn();
    const subscribers = {
      findById: jest.fn().mockResolvedValue(unsubscribed),
      unsubscribe,
    } as unknown as NewsletterRepository;
    const notifications = {
      suppressMarketing: jest.fn().mockResolvedValue(undefined),
    } as never;
    const handler = new UnsubscribeNewsletterHandler(
      subscribers,
      tokensService,
      notifications,
      uow,
    );

    await expect(
      handler.execute(new UnsubscribeNewsletterCommand(token)),
    ).resolves.toEqual({ status: 'unsubscribed' });
    expect(unsubscribe).not.toHaveBeenCalled();
    expect(
      (notifications as unknown as { suppressMarketing: jest.Mock })
        .suppressMarketing,
    ).toHaveBeenCalled();
  });

  it('is neutral for tampered, expired-purpose, or missing subscriber tokens', async () => {
    const tokensService = tokens();
    const findById = jest.fn().mockResolvedValue(null);
    const subscribers = {
      findById,
      unsubscribe: jest.fn(),
    } as unknown as NewsletterRepository;
    const notifications = {
      suppressMarketing: jest.fn().mockResolvedValue(undefined),
    } as never;
    const handler = new UnsubscribeNewsletterHandler(
      subscribers,
      tokensService,
      notifications,
      uow,
    );

    await expect(
      handler.execute(new UnsubscribeNewsletterCommand('tampered')),
    ).resolves.toEqual({ status: 'unsubscribed' });
    expect(findById).not.toHaveBeenCalled();
    expect(
      (notifications as unknown as { suppressMarketing: jest.Mock })
        .suppressMarketing,
    ).not.toHaveBeenCalled();
  });
});
