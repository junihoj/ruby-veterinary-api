-- M9: durable email deliveries, suppressions, and truthful alert state.
-- Additive only. Legacy notification tables are retained unchanged.

CREATE TABLE "notifications"."deliveries" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "template_id" TEXT NOT NULL,
    "to_address" CITEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "next_attempt_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "provider_message_id" TEXT,
    "last_error" TEXT,
    "correlation_type" TEXT,
    "correlation_id" TEXT,
    "event_id" UUID,
    "context_json" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sent_at" TIMESTAMPTZ(6),

    CONSTRAINT "deliveries_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "uq_notification_deliveries_event"
    ON "notifications"."deliveries" ("event_id", "template_id", "to_address");

CREATE INDEX "ix_notification_deliveries_due"
    ON "notifications"."deliveries" ("status", "next_attempt_at");

CREATE INDEX "ix_notification_deliveries_template"
    ON "notifications"."deliveries" ("template_id", "created_at" DESC);

CREATE INDEX "ix_notification_deliveries_correlation"
    ON "notifications"."deliveries" ("correlation_type", "correlation_id");

CREATE TABLE "notifications"."suppressions" (
    "address" CITEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "suppressions_pkey" PRIMARY KEY ("address")
);

-- M9 double opt-in: active was the pre-M9 name for a confirmed subscriber.
UPDATE "publishing"."newsletter_subscribers"
SET "status" = 'confirmed',
    "confirmed_at" = COALESCE("confirmed_at", "consented_at")
WHERE "status" = 'active';

-- Pre-M9 email alerts were marked delivered from a console adapter. They have
-- no provider proof, so make that explicit rather than preserving a false claim.
UPDATE "intake"."form_submission_alerts"
SET "status" = 'unknown',
    "delivered_at" = NULL
WHERE "channel" = 'email'
  AND "status" = 'delivered';
