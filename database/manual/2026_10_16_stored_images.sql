-- Production equivalent of
--   2026_10_16_000001_stored_images
--
-- Uploaded pictures (proof-of-delivery photos, profile pictures, tank type
-- images) kept in the database, because Vercel's disk is read-only and none
-- of them was being saved. Run this in the Supabase SQL editor BEFORE
-- deploying: uploads write to this table.
--
-- Adds one table; no existing column changes. Safe to run twice.

BEGIN;

CREATE TABLE IF NOT EXISTS stored_images (
    id          bigserial PRIMARY KEY,
    key         varchar(64) NOT NULL,
    mime        varchar(100) NOT NULL,
    bytes       integer NOT NULL,
    data        text NOT NULL,
    created_at  timestamp(0) without time zone,
    updated_at  timestamp(0) without time zone,
    CONSTRAINT stored_images_key_unique UNIQUE (key)
);

INSERT INTO migrations (migration, batch)
SELECT '2026_10_16_000001_stored_images',
       (SELECT COALESCE(MAX(batch), 0) + 1 FROM migrations)
 WHERE NOT EXISTS (
    SELECT 1 FROM migrations WHERE migration = '2026_10_16_000001_stored_images'
 );

COMMIT;

-- Check it landed (expect 1):
-- SELECT COUNT(*) FROM information_schema.tables WHERE table_name = 'stored_images';
