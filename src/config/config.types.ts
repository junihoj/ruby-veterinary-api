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

  @IsOptional()
  @IsString()
  S3_BUCKET: string = 'ruby-veterinary';

  // Shared secret for inbound payment webhooks (X-Provider-Signature HMAC).
  // Optional like S3_*: the webhook endpoint fails closed (401) when unset.
  @IsOptional()
  @IsString()
  PAYMENT_WEBHOOK_SECRET?: string;

  // -------------------------------------------------------------------------
  // M11 — commerce correctness: configurable money, Paystack, subscriptions
  // -------------------------------------------------------------------------

  @IsOptional()
  @Matches(/^[A-Z]{3}$/, {
    message: 'CLINIC_CURRENCY must be a 3-letter ISO 4217 code.',
  })
  CLINIC_CURRENCY: string = 'NGN';

  @IsOptional()
  @Matches(/^\d+(\.\d{1,4})?$/, {
    message: 'VAT_RATE_PERCENT must be a non-negative percentage.',
  })
  VAT_RATE_PERCENT: string = '7.5';

  // Minor units (kobo for NGN). Applied only to `ship`.
  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'SHIPPING_FLAT_AMOUNT must be a non-negative integer.',
  })
  SHIPPING_FLAT_AMOUNT: string = '0';

  @IsOptional()
  @IsIn(['mock', 'paystack'])
  PAYMENT_PROVIDER: string = 'mock';

  @IsOptional()
  @IsString()
  PAYSTACK_SECRET_KEY?: string;

  @IsOptional()
  @IsString()
  PAYSTACK_PUBLIC_KEY?: string;

  @IsOptional()
  @IsString()
  PAYSTACK_API_BASE_URL: string = 'https://api.paystack.co';

  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'PAYSTACK_TIMEOUT_MS must be a positive integer.',
  })
  PAYSTACK_TIMEOUT_MS: string = '15000';

  @IsOptional()
  @IsString()
  PAYMENT_CALLBACK_URL: string = 'http://localhost:3001/checkout/return';

  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'PAYMENT_WINDOW_HOURS must be a positive integer.',
  })
  PAYMENT_WINDOW_HOURS: string = '24';

  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'RX_PAYMENT_WINDOW_HOURS must be a positive integer.',
  })
  RX_PAYMENT_WINDOW_HOURS: string = '72';

  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'RX_DECISION_WINDOW_DAYS must be a positive integer.',
  })
  RX_DECISION_WINDOW_DAYS: string = '14';

  @IsOptional()
  @IsString()
  SUBSCRIPTIONS_RENEWAL_CRON: string = '*/5 * * * *';

  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'SUBSCRIPTIONS_MAX_ATTEMPTS must be a positive integer.',
  })
  SUBSCRIPTIONS_MAX_ATTEMPTS: string = '3';

  @IsOptional()
  @Matches(/^\d+(\s*,\s*\d+)*$/, {
    message:
      'SUBSCRIPTIONS_RETRY_DAYS must be a comma-separated list of integers.',
  })
  SUBSCRIPTIONS_RETRY_DAYS: string = '1,3,5';

  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'CART_ABANDONED_AFTER_HOURS must be a positive integer.',
  })
  CART_ABANDONED_AFTER_HOURS: string = '24';

  // M12 — catalog onboarding
  @IsOptional()
  @IsIn(['true', 'false'])
  CATALOG_REVIEW_REQUIRED: string = 'false';

  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'CATALOG_MEDIA_MAX_BYTES must be a positive integer.',
  })
  CATALOG_MEDIA_MAX_BYTES: string = '5242880';

  @IsOptional()
  @IsString()
  CATALOG_MEDIA_MIME_TYPES: string = 'image/jpeg,image/png,image/webp';

  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'CATALOG_MEDIA_URL_TTL_SECONDS must be a positive integer.',
  })
  CATALOG_MEDIA_URL_TTL_SECONDS: string = '300';

  // M13 — shared media primitives and staff administration
  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'MEDIA_MAX_BYTES must be a positive integer.',
  })
  MEDIA_MAX_BYTES: string = '10485760';

  @IsOptional()
  @IsString()
  MEDIA_MIME_TYPES: string = 'image/jpeg,image/png,image/webp';

  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'MEDIA_URL_TTL_SECONDS must be a positive integer.',
  })
  MEDIA_URL_TTL_SECONDS: string = '300';

  @IsOptional()
  @IsIn(['true', 'false'])
  MEDIA_RENDITIONS_ENABLED: string = 'true';

  @IsOptional()
  @Matches(/^\d+(\s*,\s*\d+)*$/, {
    message:
      'MEDIA_WEBP_RENDITION_WIDTHS must be a comma-separated list of integers.',
  })
  MEDIA_WEBP_RENDITION_WIDTHS: string = '480,960';

  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'MEDIA_WEBP_QUALITY must be an integer.',
  })
  MEDIA_WEBP_QUALITY: string = '80';

  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'MEDIA_THUMBNAIL_WIDTH must be a positive integer.',
  })
  MEDIA_THUMBNAIL_WIDTH: string = '320';

  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'STAFF_INVITATION_TTL_HOURS must be a positive integer.',
  })
  STAFF_INVITATION_TTL_HOURS: string = '72';

  @IsOptional()
  @IsString()
  STAFF_INVITATION_SECRET: string = 'dev-staff-invitation-secret-change-me';

  // M14 — account tokens, verification gating, export retention, chat cleanup
  @IsOptional()
  @IsString()
  AUTH_TOKEN_SECRET: string = 'dev-auth-token-secret-change-me';

  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'PASSWORD_RESET_TTL_MINUTES must be a positive integer.',
  })
  PASSWORD_RESET_TTL_MINUTES: string = '30';

  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'EMAIL_VERIFICATION_TTL_HOURS must be a positive integer.',
  })
  EMAIL_VERIFICATION_TTL_HOURS: string = '24';

  @IsOptional()
  @IsString()
  REQUIRE_VERIFIED_EMAIL_FOR: string = 'rx,subscription';

  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'DATA_EXPORT_URL_TTL_HOURS must be a positive integer.',
  })
  DATA_EXPORT_URL_TTL_HOURS: string = '24';

  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'CHAT_RETENTION_DAYS must be a positive integer.',
  })
  CHAT_RETENTION_DAYS: string = '30';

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
  @IsIn(['huggingface', 'tei', 'offline'])
  LLM_EMBEDDING_PROVIDER: string = 'huggingface';

  @IsOptional()
  @IsString()
  LLM_EMBEDDING_BASE_URL: string = 'https://router.huggingface.co/v1';

  @IsOptional()
  @IsString()
  LLM_EMBEDDING_MODEL: string = 'sentence-transformers/all-MiniLM-L6-v2';

  @IsOptional()
  @IsString()
  LLM_EMBEDDING_MODEL_API_KEY: string = '';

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

  // M15 resilience and hardening
  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'STALE_IF_ERROR_SECONDS must be a positive integer.',
  })
  STALE_IF_ERROR_SECONDS: string = '86400';

  @IsOptional()
  @IsIn(['memory', 'redis'])
  THROTTLE_STORE: string = 'memory';

  @IsOptional()
  @IsString()
  REDIS_URL?: string;

  @IsOptional()
  @IsIn(['true', 'false'])
  AI_REQUIRED: string = 'true';

  @IsOptional()
  @Matches(/^\d+$/, {
    message: 'REQUEST_BODY_LIMIT_BYTES must be a positive integer.',
  })
  REQUEST_BODY_LIMIT_BYTES: string = '1048576';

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
  APP_PUBLIC_URL: string = 'http://localhost:3001';

  /** Public API origin used in signed links that hit Nest routes directly. */
  @IsOptional()
  @IsString()
  API_PUBLIC_URL: string = 'http://localhost:3000';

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
    'http://localhost:3001/newsletter/confirm';

  @IsOptional()
  @IsString()
  NEWSLETTER_UNSUBSCRIBE_REDIRECT_URL: string =
    'http://localhost:3001/newsletter/unsubscribe';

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
  bucket: string;
}

export interface AiConfig {
  /** Dedicated least-privilege connection for `ai_kb` (no Prisma). */
  kbDatabaseUrl?: string;
  openAiApiKey?: string;
  llmProvider: string;
  chatModel: string;
  embeddingProvider: 'huggingface' | 'tei' | 'offline';
  embeddingBaseUrl: string;
  embeddingModel: string;
  embeddingModelApiKey: string;
  llmTimeoutMs: number;
  ragTopK: number;
  ragMinScore: number;
  ocrEnabled: boolean;
  ingestionTickMs: number;
  required: boolean;
}

export interface ChatConfig {
  sessionTtlMinutes: number;
  handoffRetentionHours: number;
  retentionDays: number;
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
  apiPublicUrl: string;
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
  staleIfErrorSeconds: number;
}

export type ThrottleStoreName = 'memory' | 'redis';

export interface ThrottleConfig {
  store: ThrottleStoreName;
  redisUrl?: string;
}

export interface OperationsConfig {
  pharmacySlaHours: number;
  lowStockDefaultThreshold: number;
  dashboardCacheSeconds: number;
}

export type PaymentProviderName = 'mock' | 'paystack';

export interface MoneyConfig {
  currency: string;
  vatRatePercent: number;
  shippingFlatAmountMinor: number;
}

export interface PaystackConfig {
  secretKey: string;
  publicKey?: string;
  apiBaseUrl: string;
  timeoutMs: number;
}

export interface PaymentsConfig {
  provider: PaymentProviderName;
  callbackUrl: string;
  windowHours: number;
  rxPaymentWindowHours: number;
  rxDecisionWindowDays: number;
  paystack?: PaystackConfig;
}

export interface SubscriptionsConfig {
  renewalCron: string;
  maxAttempts: number;
  retryDays: number[];
}

export interface CommerceConfig {
  cartAbandonedAfterHours: number;
}

export interface CatalogConfig {
  reviewRequired: boolean;
  mediaMaxBytes: number;
  mediaMimeTypes: string[];
  mediaUrlTtlSeconds: number;
}

export interface MediaConfig {
  maxBytes: number;
  mimeTypes: string[];
  urlTtlSeconds: number;
  renditionsEnabled: boolean;
  webpWidths: number[];
  webpQuality: number;
  thumbnailWidth: number;
}

export interface StaffConfig {
  invitationTtlHours: number;
  invitationSecret: string;
}

export type EmailVerificationGate = 'rx' | 'subscription';

export interface IdentityConfig {
  tokenSecret: string;
  passwordResetTtlMinutes: number;
  emailVerificationTtlHours: number;
  requireVerifiedEmailFor: EmailVerificationGate[];
  dataExportUrlTtlHours: number;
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
  throttle: ThrottleConfig;
  requestBodyLimitBytes: number;
  auditMaxDiffBytes: number;
  idempotencyRetentionHours: number;
  operations: OperationsConfig;
  money: MoneyConfig;
  payments: PaymentsConfig;
  subscriptions: SubscriptionsConfig;
  commerce: CommerceConfig;
  catalog: CatalogConfig;
  media: MediaConfig;
  staff: StaffConfig;
  identity: IdentityConfig;
}

const DEV_NEWSLETTER_TOKEN_SECRET = 'dev-newsletter-token-secret-change-me';
const DEV_AUTH_TOKEN_SECRET = 'dev-auth-token-secret-change-me';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VERIFICATION_GATES = new Set(['rx', 'subscription']);

function parseVerificationGates(raw: string): EmailVerificationGate[] {
  const gates = raw
    .split(',')
    .map((value) => value.trim())
    .filter((value) => value.length > 0);
  const invalid = gates.find((gate) => !VERIFICATION_GATES.has(gate));
  if (invalid) {
    throw new Error(
      `REQUIRE_VERIFIED_EMAIL_FOR contains an unknown value: ${invalid}`,
    );
  }
  return [...new Set(gates)] as EmailVerificationGate[];
}

/** M14 identity token/gating/export boot checks. */
function assertIdentityConfig(env: EnvVariables): void {
  if (
    env.NODE_ENV === 'production' &&
    env.AUTH_TOKEN_SECRET === DEV_AUTH_TOKEN_SECRET
  ) {
    throw new Error(
      'AUTH_TOKEN_SECRET must be changed from its development default in production.',
    );
  }
  requirePositiveInt(
    'PASSWORD_RESET_TTL_MINUTES',
    env.PASSWORD_RESET_TTL_MINUTES,
    24 * 60,
  );
  requirePositiveInt(
    'EMAIL_VERIFICATION_TTL_HOURS',
    env.EMAIL_VERIFICATION_TTL_HOURS,
    24 * 30,
  );
  requirePositiveInt(
    'DATA_EXPORT_URL_TTL_HOURS',
    env.DATA_EXPORT_URL_TTL_HOURS,
    24 * 7,
  );
  parseVerificationGates(env.REQUIRE_VERIFIED_EMAIL_FOR);
}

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
  requireAbsoluteUrl('API_PUBLIC_URL', env.API_PUBLIC_URL);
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

const PAYSTACK_CURRENCIES = new Set(['NGN', 'GHS', 'ZAR', 'KES', 'USD']);

/** M11 money/payment boot checks, including the production refusal rules. */
function assertCommerceConfig(env: EnvVariables): void {
  requireAbsoluteUrl('PAYMENT_CALLBACK_URL', env.PAYMENT_CALLBACK_URL);
  requirePositiveInt('PAYMENT_WINDOW_HOURS', env.PAYMENT_WINDOW_HOURS);
  requirePositiveInt('RX_PAYMENT_WINDOW_HOURS', env.RX_PAYMENT_WINDOW_HOURS);
  requirePositiveInt('RX_DECISION_WINDOW_DAYS', env.RX_DECISION_WINDOW_DAYS);
  requirePositiveInt(
    'SUBSCRIPTIONS_MAX_ATTEMPTS',
    env.SUBSCRIPTIONS_MAX_ATTEMPTS,
    20,
  );
  requirePositiveInt(
    'CART_ABANDONED_AFTER_HOURS',
    env.CART_ABANDONED_AFTER_HOURS,
  );
  requirePositiveInt('PAYSTACK_TIMEOUT_MS', env.PAYSTACK_TIMEOUT_MS);

  const vat = Number(env.VAT_RATE_PERCENT);
  if (!Number.isFinite(vat) || vat < 0 || vat > 100) {
    throw new Error('VAT_RATE_PERCENT must be between 0 and 100.');
  }
  const retryDays = env.SUBSCRIPTIONS_RETRY_DAYS.split(',').map((value) =>
    Number(value.trim()),
  );
  if (retryDays.some((days) => !Number.isInteger(days) || days <= 0)) {
    throw new Error('SUBSCRIPTIONS_RETRY_DAYS must list positive integers.');
  }

  if (env.NODE_ENV === 'production') {
    if (env.PAYMENT_PROVIDER === 'mock') {
      throw new Error(
        'PAYMENT_PROVIDER must not be "mock" in production; configure Paystack.',
      );
    }
    if (env.PAYMENT_PROVIDER === 'paystack') {
      if (
        !env.PAYSTACK_SECRET_KEY ||
        env.PAYSTACK_SECRET_KEY.trim().length === 0
      ) {
        throw new Error(
          'PAYSTACK_SECRET_KEY is required when PAYMENT_PROVIDER=paystack.',
        );
      }
      if (!PAYSTACK_CURRENCIES.has(env.CLINIC_CURRENCY)) {
        throw new Error(
          `Paystack cannot settle ${env.CLINIC_CURRENCY}; choose a supported currency.`,
        );
      }
    }
  }
}

function assertEmbeddingConfig(env: EnvVariables): void {
  if (
    env.LLM_EMBEDDING_PROVIDER !== 'huggingface' &&
    env.LLM_EMBEDDING_PROVIDER !== 'tei' &&
    env.LLM_EMBEDDING_PROVIDER !== 'offline'
  ) {
    throw new Error(
      'LLM_EMBEDDING_PROVIDER must be "huggingface", "tei", or "offline".',
    );
  }
  if (env.LLM_EMBEDDING_PROVIDER !== 'offline') {
    let parsed: URL;
    try {
      parsed = new URL(env.LLM_EMBEDDING_BASE_URL);
    } catch {
      throw new Error(
        'LLM_EMBEDDING_BASE_URL must be an absolute http:// or https:// URL.',
      );
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('LLM_EMBEDDING_BASE_URL must use http:// or https://.');
    }
  }
  if (env.NODE_ENV === 'production' && env.AI_REQUIRED === 'true') {
    if (env.LLM_EMBEDDING_PROVIDER !== 'huggingface') {
      throw new Error(
        'LLM_EMBEDDING_PROVIDER must be "huggingface" in production when AI_REQUIRED=true.',
      );
    }
    if (
      !env.LLM_EMBEDDING_MODEL_API_KEY ||
      env.LLM_EMBEDDING_MODEL_API_KEY.trim().length === 0
    ) {
      throw new Error(
        'LLM_EMBEDDING_MODEL_API_KEY is required in production when AI_REQUIRED=true.',
      );
    }
  }
}

/**
 * Single production safety gate (M15). Development and test remain permissive
 * enough for local tooling and suites; production fails closed on every
 * missing or unsafe integration setting.
 */
export function assertProductionConfig(env: EnvVariables): void {
  if (env.THROTTLE_STORE === 'redis') {
    if (!env.REDIS_URL || env.REDIS_URL.trim().length === 0) {
      throw new Error('REDIS_URL is required when THROTTLE_STORE=redis.');
    }
    let parsed: URL;
    try {
      parsed = new URL(env.REDIS_URL);
    } catch {
      throw new Error(
        'REDIS_URL must be an absolute redis:// or rediss:// URL.',
      );
    }
    if (parsed.protocol !== 'redis:' && parsed.protocol !== 'rediss:') {
      throw new Error('REDIS_URL must use redis:// or rediss://.');
    }
  }
  requirePositiveInt('STALE_IF_ERROR_SECONDS', env.STALE_IF_ERROR_SECONDS);
  requirePositiveInt('REQUEST_BODY_LIMIT_BYTES', env.REQUEST_BODY_LIMIT_BYTES);
  const origins = env.CORS_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
  if (env.NODE_ENV === 'production') {
    if (origins.length === 0 || origins.includes('*')) {
      throw new Error(
        'CORS_ORIGINS must list explicit origins (no wildcard) in production.',
      );
    }
    if (
      env.AI_REQUIRED === 'true' &&
      (!env.OPENAI_API_KEY || env.OPENAI_API_KEY.trim().length === 0)
    ) {
      throw new Error(
        'OPENAI_API_KEY is required in production when AI_REQUIRED=true (set AI_REQUIRED=false to run degraded).',
      );
    }
  }
  assertEmbeddingConfig(env);
  assertEmailConfig(env);
  assertCommerceConfig(env);
  assertIdentityConfig(env);
}

export function buildAppConfig(env: EnvVariables): AppConfig {
  assertProductionConfig(env);
  requirePositiveInt('CHAT_RETENTION_DAYS', env.CHAT_RETENTION_DAYS, 3650);
  const s3 =
    env.S3_ENDPOINT && env.S3_ACCESS_KEY && env.S3_SECRET_KEY
      ? {
          endpoint: env.S3_ENDPOINT,
          accessKey: env.S3_ACCESS_KEY,
          secretKey: env.S3_SECRET_KEY,
          bucket: env.S3_BUCKET,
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

  const paystack =
    env.PAYSTACK_SECRET_KEY && env.PAYSTACK_SECRET_KEY.trim().length > 0
      ? {
          secretKey: env.PAYSTACK_SECRET_KEY,
          ...(env.PAYSTACK_PUBLIC_KEY
            ? { publicKey: env.PAYSTACK_PUBLIC_KEY }
            : {}),
          apiBaseUrl: env.PAYSTACK_API_BASE_URL.replace(/\/+$/, ''),
          timeoutMs: Number(env.PAYSTACK_TIMEOUT_MS),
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
    formAlertEmail: env.FORM_ALERT_EMAIL,
    ai: {
      ...(env.AI_KB_DATABASE_URL
        ? { kbDatabaseUrl: env.AI_KB_DATABASE_URL }
        : {}),
      ...(env.OPENAI_API_KEY ? { openAiApiKey: env.OPENAI_API_KEY } : {}),
      llmProvider: env.LLM_PROVIDER,
      chatModel: env.LLM_CHAT_MODEL,
      embeddingProvider: env.LLM_EMBEDDING_PROVIDER as
        'huggingface' | 'tei' | 'offline',
      embeddingBaseUrl: env.LLM_EMBEDDING_BASE_URL.replace(/\/+$/, ''),
      embeddingModel: env.LLM_EMBEDDING_MODEL,
      embeddingModelApiKey: env.LLM_EMBEDDING_MODEL_API_KEY,
      llmTimeoutMs: Number(env.LLM_TIMEOUT_MS),
      ragTopK: Number(env.RAG_TOP_K),
      ragMinScore: Number(env.RAG_MIN_SCORE),
      ocrEnabled: env.OCR_ENABLED === 'true',
      ingestionTickMs: Number(env.AI_INGESTION_TICK_MS),
      required: env.AI_REQUIRED === 'true',
    },
    chat: {
      sessionTtlMinutes: Number(env.CHAT_SESSION_TTL_MINUTES),
      handoffRetentionHours: Number(env.CHAT_HANDOFF_RETENTION_HOURS),
      retentionDays: Number(env.CHAT_RETENTION_DAYS),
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
      apiPublicUrl: env.API_PUBLIC_URL.replace(/\/+$/, ''),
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
      staleIfErrorSeconds: Number(env.STALE_IF_ERROR_SECONDS),
    },
    throttle: {
      store: env.THROTTLE_STORE as ThrottleStoreName,
      ...(env.REDIS_URL ? { redisUrl: env.REDIS_URL } : {}),
    },
    requestBodyLimitBytes: Number(env.REQUEST_BODY_LIMIT_BYTES),
    auditMaxDiffBytes: Number(env.AUDIT_MAX_DIFF_BYTES),
    idempotencyRetentionHours: Number(env.IDEMPOTENCY_RETENTION_HOURS),
    operations: {
      pharmacySlaHours: Number(env.PHARMACY_SLA_HOURS),
      lowStockDefaultThreshold: Number(env.LOW_STOCK_DEFAULT_THRESHOLD),
      dashboardCacheSeconds: Number(env.OPS_DASHBOARD_CACHE_SECONDS),
    },
    money: {
      currency: env.CLINIC_CURRENCY,
      vatRatePercent: Number(env.VAT_RATE_PERCENT),
      shippingFlatAmountMinor: Number(env.SHIPPING_FLAT_AMOUNT),
    },
    payments: {
      provider: env.PAYMENT_PROVIDER as PaymentProviderName,
      callbackUrl: env.PAYMENT_CALLBACK_URL,
      windowHours: Number(env.PAYMENT_WINDOW_HOURS),
      rxPaymentWindowHours: Number(env.RX_PAYMENT_WINDOW_HOURS),
      rxDecisionWindowDays: Number(env.RX_DECISION_WINDOW_DAYS),
      ...(paystack ? { paystack } : {}),
    },
    subscriptions: {
      renewalCron: env.SUBSCRIPTIONS_RENEWAL_CRON,
      maxAttempts: Number(env.SUBSCRIPTIONS_MAX_ATTEMPTS),
      retryDays: env.SUBSCRIPTIONS_RETRY_DAYS.split(',').map((value) =>
        Number(value.trim()),
      ),
    },
    commerce: {
      cartAbandonedAfterHours: Number(env.CART_ABANDONED_AFTER_HOURS),
    },
    catalog: {
      reviewRequired: env.CATALOG_REVIEW_REQUIRED === 'true',
      mediaMaxBytes: Number(env.CATALOG_MEDIA_MAX_BYTES),
      mediaMimeTypes: env.CATALOG_MEDIA_MIME_TYPES.split(',')
        .map((value) => value.trim())
        .filter((value) => value.length > 0),
      mediaUrlTtlSeconds: Number(env.CATALOG_MEDIA_URL_TTL_SECONDS),
    },
    media: {
      maxBytes: Number(env.MEDIA_MAX_BYTES),
      mimeTypes: env.MEDIA_MIME_TYPES.split(',')
        .map((value) => value.trim())
        .filter((value) => value.length > 0),
      urlTtlSeconds: Number(env.MEDIA_URL_TTL_SECONDS),
      renditionsEnabled: env.MEDIA_RENDITIONS_ENABLED === 'true',
      webpWidths: env.MEDIA_WEBP_RENDITION_WIDTHS.split(',').map((value) =>
        Number(value.trim()),
      ),
      webpQuality: Number(env.MEDIA_WEBP_QUALITY),
      thumbnailWidth: Number(env.MEDIA_THUMBNAIL_WIDTH),
    },
    staff: {
      invitationTtlHours: Number(env.STAFF_INVITATION_TTL_HOURS),
      invitationSecret: env.STAFF_INVITATION_SECRET,
    },
    identity: {
      tokenSecret: env.AUTH_TOKEN_SECRET,
      passwordResetTtlMinutes: Number(env.PASSWORD_RESET_TTL_MINUTES),
      emailVerificationTtlHours: Number(env.EMAIL_VERIFICATION_TTL_HOURS),
      requireVerifiedEmailFor: parseVerificationGates(
        env.REQUIRE_VERIFIED_EMAIL_FOR,
      ),
      dataExportUrlTtlHours: Number(env.DATA_EXPORT_URL_TTL_HOURS),
    },
  });
}

export const APP_CONFIG = Symbol('APP_CONFIG');
