-- M8: transactional outbox + consumer idempotency.
-- Additive only. Existing audit_log/idempotency_keys tables are unchanged.

CREATE TABLE "operations"."outbox_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "event_name" TEXT NOT NULL,
    "aggregate_type" TEXT NOT NULL,
    "aggregate_id" TEXT,
    "payload" JSONB NOT NULL,
    "occurred_at" TIMESTAMPTZ(6) NOT NULL,
    "available_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "last_error" TEXT,
    "processed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "outbox_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ix_outbox_status_available"
    ON "operations"."outbox_events" ("status", "available_at");

CREATE INDEX "ix_outbox_event_time"
    ON "operations"."outbox_events" ("event_name", "occurred_at");

CREATE INDEX "ix_outbox_aggregate"
    ON "operations"."outbox_events" ("aggregate_type", "aggregate_id");

CREATE TABLE "operations"."event_consumptions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "event_id" UUID NOT NULL,
    "consumer" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "event_consumptions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "uq_event_consumption"
    ON "operations"."event_consumptions" ("event_id", "consumer");

CREATE INDEX "ix_event_consumption_consumer"
    ON "operations"."event_consumptions" ("consumer", "created_at");

-- Idempotency-key retention is enforced by a scheduled job, but the index on
-- created_at already supports the bounded delete.
