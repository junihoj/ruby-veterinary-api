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
  env.AUTH_TOKEN_SECRET = 'a-production-auth-token-secret';
  // M11: production refuses the mock gateway and requires Paystack + NGN.
  env.PAYMENT_PROVIDER = 'paystack';
  env.PAYSTACK_SECRET_KEY = 'sk_test_production';
  env.PAYSTACK_PUBLIC_KEY = 'pk_test_production';
  env.CLINIC_CURRENCY = 'NGN';
  env.OPENAI_API_KEY = 'sk-test-openai';
  env.LLM_EMBEDDING_MODEL_API_KEY = 'hf_test_embedding_key';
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

  it('requires the development auth token secret to change in production', () => {
    const env = productionEnv();
    env.AUTH_TOKEN_SECRET = 'dev-auth-token-secret-change-me';
    expect(() => buildAppConfig(env)).toThrow(
      /AUTH_TOKEN_SECRET must be changed/,
    );
  });

  it('validates M14 verification gates and export TTL bounds', () => {
    const invalidGate = new EnvVariables();
    invalidGate.REQUIRE_VERIFIED_EMAIL_FOR = 'rx,bogus';
    expect(() => buildAppConfig(invalidGate)).toThrow(/unknown value: bogus/);
    const disabled = new EnvVariables();
    disabled.REQUIRE_VERIFIED_EMAIL_FOR = '';
    expect(buildAppConfig(disabled).identity.requireVerifiedEmailFor).toEqual(
      [],
    );
    const tooLong = new EnvVariables();
    tooLong.DATA_EXPORT_URL_TTL_HOURS = '169';
    expect(() => buildAppConfig(tooLong)).toThrow(/DATA_EXPORT_URL_TTL_HOURS/);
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

describe('M15 resilience/security config', () => {
  it('requires a Hugging Face embedding key in production when AI is required', () => {
    const keyless = productionEnv();
    keyless.LLM_EMBEDDING_MODEL_API_KEY = '';
    expect(() => buildAppConfig(keyless)).toThrow(
      /LLM_EMBEDDING_MODEL_API_KEY is required/,
    );

    const offline = productionEnv();
    offline.LLM_EMBEDDING_PROVIDER = 'offline';
    expect(() => buildAppConfig(offline)).toThrow(
      /LLM_EMBEDDING_PROVIDER must be "huggingface"/,
    );
  });

  it('validates the embedding base URL and defaults to MiniLM', () => {
    const env = new EnvVariables();
    expect(buildAppConfig(env).ai).toMatchObject({
      embeddingProvider: 'huggingface',
      embeddingBaseUrl: 'https://router.huggingface.co/v1',
      embeddingModel: 'sentence-transformers/all-MiniLM-L6-v2',
    });

    const local = new EnvVariables();
    local.LLM_EMBEDDING_PROVIDER = 'tei';
    local.LLM_EMBEDDING_BASE_URL = 'http://localhost:8080/v1';
    local.LLM_EMBEDDING_MODEL_API_KEY = '';
    expect(buildAppConfig(local).ai).toMatchObject({
      embeddingProvider: 'tei',
      embeddingBaseUrl: 'http://localhost:8080/v1',
    });

    env.LLM_EMBEDDING_BASE_URL = 'not-a-url';
    expect(() => buildAppConfig(env)).toThrow(
      /LLM_EMBEDDING_BASE_URL must be an absolute/,
    );
  });

  it('requires OPENAI_API_KEY in production unless AI_REQUIRED=false', () => {
    const env = productionEnv();
    env.OPENAI_API_KEY = '';
    expect(() => buildAppConfig(env)).toThrow(/OPENAI_API_KEY is required/);
    env.AI_REQUIRED = 'false';
    expect(buildAppConfig(env).ai.required).toBe(false);
  });

  it('rejects wildcard or empty CORS origins in production', () => {
    const env = productionEnv();
    env.CORS_ORIGINS = '*';
    expect(() => buildAppConfig(env)).toThrow(/CORS_ORIGINS/);
    env.CORS_ORIGINS = '';
    expect(() => buildAppConfig(env)).toThrow(/CORS_ORIGINS/);
  });

  it('validates throttle store and REDIS_URL', () => {
    const env = new EnvVariables();
    env.THROTTLE_STORE = 'redis';
    env.REDIS_URL = '';
    expect(() => buildAppConfig(env)).toThrow(/REDIS_URL is required/);
    env.REDIS_URL = 'http://localhost:6379';
    expect(() => buildAppConfig(env)).toThrow(/redis:\/\//);
    env.REDIS_URL = 'redis://localhost:6379';
    expect(buildAppConfig(env).throttle).toEqual({
      store: 'redis',
      redisUrl: 'redis://localhost:6379',
    });
  });

  it('builds stale window and body limit', () => {
    const env = new EnvVariables();
    env.STALE_IF_ERROR_SECONDS = '3600';
    env.REQUEST_BODY_LIMIT_BYTES = '2048';
    const config = buildAppConfig(env);
    expect(config.cache.staleIfErrorSeconds).toBe(3600);
    expect(config.requestBodyLimitBytes).toBe(2048);
    expect(config.ai.required).toBe(true);
  });
});
