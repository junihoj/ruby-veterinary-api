-- Phase 1 frontend: SEO-friendly public team profile slugs.
-- Additive: nullable column, backfill from display_name with deterministic
-- collision suffixes, then enforce NOT NULL + unique index.

ALTER TABLE "content"."staff_profiles" ADD COLUMN "slug" TEXT;

WITH base AS (
    SELECT
        "id",
        "sort_order",
        COALESCE(
            NULLIF(
                trim(BOTH '-' FROM
                    regexp_replace(
                        regexp_replace(lower("display_name"), '[^a-z0-9]+', '-', 'g'),
                        '-+', '-', 'g'
                    )
                ),
                ''
            ),
            'staff-' || left("id"::text, 8)
        ) AS base_slug
    FROM "content"."staff_profiles"
),
numbered AS (
    SELECT
        "id",
        left(base_slug, 80) AS base_slug,
        row_number() OVER (
            PARTITION BY left(base_slug, 80)
            ORDER BY "sort_order" ASC, "id" ASC
        ) AS rn
    FROM base
)
UPDATE "content"."staff_profiles" sp
SET "slug" = CASE
    WHEN n.rn = 1 THEN n.base_slug
    ELSE n.base_slug || '-' || n.rn
END
FROM numbered n
WHERE sp."id" = n."id";

ALTER TABLE "content"."staff_profiles" ALTER COLUMN "slug" SET NOT NULL;
CREATE UNIQUE INDEX "uq_staff_profiles_slug"
  ON "content"."staff_profiles" ("slug");
