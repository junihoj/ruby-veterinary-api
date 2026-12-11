-- M10: operations alerts, live dashboard support, and the provider-neutral
-- shared inbox. Additive only; the legacy form dashboard rows are backfilled
-- into operations.alerts and then deleted (email ledger rows are preserved).

-- ---------------------------------------------------------------------------
-- operations.alerts
-- ---------------------------------------------------------------------------

CREATE TABLE "operations"."alerts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "type" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "source_type" TEXT NOT NULL,
    "source_id" TEXT NOT NULL,
    "dedupe_key" TEXT NOT NULL,
    "payload" JSONB,
    "repeat_count" INTEGER NOT NULL DEFAULT 0,
    "first_seen_at" TIMESTAMPTZ NOT NULL,
    "last_seen_at" TIMESTAMPTZ NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acknowledged_by" UUID,
    "acknowledged_at" TIMESTAMPTZ,
    "resolved_by" UUID,
    "resolved_at" TIMESTAMPTZ,

    CONSTRAINT "alerts_pkey" PRIMARY KEY ("id")
);

-- One open/acknowledged row per dedupe key; resolved rows no longer conflict.
CREATE UNIQUE INDEX "uq_alerts_open_dedupe"
    ON "operations"."alerts" ("dedupe_key")
    WHERE "status" IN ('open', 'acknowledged');

CREATE INDEX "ix_alerts_status_severity_created"
    ON "operations"."alerts" ("status", "severity", "created_at" DESC);

CREATE INDEX "ix_alerts_type_created"
    ON "operations"."alerts" ("type", "created_at" DESC);

CREATE INDEX "ix_alerts_source"
    ON "operations"."alerts" ("source_type", "source_id");

CREATE INDEX "ix_alerts_open_created"
    ON "operations"."alerts" ("created_at" DESC)
    WHERE "status" IN ('open', 'acknowledged');

-- ---------------------------------------------------------------------------
-- intake.form_submission_alerts: link rows to their Operations alert.
-- ---------------------------------------------------------------------------

ALTER TABLE "intake"."form_submission_alerts"
    ADD COLUMN "alert_id" UUID;

CREATE INDEX "ix_form_alerts_alert"
    ON "intake"."form_submission_alerts" ("alert_id");

-- One alert per distinct dashboard source, then link every row of that source
-- (dashboard and email ledger) and remove the legacy dashboard rows.
INSERT INTO "operations"."alerts" (
    "type",
    "severity",
    "status",
    "title",
    "summary",
    "source_type",
    "source_id",
    "dedupe_key",
    "payload",
    "repeat_count",
    "first_seen_at",
    "last_seen_at",
    "created_at"
)
SELECT
    'form_' || a."source_type",
    'info',
    'open',
    CASE a."source_type"
        WHEN 'appointment_request' THEN 'Appointment request awaiting triage'
        ELSE 'Intake submission awaiting triage'
    END,
    CASE a."source_type"
        WHEN 'appointment_request' THEN 'A legacy appointment request alert was migrated.'
        ELSE 'A legacy intake submission alert was migrated.'
    END,
    a."source_type",
    a."source_id"::text,
    'form:' || a."source_type" || ':' || a."source_id"::text,
    jsonb_build_object(
        'sourceType', a."source_type",
        'sourceId', a."source_id"::text
    ),
    0,
    MIN(a."created_at"),
    MAX(a."created_at"),
    MIN(a."created_at")
FROM "intake"."form_submission_alerts" a
WHERE a."channel" = 'admin_dashboard'
GROUP BY a."source_type", a."source_id";

UPDATE "intake"."form_submission_alerts" a
SET "alert_id" = al."id"
FROM "operations"."alerts" al
WHERE al."dedupe_key" = 'form:' || a."source_type" || ':' || a."source_id"::text
  AND a."alert_id" IS NULL;

DELETE FROM "intake"."form_submission_alerts"
WHERE "channel" = 'admin_dashboard';

-- ---------------------------------------------------------------------------
-- messaging: Handover -> Handoff rename (rows, constraints, and indexes kept)
-- ---------------------------------------------------------------------------

ALTER TABLE "messaging"."handover_sessions" RENAME TO "handoff_sessions";
ALTER TABLE "messaging"."handoff_sessions"
    RENAME CONSTRAINT "handover_sessions_pkey" TO "handoff_sessions_pkey";
ALTER TABLE "messaging"."handoff_sessions"
    RENAME CONSTRAINT "handover_sessions_conversation_id_fkey" TO "handoff_sessions_conversation_id_fkey";
ALTER INDEX "messaging"."ix_handover_open" RENAME TO "ix_handoff_open";

-- ---------------------------------------------------------------------------
-- messaging: conversation-level ordering + internal note visibility
-- ---------------------------------------------------------------------------

ALTER TABLE "messaging"."conversations"
    ADD COLUMN "last_message_seq" BIGINT NOT NULL DEFAULT 0;

ALTER TABLE "messaging"."inbox_messages"
    ADD COLUMN "conversation_seq" BIGINT,
    ADD COLUMN "visibility" TEXT NOT NULL DEFAULT 'client';

WITH ordered AS (
    SELECT
        "id",
        row_number() OVER (
            PARTITION BY "conversation_id"
            ORDER BY "created_at", "id"
        ) AS seq
    FROM "messaging"."inbox_messages"
    WHERE "conversation_seq" IS NULL
)
UPDATE "messaging"."inbox_messages" m
SET "conversation_seq" = ordered.seq
FROM ordered
WHERE m."id" = ordered."id";

UPDATE "messaging"."conversations" c
SET "last_message_seq" = COALESCE(
    (SELECT MAX(m."conversation_seq") FROM "messaging"."inbox_messages" m WHERE m."conversation_id" = c."id"),
    0
);

CREATE UNIQUE INDEX "ix_inbox_messages_conversation_seq"
    ON "messaging"."inbox_messages" ("conversation_id", "conversation_seq");

-- ---------------------------------------------------------------------------
-- commerce: per-variant low-stock threshold
-- ---------------------------------------------------------------------------

ALTER TABLE "commerce"."product_variants"
    ADD COLUMN "low_stock_threshold" INTEGER;

CREATE INDEX "ix_product_variants_low_stock"
    ON "commerce"."product_variants" ("active", "stock_quantity");
