/**
 * Runs before any test file is required (jest `setupFiles`), i.e. before
 * `import 'dotenv/config'` loads `.env`. dotenv never overrides values that
 * are already set, so pinning the in-process timers to 0 here guarantees
 * background ticks never race e2e assertions (tests drive the workers
 * explicitly).
 */
process.env.CHAT_SWEEPER_TICK_MS = '0';
process.env.AI_INGESTION_TICK_MS = '0';
// Tests drive the outbox explicitly; no background claim loop.
process.env.OUTBOX_POLL_MS = '0';
process.env.JOBS_ENABLED = 'false';
// Never print or send real mail from e2e. JSON transport is deterministic and
// exercises the Nodemailer adapter without a network call.
process.env.EMAIL_TRANSPORT = 'json';
// AI e2e exercises the deterministic offline adapters, never a real provider.
process.env.OPENAI_API_KEY = '';
process.env.LLM_EMBEDDING_PROVIDER = 'offline';
process.env.LLM_EMBEDDING_MODEL_API_KEY = '';
// DKIM is a deployment concern; keep test boots independent of local `.env`.
process.env.EMAIL_DKIM_DOMAIN ??= '';
process.env.EMAIL_DKIM_SELECTOR ??= '';
process.env.EMAIL_DKIM_PRIVATE_KEY ??= '';
process.env.NEWSLETTER_TOKEN_SECRET =
  process.env.NEWSLETTER_TOKEN_SECRET ?? 'e2e-newsletter-token-secret';
process.env.NEWSLETTER_CONFIRM_REDIRECT_URL ??=
  'http://localhost:3001/newsletter/confirm';
process.env.NEWSLETTER_UNSUBSCRIBE_REDIRECT_URL ??=
  'http://localhost:3001/newsletter/unsubscribe';
// The commerce e2e helpers sign webhooks with this fixed development secret.
process.env.PAYMENT_WEBHOOK_SECRET ??= 'dev-payment-webhook-secret-change-me';
// M10 operations values are pinned so alert scans and dashboard cache timing
// are deterministic regardless of a developer's `.env`.
process.env.PHARMACY_SLA_HOURS ??= '24';
process.env.LOW_STOCK_DEFAULT_THRESHOLD ??= '5';
process.env.OPS_DASHBOARD_CACHE_SECONDS ??= '30';

// Never contact the real Telegram Bot API from tests; provider-specific e2e
// suites set an explicit local mock endpoint before booting the app.
process.env.TELEGRAM_BOT_TOKEN = '';
process.env.TELEGRAM_FORUM_GROUP_ID = '';
process.env.TELEGRAM_WEBHOOK_SECRET = '';
process.env.TELEGRAM_API_BASE_URL = '';
