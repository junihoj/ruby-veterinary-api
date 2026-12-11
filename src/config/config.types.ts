import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Min,
} from 'class-validator';

/**
 * Validated environment schema (§9). No hardcoded secrets or URLs; every value
 * is checked at boot and exposed as a frozen, typed object.
 */
export class EnvVariables {
  @IsString()
  DATABASE_URL: string;

  @IsOptional()
  @IsIn(['development', 'test', 'production'])
  NODE_ENV: string = 'development';

  @IsOptional()
  @IsString()
  PORT: string = '3000';

  // ADR-0011 — separate signing secrets for access and refresh tokens.
  @IsString()
  JWT_ACCESS_SECRET: string;

  @IsString()
  JWT_REFRESH_SECRET: string;

  @IsOptional()
  @IsInt()
  @Min(60)
  JWT_ACCESS_TTL_SECONDS: number = 900; // 15 min

  @IsOptional()
  @IsInt()
  @Min(60)
  JWT_REFRESH_TTL_SECONDS: number = 60 * 60 * 24 * 30; // 30 days

  @IsOptional()
  @IsIn(['true', 'false'])
  SWAGGER_ENABLED: string = 'true';

  // M4 — intake form alert destination (ADR-0013: console adapter prints
  // until an SMTP provider is chosen; this is the `to` the adapter uses).
  @IsOptional()
  @IsString()
  FORM_ALERT_EMAIL: string = 'frontdesk@ruby-veterinary.example.com';

  @IsOptional()
  @IsString()
  CORS_ORIGINS: string = 'http://localhost:3001,http://localhost:3000';

  // ADR-0016 — S3-compatible object storage (SeaweedFS in dev). Optional:
  // endpoints that do not use it boot fine; the storage adapter fails
  // closed with a clear error when called unconfigured.
  @IsOptional()
  @IsString()
  S3_ENDPOINT?: string;

  @IsOptional()
  @IsString()
  S3_ACCESS_KEY?: string;

  @IsOptional()
  @IsString()
  S3_SECRET_KEY?: string;

  // Shared secret for inbound payment webhooks (X-Provider-Signature HMAC).
  // Optional like S3_*: the webhook endpoint fails closed (401) when unset.
  @IsOptional()
  @IsString()
  PAYMENT_WEBHOOK_SECRET?: string;

  // M3b — subscription auto-refill tick (ms). 0 disables the in-process
  // timer; the default runs it every minute in dev/prod. E2E forces 0 via
  // test/setup-env.ts so auto-orders never race assertions. Kept as a
  // string like other env-typed values (no implicit conversion at boot).
  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'SUBSCRIPTIONS_TICK_MS must be a non-negative integer.',
  })
  SUBSCRIPTIONS_TICK_MS: string = '60000';

  // -------------------------------------------------------------------------
  // M6a — hybrid messaging + RAG AI assistant (ADR-0017)
  // -------------------------------------------------------------------------

  // Dedicated least-privilege connection for the `ai_kb` schema. Optional so
  // the app boots without the AI feature configured (the module fails closed
  // with a clear "AI unavailable" reply rather than crashing the process).
  @IsOptional()
  @IsString()
  AI_KB_DATABASE_URL?: string;

  @IsOptional()
  @IsString()
  OPENAI_API_KEY?: string;

  @IsOptional()
  @IsString()
  LLM_PROVIDER: string = 'openai';

  @IsOptional()
  @IsString()
  LLM_CHAT_MODEL: string = 'gpt-4o-mini';

  @IsOptional()
  @IsString()
  LLM_EMBEDDING_MODEL: string = 'text-embedding-3-small';

  @IsOptional()
  @Matches(/^\d+$/, { message: 'LLM_TIMEOUT_MS must be an integer.' })
  LLM_TIMEOUT_MS: string = '20000';

  @IsOptional()
  @Matches(/^\d+$/, { message: 'RAG_TOP_K must be an integer.' })
  RAG_TOP_K: string = '5';

  @IsOptional()
  @Matches(/^\d+(\.\d+)?$/, { message: 'RAG_MIN_SCORE must be a number.' })
  RAG_MIN_SCORE: string = '0.35';

  @IsOptional()
  @IsIn(['true', 'false'])
  OCR_ENABLED: string = 'false';

  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'CHAT_SESSION_TTL_MINUTES must be an integer.',
  })
  CHAT_SESSION_TTL_MINUTES: string = '45';

  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'CHAT_HANDOFF_RETENTION_HOURS must be an integer.',
  })
  CHAT_HANDOFF_RETENTION_HOURS: string = '24';

  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'CHAT_MAX_MESSAGE_CHARS must be an integer.',
  })
  CHAT_MAX_MESSAGE_CHARS: string = '2000';

  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'CHAT_MAX_MESSAGES_PER_SESSION must be an integer.',
  })
  CHAT_MAX_MESSAGES_PER_SESSION: string = '60';

  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'CHAT_RATE_PER_IP_PER_MIN must be an integer.',
  })
  CHAT_RATE_PER_IP_PER_MIN: string = '20';

  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'CHAT_RATE_PER_SESSION_PER_MIN must be an integer.',
  })
  CHAT_RATE_PER_SESSION_PER_MIN: string = '10';

  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'CHAT_DAILY_REQUEST_CAP must be an integer.',
  })
  CHAT_DAILY_REQUEST_CAP: string = '2000';

  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'CHAT_DAILY_TOKEN_CAP must be an integer.',
  })
  CHAT_DAILY_TOKEN_CAP: string = '2000000';

  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'CHAT_SWEEPER_TICK_MS must be a non-negative integer.',
  })
  CHAT_SWEEPER_TICK_MS: string = '300000';

  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'AI_INGESTION_TICK_MS must be a non-negative integer.',
  })
  AI_INGESTION_TICK_MS: string = '10000';

  @IsOptional()
  @IsString()
  CLINIC_PHONE: string = '+2348139640640';

  @IsOptional()
  @IsString()
  CLINIC_CONTACT_URL: string = 'https://ruby-veterinary.com';

  @IsOptional()
  @IsString()
  CLINIC_BOOKING_URL: string = 'https://calendly.com/ezeonyekachukwu97/30min';

  @IsOptional()
  @IsIn(['true', 'false'])
  TRUST_PROXY: string = 'false';

  // Telegram handoff (M6b). Empty until the provider is wired; the webhook
  // route fails closed (401) when the secret is unset.
  @IsOptional()
  @IsString()
  TELEGRAM_BOT_TOKEN?: string;

  @IsOptional()
  @IsString()
  TELEGRAM_FORUM_GROUP_ID?: string;

  @IsOptional()
  @IsString()
  TELEGRAM_WEBHOOK_SECRET?: string;

  // Bot API origin. Defaults to the public Telegram API; tests point this at a
  // local mock server so the real adapter code path is exercised offline.
  @IsOptional()
  @IsString()
  TELEGRAM_API_BASE_URL?: string;

  // Optional Turnstile challenge; no-op when unset (api-specification §Rate).
  @IsOptional()
  @IsString()
  TURNSTILE_SECRET_KEY?: string;

  // -------------------------------------------------------------------------
  // M8 — platform foundation
  // -------------------------------------------------------------------------

  @IsOptional()
  @IsIn(['true', 'false'])
  JOBS_ENABLED: string = 'true';

  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'OUTBOX_POLL_MS must be a non-negative integer.',
  })
  OUTBOX_POLL_MS: string = '1000';

  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'OUTBOX_BATCH_SIZE must be a positive integer.',
  })
  OUTBOX_BATCH_SIZE: string = '25';

  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'OUTBOX_MAX_ATTEMPTS must be a positive integer.',
  })
  OUTBOX_MAX_ATTEMPTS: string = '10';

  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'AUDIT_MAX_DIFF_BYTES must be a non-negative integer.',
  })
  AUDIT_MAX_DIFF_BYTES: string = '8192';

  @IsOptional()
  @IsIn(['true', 'false'])
  METRICS_ENABLED: string = 'true';

  @IsOptional()
  @IsString()
  METRICS_TOKEN?: string;

  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'CACHE_TTL_SECONDS must be a non-negative integer.',
  })
  CACHE_TTL_SECONDS: string = '60';

  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'CACHE_MAX_ENTRIES must be a positive integer.',
  })
  CACHE_MAX_ENTRIES: string = '1000';

  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'IDEMPOTENCY_RETENTION_HOURS must be a positive integer.',
  })
  IDEMPOTENCY_RETENTION_HOURS: string = '24';

  // -------------------------------------------------------------------------
  // M9 — notifications (Nodemailer + Handlebars)
  // -------------------------------------------------------------------------

  @IsOptional()
  @IsIn(['smtp', 'console', 'json'])
  EMAIL_TRANSPORT: string = 'console';

  @IsOptional()
  @IsString()
  SMTP_HOST?: string;

  @IsOptional()
  @Matches(/^\d+$/, { message: 'SMTP_PORT must be an integer.' })
  SMTP_PORT: string = '587';

  @IsOptional()
  @IsIn(['true', 'false'])
  SMTP_SECURE: string = 'false';

  @IsOptional()
  @IsString()
  SMTP_USER?: string;

  @IsOptional()
  @IsString()
  SMTP_PASS?: string;

  @IsOptional()
  @IsString()
  EMAIL_FROM_NAME: string = 'Ruby Veterinary Clinic';

  @IsOptional()
  @IsString()
  EMAIL_FROM_ADDRESS: string = 'no-reply@ruby-veterinary.example.com';

  @IsOptional()
  @IsString()
  EMAIL_REPLY_TO?: string;

  @IsOptional()
  @IsString()
  APP_PUBLIC_URL: string = 'http://localhost:3000';

  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'EMAIL_MAX_ATTEMPTS must be a positive integer.',
  })
  EMAIL_MAX_ATTEMPTS: string = '5';

  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'EMAIL_RETRY_BASE_MS must be a positive integer.',
  })
  EMAIL_RETRY_BASE_MS: string = '30000';

  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'EMAIL_RETRY_MAX_MS must be a positive integer.',
  })
  EMAIL_RETRY_MAX_MS: string = '3600000';

  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'EMAIL_LEASE_SECONDS must be a positive integer.',
  })
  EMAIL_LEASE_SECONDS: string = '300';

  @IsOptional()
  @IsString()
  STAFF_ALERT_RECIPIENTS: string = '';

  @IsOptional()
  @IsString()
  EMAIL_DKIM_DOMAIN?: string;

  @IsOptional()
  @IsString()
  EMAIL_DKIM_SELECTOR?: string;

  @IsOptional()
  @IsString()
  EMAIL_DKIM_PRIVATE_KEY?: string;

  @IsOptional()
  @IsString()
  NEWSLETTER_TOKEN_SECRET: string = 'dev-newsletter-token-secret-change-me';

  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'NEWSLETTER_CONFIRM_TTL_HOURS must be a positive integer.',
  })
  NEWSLETTER_CONFIRM_TTL_HOURS: string = '48';

  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'NEWSLETTER_UNSUBSCRIBE_TTL_HOURS must be a positive integer.',
  })
  NEWSLETTER_UNSUBSCRIBE_TTL_HOURS: string = '720';

  @IsOptional()
  @IsString()
  NEWSLETTER_CONFIRM_REDIRECT_URL: string =
    'http://localhost:3001/newsletter/confirmed';

  @IsOptional()
  @IsString()
  NEWSLETTER_UNSUBSCRIBE_REDIRECT_URL: string =
    'http://localhost:3001/newsletter/unsubscribed';

  @IsOptional()
  @IsString()
  CLINIC_NAME: string = 'Ruby Veterinary Clinic';

  @IsOptional()
  @IsString()
  CLINIC_ADDRESS: string = '1 Ruby Lane, London, GB';

  @IsOptional()
  @IsString()
  CLINIC_EMAIL?: string;

  @IsOptional()
  @IsString()
  CLINIC_TIMEZONE: string = 'Europe/London';

  @IsOptional()
  @IsString()
  CLINIC_LOGO_URL?: string;

  // -------------------------------------------------------------------------
  // M10 — operations alerts, dashboard, and monitoring jobs
  // -------------------------------------------------------------------------

  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'PHARMACY_SLA_HOURS must be a positive integer.',
  })
  PHARMACY_SLA_HOURS: string = '24';

  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'LOW_STOCK_DEFAULT_THRESHOLD must be a non-negative integer.',
  })
  LOW_STOCK_DEFAULT_THRESHOLD: string = '5';

  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'OPS_DASHBOARD_CACHE_SECONDS must be a positive integer.',
  })
  OPS_DASHBOARD_CACHE_SECONDS: string = '30';
}

export interface S3Config {
  endpoint: string;
  accessKey: string;
  secretKey: string;
}

export interface AiConfig {
  /** Dedicated least-privilege connection for `ai_kb` (no Prisma). */
  kbDatabaseUrl?: string;
  openAiApiKey?: string;
  llmProvider: string;
  chatModel: string;
  embeddingModel: string;
  llmTimeoutMs: number;
  ragTopK: number;
  ragMinScore: number;
  ocrEnabled: boolean;
  ingestionTickMs: number;
}

export interface ChatConfig {
  sessionTtlMinutes: number;
  handoffRetentionHours: number;
  maxMessageChars: number;
  maxMessagesPerSession: number;
  ratePerIpPerMin: number;
  ratePerSessionPerMin: number;
  dailyRequestCap: number;
  dailyTokenCap: number;
  sweeperTickMs: number;
}

export interface ClinicContactConfig {
  name: string;
  address: string;
  /** Empty when unset; always present so strict templates never miss a field. */
  email: string;
  timezone: string;
  /** Empty when unset; always present so strict templates never miss a field. */
  logoUrl: string;
  phone: string;
  contactUrl: string;
  bookingUrl: string;
}

export type EmailTransport = 'smtp' | 'console' | 'json';

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user?: string;
  pass?: string;
}

export interface DkimConfig {
  domain: string;
  selector: string;
  privateKey: string;
}

export interface EmailConfig {
  transport: EmailTransport;
  fromName: string;
  fromAddress: string;
  replyTo?: string;
  appPublicUrl: string;
  smtp?: SmtpConfig;
  dkim?: DkimConfig;
  maxAttempts: number;
  retryBaseMs: number;
  retryMaxMs: number;
  leaseSeconds: number;
  staffAlertRecipients: string[];
}

export interface NewsletterConfig {
  tokenSecret: string;
  confirmTtlHours: number;
  unsubscribeTtlHours: number;
  confirmRedirectUrl: string;
  unsubscribeRedirectUrl: string;
}

export interface TelegramConfig {
  botToken: string;
  forumGroupId: string;
  webhookSecret: string;
  apiBaseUrl: string;
}

export interface JobsConfig {
  enabled: boolean;
  pollMs: number;
  batchSize: number;
  maxAttempts: number;
}

export interface MetricsConfig {
  enabled: boolean;
  token?: string;
}

export interface CacheConfig {
  ttlSeconds: number;
  maxEntries: number;
}

export interface OperationsConfig {
  pharmacySlaHours: number;
  lowStockDefaultThreshold: number;
  dashboardCacheSeconds: number;
}

export interface AppConfig {
  databaseUrl: string;
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  jwtAccessSecret: string;
  jwtRefreshSecret: string;
  jwtAccessTtlSeconds: number;
  jwtRefreshTtlSeconds: number;
  swaggerEnabled: boolean;
  corsOrigins: string[];
  s3?: S3Config;
  paymentWebhookSecret?: string;
  subscriptionsTickMs: number;
  formAlertEmail: string;
  ai: AiConfig;
  chat: ChatConfig;
  clinic: ClinicContactConfig;
  email: EmailConfig;
  newsletter: NewsletterConfig;
  telegram?: TelegramConfig;
  trustProxy: boolean;
  turnstileSecret?: string;
  jobs: JobsConfig;
  metrics: MetricsConfig;
  cache: CacheConfig;
  auditMaxDiffBytes: number;
  idempotencyRetentionHours: number;
  operations: OperationsConfig;
}

const DEV_NEWSLETTER_TOKEN_SECRET = 'dev-newsletter-token-secret-change-me';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function requireAbsoluteUrl(name: string, value: string): void {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`${name} must be an absolute URL.`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`${name} must use http or https.`);
  }
}

function parseStaffAlertRecipients(value: string): string[] {
  const recipients = value
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry.length > 0);
  const invalid = recipients.find((entry) => !EMAIL_RE.test(entry));
  if (invalid) {
    throw new Error(
      `STAFF_ALERT_RECIPIENTS contains an invalid email address: ${invalid}`,
    );
  }
  return [...new Set(recipients)];
}

function requirePositiveInt(
  name: string,
  raw: string,
  max = Number.MAX_SAFE_INTEGER,
): void {
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0 || value > max) {
    throw new Error(`${name} must be a positive integer.`);
  }
}

/**
 * Production mail is deliberately fail-closed: a console or JSON transport is
 * never allowed, and SMTP must be complete. Readiness still reports SMTP as
 * degraded rather than taking the API down when the server is unreachable.
 */
function assertEmailConfig(env: EnvVariables): void {
  const transport = env.EMAIL_TRANSPORT as EmailTransport;
  if (env.NODE_ENV === 'production') {
    if (transport !== 'smtp') {
      throw new Error(
        'EMAIL_TRANSPORT must be "smtp" in production; console/json are development transports.',
      );
    }
    for (const [name, value] of [
      ['SMTP_HOST', env.SMTP_HOST],
      ['SMTP_USER', env.SMTP_USER],
      ['SMTP_PASS', env.SMTP_PASS],
      ['EMAIL_FROM_ADDRESS', env.EMAIL_FROM_ADDRESS],
    ] as const) {
      if (!value || value.trim().length === 0) {
        throw new Error(`${name} is required in production.`);
      }
    }
    if (env.NEWSLETTER_TOKEN_SECRET === DEV_NEWSLETTER_TOKEN_SECRET) {
      throw new Error(
        'NEWSLETTER_TOKEN_SECRET must be changed from its development default in production.',
      );
    }
  }

  if (transport === 'smtp') {
    if (!env.SMTP_HOST || env.SMTP_HOST.trim().length === 0) {
      throw new Error('SMTP_HOST is required when EMAIL_TRANSPORT=smtp.');
    }
    if (Boolean(env.SMTP_USER) !== Boolean(env.SMTP_PASS)) {
      throw new Error('SMTP_USER and SMTP_PASS must be set together.');
    }
  }

  requirePositiveInt('SMTP_PORT', env.SMTP_PORT, 65_535);
  requirePositiveInt('EMAIL_MAX_ATTEMPTS', env.EMAIL_MAX_ATTEMPTS, 100);
  requirePositiveInt('EMAIL_RETRY_BASE_MS', env.EMAIL_RETRY_BASE_MS);
  requirePositiveInt('EMAIL_RETRY_MAX_MS', env.EMAIL_RETRY_MAX_MS);
  requirePositiveInt('EMAIL_LEASE_SECONDS', env.EMAIL_LEASE_SECONDS);
  requirePositiveInt(
    'NEWSLETTER_CONFIRM_TTL_HOURS',
    env.NEWSLETTER_CONFIRM_TTL_HOURS,
    24 * 365,
  );
  requirePositiveInt(
    'NEWSLETTER_UNSUBSCRIBE_TTL_HOURS',
    env.NEWSLETTER_UNSUBSCRIBE_TTL_HOURS,
    24 * 365,
  );

  if (!EMAIL_RE.test(env.EMAIL_FROM_ADDRESS)) {
    throw new Error('EMAIL_FROM_ADDRESS must be a valid email address.');
  }
  if (env.EMAIL_REPLY_TO && !EMAIL_RE.test(env.EMAIL_REPLY_TO)) {
    throw new Error('EMAIL_REPLY_TO must be a valid email address.');
  }
  if (env.CLINIC_EMAIL && !EMAIL_RE.test(env.CLINIC_EMAIL)) {
    throw new Error('CLINIC_EMAIL must be a valid email address.');
  }

  const dkim = [
    env.EMAIL_DKIM_DOMAIN,
    env.EMAIL_DKIM_SELECTOR,
    env.EMAIL_DKIM_PRIVATE_KEY,
  ];
  const dkimSet = dkim.filter((part) => Boolean(part && part.trim())).length;
  if (dkimSet > 0 && dkimSet < 3) {
    throw new Error(
      'EMAIL_DKIM_DOMAIN, EMAIL_DKIM_SELECTOR, and EMAIL_DKIM_PRIVATE_KEY must be set together.',
    );
  }

  requireAbsoluteUrl('APP_PUBLIC_URL', env.APP_PUBLIC_URL);
  requireAbsoluteUrl(
    'NEWSLETTER_CONFIRM_REDIRECT_URL',
    env.NEWSLETTER_CONFIRM_REDIRECT_URL,
  );
  requireAbsoluteUrl(
    'NEWSLETTER_UNSUBSCRIBE_REDIRECT_URL',
    env.NEWSLETTER_UNSUBSCRIBE_REDIRECT_URL,
  );
  parseStaffAlertRecipients(env.STAFF_ALERT_RECIPIENTS);
}

export function buildAppConfig(env: EnvVariables): AppConfig {
  assertEmailConfig(env);
  const s3 =
    env.S3_ENDPOINT && env.S3_ACCESS_KEY && env.S3_SECRET_KEY
      ? {
          endpoint: env.S3_ENDPOINT,
          accessKey: env.S3_ACCESS_KEY,
          secretKey: env.S3_SECRET_KEY,
        }
      : undefined;

  const telegram =
    env.TELEGRAM_BOT_TOKEN &&
    env.TELEGRAM_FORUM_GROUP_ID &&
    env.TELEGRAM_WEBHOOK_SECRET
      ? {
          botToken: env.TELEGRAM_BOT_TOKEN,
          forumGroupId: env.TELEGRAM_FORUM_GROUP_ID,
          webhookSecret: env.TELEGRAM_WEBHOOK_SECRET,
          apiBaseUrl:
            env.TELEGRAM_API_BASE_URL?.trim().replace(/\/+$/, '') ||
            'https://api.telegram.org',
        }
      : undefined;

  const smtp =
    env.EMAIL_TRANSPORT === 'smtp'
      ? {
          host: env.SMTP_HOST ?? '',
          port: Number(env.SMTP_PORT),
          secure: env.SMTP_SECURE === 'true',
          ...(env.SMTP_USER ? { user: env.SMTP_USER } : {}),
          ...(env.SMTP_PASS ? { pass: env.SMTP_PASS } : {}),
        }
      : undefined;

  const dkim =
    env.EMAIL_DKIM_DOMAIN &&
    env.EMAIL_DKIM_SELECTOR &&
    env.EMAIL_DKIM_PRIVATE_KEY
      ? {
          domain: env.EMAIL_DKIM_DOMAIN,
          selector: env.EMAIL_DKIM_SELECTOR,
          privateKey: env.EMAIL_DKIM_PRIVATE_KEY,
        }
      : undefined;

  return Object.freeze({
    databaseUrl: env.DATABASE_URL,
    nodeEnv: env.NODE_ENV as AppConfig['nodeEnv'],
    port: Number(env.PORT),
    jwtAccessSecret: env.JWT_ACCESS_SECRET,
    jwtRefreshSecret: env.JWT_REFRESH_SECRET,
    jwtAccessTtlSeconds: env.JWT_ACCESS_TTL_SECONDS,
    jwtRefreshTtlSeconds: env.JWT_REFRESH_TTL_SECONDS,
    swaggerEnabled: env.SWAGGER_ENABLED === 'true',
    corsOrigins: env.CORS_ORIGINS.split(',')
      .map((origin) => origin.trim())
      .filter((origin) => origin.length > 0),
    ...(s3 ? { s3 } : {}),
    ...(env.PAYMENT_WEBHOOK_SECRET
      ? { paymentWebhookSecret: env.PAYMENT_WEBHOOK_SECRET }
      : {}),
    subscriptionsTickMs: Number(env.SUBSCRIPTIONS_TICK_MS),
    formAlertEmail: env.FORM_ALERT_EMAIL,
    ai: {
      ...(env.AI_KB_DATABASE_URL
        ? { kbDatabaseUrl: env.AI_KB_DATABASE_URL }
        : {}),
      ...(env.OPENAI_API_KEY ? { openAiApiKey: env.OPENAI_API_KEY } : {}),
      llmProvider: env.LLM_PROVIDER,
      chatModel: env.LLM_CHAT_MODEL,
      embeddingModel: env.LLM_EMBEDDING_MODEL,
      llmTimeoutMs: Number(env.LLM_TIMEOUT_MS),
      ragTopK: Number(env.RAG_TOP_K),
      ragMinScore: Number(env.RAG_MIN_SCORE),
      ocrEnabled: env.OCR_ENABLED === 'true',
      ingestionTickMs: Number(env.AI_INGESTION_TICK_MS),
    },
    chat: {
      sessionTtlMinutes: Number(env.CHAT_SESSION_TTL_MINUTES),
      handoffRetentionHours: Number(env.CHAT_HANDOFF_RETENTION_HOURS),
      maxMessageChars: Number(env.CHAT_MAX_MESSAGE_CHARS),
      maxMessagesPerSession: Number(env.CHAT_MAX_MESSAGES_PER_SESSION),
      ratePerIpPerMin: Number(env.CHAT_RATE_PER_IP_PER_MIN),
      ratePerSessionPerMin: Number(env.CHAT_RATE_PER_SESSION_PER_MIN),
      dailyRequestCap: Number(env.CHAT_DAILY_REQUEST_CAP),
      dailyTokenCap: Number(env.CHAT_DAILY_TOKEN_CAP),
      sweeperTickMs: Number(env.CHAT_SWEEPER_TICK_MS),
    },
    clinic: {
      name: env.CLINIC_NAME,
      address: env.CLINIC_ADDRESS,
      email: env.CLINIC_EMAIL ?? '',
      timezone: env.CLINIC_TIMEZONE,
      logoUrl: env.CLINIC_LOGO_URL ?? '',
      phone: env.CLINIC_PHONE,
      contactUrl: env.CLINIC_CONTACT_URL,
      bookingUrl: env.CLINIC_BOOKING_URL,
    },
    email: {
      transport: env.EMAIL_TRANSPORT as EmailTransport,
      fromName: env.EMAIL_FROM_NAME,
      fromAddress: env.EMAIL_FROM_ADDRESS,
      ...(env.EMAIL_REPLY_TO ? { replyTo: env.EMAIL_REPLY_TO } : {}),
      appPublicUrl: env.APP_PUBLIC_URL.replace(/\/+$/, ''),
      ...(smtp ? { smtp } : {}),
      ...(dkim ? { dkim } : {}),
      maxAttempts: Number(env.EMAIL_MAX_ATTEMPTS),
      retryBaseMs: Number(env.EMAIL_RETRY_BASE_MS),
      retryMaxMs: Number(env.EMAIL_RETRY_MAX_MS),
      leaseSeconds: Number(env.EMAIL_LEASE_SECONDS),
      staffAlertRecipients: parseStaffAlertRecipients(
        env.STAFF_ALERT_RECIPIENTS,
      ),
    },
    newsletter: {
      tokenSecret: env.NEWSLETTER_TOKEN_SECRET,
      confirmTtlHours: Number(env.NEWSLETTER_CONFIRM_TTL_HOURS),
      unsubscribeTtlHours: Number(env.NEWSLETTER_UNSUBSCRIBE_TTL_HOURS),
      confirmRedirectUrl: env.NEWSLETTER_CONFIRM_REDIRECT_URL,
      unsubscribeRedirectUrl: env.NEWSLETTER_UNSUBSCRIBE_REDIRECT_URL,
    },
    ...(telegram ? { telegram } : {}),
    trustProxy: env.TRUST_PROXY === 'true',
    ...(env.TURNSTILE_SECRET_KEY
      ? { turnstileSecret: env.TURNSTILE_SECRET_KEY }
      : {}),
    jobs: {
      enabled: env.JOBS_ENABLED === 'true',
      pollMs: Number(env.OUTBOX_POLL_MS),
      batchSize: Number(env.OUTBOX_BATCH_SIZE),
      maxAttempts: Number(env.OUTBOX_MAX_ATTEMPTS),
    },
    metrics: {
      enabled: env.METRICS_ENABLED === 'true',
      ...(env.METRICS_TOKEN ? { token: env.METRICS_TOKEN } : {}),
    },
    cache: {
      ttlSeconds: Number(env.CACHE_TTL_SECONDS),
      maxEntries: Number(env.CACHE_MAX_ENTRIES),
    },
    auditMaxDiffBytes: Number(env.AUDIT_MAX_DIFF_BYTES),
    idempotencyRetentionHours: Number(env.IDEMPOTENCY_RETENTION_HOURS),
    operations: {
      pharmacySlaHours: Number(env.PHARMACY_SLA_HOURS),
      lowStockDefaultThreshold: Number(env.LOW_STOCK_DEFAULT_THRESHOLD),
      dashboardCacheSeconds: Number(env.OPS_DASHBOARD_CACHE_SECONDS),
    },
  });
}

export const APP_CONFIG = Symbol('APP_CONFIG');
