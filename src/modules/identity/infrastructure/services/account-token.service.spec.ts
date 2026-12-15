import { buildAppConfig, EnvVariables } from '../../../../config/config.types';
import { AccountTokenService } from './account-token.service';

function service(overrides: Partial<EnvVariables> = {}): AccountTokenService {
  const env = new EnvVariables();
  env.NODE_ENV = 'test';
  env.JOBS_ENABLED = 'false';
  Object.assign(env, overrides);
  return new AccountTokenService(buildAppConfig(env));
}

describe('AccountTokenService', () => {
  const userId = '11111111-2222-4333-8444-555555555555';

  it('issues a signed token with purpose-bound URL and stores only the hash', () => {
    const tokens = service();
    const issued = tokens.issue(userId, 'email_verify');
    expect(issued.url).toContain('/verify-email?token=');
    expect(issued.tokenHash).toHaveLength(64);
    expect(issued.tokenHash).not.toBe(issued.token);

    const payload = tokens.verify(issued.token, 'email_verify');
    expect(payload).toMatchObject({ sub: userId, purpose: 'email_verify' });
    expect(payload?.jti).toBe(issued.jti);

    const reset = tokens.issue(userId, 'password_reset');
    expect(reset.url).toContain('/reset-password?token=');
  });

  it('rejects wrong purpose, tampered, and expired tokens', () => {
    const tokens = service();
    const issued = tokens.issue(userId, 'password_reset');

    expect(tokens.verify(issued.token, 'email_verify')).toBeNull();
    expect(tokens.verify(`${issued.token}x`, 'password_reset')).toBeNull();
    expect(tokens.verify('not-a-token', 'password_reset')).toBeNull();

    const now = Date.now();
    const spy = jest.spyOn(Date, 'now').mockReturnValue(now + 31 * 60 * 1000);
    try {
      const reset = tokens.issue(userId, 'password_reset');
      const spyLater = jest
        .spyOn(Date, 'now')
        .mockReturnValue(now + 62 * 60 * 1000);
      expect(tokens.verify(reset.token, 'password_reset')).toBeNull();
      spyLater.mockRestore();
    } finally {
      spy.mockRestore();
    }
  });

  it('uses configured TTLs', () => {
    const tokens = service({
      PASSWORD_RESET_TTL_MINUTES: '15',
      EMAIL_VERIFICATION_TTL_HOURS: '2',
    });
    const now = 1_700_000_000_000;
    const spy = jest.spyOn(Date, 'now').mockReturnValue(now);
    try {
      const reset = tokens.issue(userId, 'password_reset');
      const verify = tokens.issue(userId, 'email_verify');
      expect(reset.expiresAt.getTime()).toBe(now + 15 * 60 * 1000);
      expect(verify.expiresAt.getTime()).toBe(now + 2 * 60 * 60 * 1000);
    } finally {
      spy.mockRestore();
    }
  });
});
