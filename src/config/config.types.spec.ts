import { buildAppConfig, EnvVariables, type AppConfig } from './config.types';

function productionEnv(): EnvVariables {
  const env = new EnvVariables();
  env.NODE_ENV = 'production';
  env.EMAIL_TRANSPORT = 'smtp';
  env.SMTP_HOST = 'smtp.example.com';
  env.SMTP_PORT = '587';
  env.SMTP_USER = 'mailer';
  env.SMTP_PASS = 'secret';
  env.EMAIL_FROM_ADDRESS = 'no-reply@example.com';
  env.NEWSLETTER_TOKEN_SECRET = 'a-production-secret';
  // M11: production refuses the mock gateway and requires Paystack + NGN.
  env.PAYMENT_PROVIDER = 'paystack';
  env.PAYSTACK_SECRET_KEY = 'sk_test_production';
  env.PAYSTACK_PUBLIC_KEY = 'pk_test_production';
  env.CLINIC_CURRENCY = 'NGN';
  return env;
}

describe('M9 email/newsletter config', () => {
  it('rejects the console transport in production', () => {
    const env = productionEnv();
    env.EMAIL_TRANSPORT = 'console';
    expect(() => buildAppConfig(env)).toThrow(/must be "smtp"/);
  });

  it('rejects the json transport in production', () => {
    const env = productionEnv();
    env.EMAIL_TRANSPORT = 'json';
    expect(() => buildAppConfig(env)).toThrow(/must be "smtp"/);
  });

  it('requires complete SMTP credentials in production', () => {
    const env = productionEnv();
    env.SMTP_PASS = '';
    expect(() => buildAppConfig(env)).toThrow(/SMTP_PASS is required/);
  });

  it('requires the development newsletter secret to change in production', () => {
    const env = productionEnv();
    env.NEWSLETTER_TOKEN_SECRET = 'dev-newsletter-token-secret-change-me';
    expect(() => buildAppConfig(env)).toThrow(
      /NEWSLETTER_TOKEN_SECRET must be changed/,
    );
  });

  it('treats DKIM settings as all-or-nothing', () => {
    const env = new EnvVariables();
    env.EMAIL_DKIM_DOMAIN = 'example.com';
    expect(() => buildAppConfig(env)).toThrow(
      /EMAIL_DKIM_DOMAIN, EMAIL_DKIM_SELECTOR, and EMAIL_DKIM_PRIVATE_KEY/,
    );
  });

  it('allows console mail outside production and builds SMTP in production', () => {
    const dev = new EnvVariables();
    dev.EMAIL_TRANSPORT = 'console';
    expect(buildAppConfig(dev).email.transport).toBe('console');

    const production = buildAppConfig(productionEnv());
    expect(production.email.transport).toBe('smtp');
    expect(production.email.smtp).toMatchObject({
      host: 'smtp.example.com',
      port: 587,
      secure: false,
      user: 'mailer',
      pass: 'secret',
    });
  });

  it('normalizes and deduplicates staff alert recipients', () => {
    const env = new EnvVariables();
    env.STAFF_ALERT_RECIPIENTS =
      ' FrontDesk@Example.com, ops@example.com,frontdesk@example.com ';
    const config: AppConfig = buildAppConfig(env);
    expect(config.email.staffAlertRecipients).toEqual([
      'frontdesk@example.com',
      'ops@example.com',
    ]);
  });

  it('rejects malformed staff alert recipients', () => {
    const env = new EnvVariables();
    env.STAFF_ALERT_RECIPIENTS = 'not-an-email';
    expect(() => buildAppConfig(env)).toThrow(
      /STAFF_ALERT_RECIPIENTS contains an invalid email/,
    );
  });
});
