/**
 * Runs before any test file is required (jest `setupFiles`), i.e. before
 * `import 'dotenv/config'` loads `.env`. dotenv never overrides values that
 * are already set, so pinning the in-process timers to 0 here guarantees
 * background ticks never race e2e assertions (tests drive the workers
 * explicitly).
 */
process.env.SUBSCRIPTIONS_TICK_MS = '0';
process.env.CHAT_SWEEPER_TICK_MS = '0';
process.env.AI_INGESTION_TICK_MS = '0';
// Tests drive the outbox explicitly; no background claim loop.
process.env.OUTBOX_POLL_MS = '0';
process.env.JOBS_ENABLED = 'false';
// Never print or send real mail from e2e. JSON transport is deterministic and
// exercises the Nodemailer adapter without a network call.
process.env.EMAIL_TRANSPORT = 'json';
process.env.NEWSLETTER_TOKEN_SECRET =
  process.env.NEWSLETTER_TOKEN_SECRET ?? 'e2e-newsletter-token-secret';
