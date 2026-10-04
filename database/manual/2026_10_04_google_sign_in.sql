-- Production equivalent of
--   2026_10_04_000001_google_sign_in
--
-- "Continue with Google" for customers. Run this in the Supabase SQL editor
-- BEFORE deploying: signing in with Google reads and writes these columns.
--
-- Adds two empty columns to users; nothing existing changes. Safe to run twice.

BEGIN;

ALTER TABLE users ADD COLUMN IF NOT EXISTS google_id     varchar(255);
ALTER TABLE users ADD COLUMN IF NOT EXISTS google_avatar varchar(500);

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_google_id_unique') THEN
        ALTER TABLE users ADD CONSTRAINT users_google_id_unique UNIQUE (google_id);
    END IF;
END $$;

INSERT INTO migrations (migration, batch)
SELECT '2026_10_04_000001_google_sign_in',
       (SELECT COALESCE(MAX(batch), 0) + 1 FROM migrations)
 WHERE NOT EXISTS (
    SELECT 1 FROM migrations WHERE migration = '2026_10_04_000001_google_sign_in'
 );

COMMIT;

-- Check it landed (expect 2):
-- SELECT COUNT(*) FROM information_schema.columns
--  WHERE table_name = 'users' AND column_name IN ('google_id', 'google_avatar');
