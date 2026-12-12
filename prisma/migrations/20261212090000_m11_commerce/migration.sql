-- M11 — commerce correctness (approve-then-pay, Paystack/NGN, refunds,
-- durable subscriptions, physical fulfilment). Additive only: historical
-- orders/payments keep their stored currency and are never rewritten.

-- ---------------------------------------------------------------------------
-- commerce.orders
-- ---------------------------------------------------------------------------
ALTER TABLE "commerce"."orders"
  ADD COLUMN "has_rx_lines" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "reservation_expires_at" TIMESTAMPTZ(6),
  ADD COLUMN "paid_at" TIMESTAMPTZ(6),
  ADD COLUMN "cancelled_at" TIMESTAMPTZ(6),
  ADD COLUMN "cancel_reason" TEXT,
  ADD COLUMN "refunded_total" DECIMAL(10, 2) NOT NULL DEFAULT 0;

CREATE INDEX "ix_orders_status_reservation"
  ON "commerce"."orders" ("status", "reservation_expires_at");

-- Backfill: any live order carrying Rx lines is flagged for admin filters.
UPDATE "commerce"."orders" o
   SET "has_rx_lines" = true
 WHERE EXISTS (
   SELECT 1 FROM "pharmacy"."prescription_requests" r WHERE r."order_id" = o."id"
 );

-- ---------------------------------------------------------------------------
-- commerce.payments
-- ---------------------------------------------------------------------------
ALTER TABLE "commerce"."payments"
  ADD COLUMN "checkout_url" TEXT,
  ADD COLUMN "authorization_code" TEXT,
  ADD COLUMN "refunded_amount" DECIMAL(10, 2) NOT NULL DEFAULT 0,
  ADD COLUMN "provider_event_id" TEXT,
  ADD COLUMN "failure_reason" TEXT;

-- Legacy Rx pending intents were created before approval and never charge;
-- they are failed so approval can create a fresh hosted session.
UPDATE "commerce"."payments" p
   SET "status" = 'failed',
       "failure_code" = 'legacy_preapproval_intent',
       "failure_reason" = 'Created before approve-then-pay; no charge exists.'
  FROM "commerce"."orders" o
 WHERE p."order_id" = o."id"
   AND o."status" = 'awaiting_prescription'
   AND p."status" = 'pending';

-- ---------------------------------------------------------------------------
-- commerce.payment_refunds (new)
-- ---------------------------------------------------------------------------
CREATE TABLE "commerce"."payment_refunds" (
  "id"              UUID NOT NULL DEFAULT gen_random_uuid(),
  "payment_id"      UUID NOT NULL,
  "order_id"        UUID NOT NULL,
  "amount"          DECIMAL(10, 2) NOT NULL,
  "reason"          TEXT NOT NULL,
  "status"          TEXT NOT NULL DEFAULT 'pending',
  "provider_ref"    TEXT,
  "requested_by"    UUID NOT NULL,
  "idempotency_key" TEXT,
  "failure_reason"  TEXT,
  "created_at"      TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "processed_at"    TIMESTAMPTZ(6),
  CONSTRAINT "payment_refunds_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "uq_payment_refunds_idempotency"
  ON "commerce"."payment_refunds" ("idempotency_key");
CREATE UNIQUE INDEX "uq_payment_refunds_provider_ref"
  ON "commerce"."payment_refunds" ("provider_ref")
  WHERE "provider_ref" IS NOT NULL;
CREATE INDEX "ix_payment_refunds_order"
  ON "commerce"."payment_refunds" ("order_id", "created_at" DESC);
CREATE INDEX "ix_payment_refunds_payment"
  ON "commerce"."payment_refunds" ("payment_id");

ALTER TABLE "commerce"."payment_refunds"
  ADD CONSTRAINT "payment_refunds_payment_id_fkey"
  FOREIGN KEY ("payment_id") REFERENCES "commerce"."payments"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "commerce"."payment_refunds"
  ADD CONSTRAINT "payment_refunds_order_id_fkey"
  FOREIGN KEY ("order_id") REFERENCES "commerce"."orders"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- commerce.fulfilments
-- ---------------------------------------------------------------------------
ALTER TABLE "commerce"."fulfilments"
  ADD COLUMN "tracking_url" TEXT,
  ADD COLUMN "collected_by" TEXT,
  ADD COLUMN "pickup_verified" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "packed_at" TIMESTAMPTZ(6),
  ADD COLUMN "shipped_at" TIMESTAMPTZ(6),
  ADD COLUMN "ready_at" TIMESTAMPTZ(6),
  ADD COLUMN "picked_up_at" TIMESTAMPTZ(6),
  ADD COLUMN "cancelled_at" TIMESTAMPTZ(6),
  ADD COLUMN "cancel_reason" TEXT;

CREATE INDEX "ix_fulfilments_status"
  ON "commerce"."fulfilments" ("status", "created_at");

UPDATE "commerce"."fulfilments" SET "status" = 'ready_for_pickup' WHERE "status" = 'ready';
UPDATE "commerce"."fulfilments"
   SET "status" = 'picked_up', "completed_at" = COALESCE("completed_at", now())
 WHERE "status" = 'handed_over';
UPDATE "commerce"."fulfilments"
   SET "completed_at" = COALESCE("completed_at", now())
 WHERE "status" IN ('delivered', 'picked_up') AND "completed_at" IS NULL;

-- ---------------------------------------------------------------------------
-- commerce.fulfilment_events (new)
-- ---------------------------------------------------------------------------
CREATE TABLE "commerce"."fulfilment_events" (
  "id"            UUID NOT NULL DEFAULT gen_random_uuid(),
  "fulfilment_id" UUID NOT NULL,
  "order_id"      UUID NOT NULL,
  "from_status"   TEXT NOT NULL,
  "to_status"     TEXT NOT NULL,
  "actor_user_id" UUID,
  "metadata"      JSONB,
  "created_at"    TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "fulfilment_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ix_fulfilment_events_fulfilment"
  ON "commerce"."fulfilment_events" ("fulfilment_id", "created_at");
CREATE INDEX "ix_fulfilment_events_order"
  ON "commerce"."fulfilment_events" ("order_id", "created_at");

ALTER TABLE "commerce"."fulfilment_events"
  ADD CONSTRAINT "fulfilment_events_fulfilment_id_fkey"
  FOREIGN KEY ("fulfilment_id") REFERENCES "commerce"."fulfilments"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- commerce.subscriptions
-- ---------------------------------------------------------------------------
ALTER TABLE "commerce"."subscriptions"
  ADD COLUMN "authorization_ref" TEXT,
  ADD COLUMN "authorization_provider" TEXT,
  ADD COLUMN "consent_at" TIMESTAMPTZ(6),
  ADD COLUMN "renewal_attempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "next_retry_at" TIMESTAMPTZ(6),
  ADD COLUMN "last_failure_reason" TEXT,
  ADD COLUMN "activated_at" TIMESTAMPTZ(6),
  ADD COLUMN "paused_at" TIMESTAMPTZ(6),
  ADD COLUMN "cancelled_at" TIMESTAMPTZ(6);

CREATE INDEX "ix_subscriptions_retry"
  ON "commerce"."subscriptions" ("status", "next_retry_at");

-- Legacy active subscriptions that point at an Rx product can never
-- auto-order without a fresh authorisation review.
UPDATE "commerce"."subscriptions" s
   SET "status" = 'paused',
       "paused_at" = now(),
       "last_failure_reason" = 'prescription_requires_review'
  FROM "commerce"."products" p
 WHERE s."product_id" = p."id"
   AND p."requires_prescription" = true
   AND s."status" = 'active';

-- ---------------------------------------------------------------------------
-- commerce.subscription_renewals (new)
-- ---------------------------------------------------------------------------
CREATE TABLE "commerce"."subscription_renewals" (
  "id"              UUID NOT NULL DEFAULT gen_random_uuid(),
  "subscription_id" UUID NOT NULL,
  "period"          TIMESTAMPTZ(6) NOT NULL,
  "order_id"        UUID,
  "status"          TEXT NOT NULL DEFAULT 'pending',
  "attempts"        INTEGER NOT NULL DEFAULT 0,
  "failure_reason"  TEXT,
  "created_at"      TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at"      TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "subscription_renewals_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "uq_subscription_renewals_period"
  ON "commerce"."subscription_renewals" ("subscription_id", "period");
CREATE INDEX "ix_subscription_renewals_subscription"
  ON "commerce"."subscription_renewals" ("subscription_id");

ALTER TABLE "commerce"."subscription_renewals"
  ADD CONSTRAINT "subscription_renewals_subscription_id_fkey"
  FOREIGN KEY ("subscription_id") REFERENCES "commerce"."subscriptions"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- commerce.carts — abandoned-cart scan
-- ---------------------------------------------------------------------------
CREATE INDEX "ix_carts_status_updated"
  ON "commerce"."carts" ("status", "updated_at");

-- ---------------------------------------------------------------------------
-- pharmacy.prescription_responses (new)
-- ---------------------------------------------------------------------------
CREATE TABLE "pharmacy"."prescription_responses" (
  "id"                      UUID NOT NULL DEFAULT gen_random_uuid(),
  "prescription_request_id" UUID NOT NULL,
  "user_id"                 UUID NOT NULL,
  "body"                    TEXT NOT NULL,
  "created_at"              TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "prescription_responses_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ix_rx_responses_request"
  ON "pharmacy"."prescription_responses" ("prescription_request_id", "created_at");

ALTER TABLE "pharmacy"."prescription_responses"
  ADD CONSTRAINT "prescription_responses_prescription_request_id_fkey"
  FOREIGN KEY ("prescription_request_id") REFERENCES "pharmacy"."prescription_requests"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

-- Append-only: responses and fulfilment events can never be rewritten.
CREATE OR REPLACE FUNCTION "pharmacy"."block_prescription_response_mutation"()
RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'prescription_responses are append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "trg_prescription_responses_append_only"
  BEFORE UPDATE OR DELETE ON "pharmacy"."prescription_responses"
  FOR EACH ROW EXECUTE FUNCTION "pharmacy"."block_prescription_response_mutation"();

CREATE OR REPLACE FUNCTION "commerce"."block_fulfilment_event_mutation"()
RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'fulfilment_events are append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "trg_fulfilment_events_append_only"
  BEFORE UPDATE OR DELETE ON "commerce"."fulfilment_events"
  FOR EACH ROW EXECUTE FUNCTION "commerce"."block_fulfilment_event_mutation"();
