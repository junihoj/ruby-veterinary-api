import { buildAppConfig, EnvVariables } from '../../../../config/config.types';
import {
  InvalidNewsletterTokenError,
  NewsletterTokenService,
} from './newsletter-token.service';

function service(): NewsletterTokenService {
  const env = new EnvVariables();
  env.NEWSLETTER_TOKEN_SECRET = 'unit-test-secret';
  env.NEWSLETTER_CONFIRM_TTL_HOURS = '48';
  env.NEWSLETTER_UNSUBSCRIBE_TTL_HOURS = '720';
  return new NewsletterTokenService(buildAppConfig(env));
}

const subscriber = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'Mabel@Example.com',
  consentedAt: new Date('2026-12-01T10:00:00.000Z'),
};

describe('NewsletterTokenService', () => {
  const tokens = service();

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('signs and verifies a confirmation token', () => {
    const token = tokens.createConfirmToken(subscriber);
    const claims = tokens.verify(token, 'newsletter-confirm', {
      subscriberId: subscriber.id,
      email: subscriber.email,
      consentVersion: subscriber.consentedAt.toISOString(),
    });
    expect(claims).toMatchObject({
      v: 1,
      sub: subscriber.id,
      email: 'mabel@example.com',
      purpose: 'newsletter-confirm',
      cv: subscriber.consentedAt.toISOString(),
    });
  });

  it('rejects an expired token', () => {
    const token = tokens.createConfirmToken(subscriber);
    jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 49 * 3600 * 1000);
    expect(() => tokens.verify(token, 'newsletter-confirm')).toThrow(
      InvalidNewsletterTokenError,
    );
  });

  it('rejects a tampered signature or payload', () => {
    const token = tokens.createConfirmToken(subscriber);
    const tampered = `${token.slice(0, -1)}${token.endsWith('a') ? 'b' : 'a'}`;
    expect(() => tokens.verify(tampered, 'newsletter-confirm')).toThrow(
      InvalidNewsletterTokenError,
    );
    expect(() => tokens.verify(token, 'newsletter-unsubscribe')).toThrow(
      InvalidNewsletterTokenError,
    );
  });

  it('rejects a mismatched subscriber, email, or consent version', () => {
    const token = tokens.createConfirmToken(subscriber);
    expect(() =>
      tokens.verify(token, 'newsletter-confirm', {
        subscriberId: '00000000-0000-4000-8000-000000000002',
      }),
    ).toThrow(InvalidNewsletterTokenError);
    expect(() =>
      tokens.verify(token, 'newsletter-confirm', {
        email: 'other@example.com',
      }),
    ).toThrow(InvalidNewsletterTokenError);
    expect(() =>
      tokens.verify(token, 'newsletter-confirm', {
        consentVersion: '2026-12-02T10:00:00.000Z',
      }),
    ).toThrow(InvalidNewsletterTokenError);
  });

  it('builds absolute confirm and unsubscribe URLs', () => {
    const confirm = tokens.confirmUrl(tokens.createConfirmToken(subscriber));
    const unsubscribe = tokens.unsubscribeUrl(
      tokens.createUnsubscribeToken(subscriber),
    );
    expect(confirm).toMatch(
      /^http:\/\/localhost:3000\/api\/v1\/newsletter\/confirm\?token=/,
    );
    expect(unsubscribe).toMatch(
      /^http:\/\/localhost:3000\/api\/v1\/newsletter\/unsubscribe\?token=/,
    );
  });
});
