-- Production equivalent of
--   2026_10_21_000001_widen_users_google_avatar
--
-- Google's profile-picture URL can be over 1,000 characters; varchar(500)
-- refused it and "Complete your account" / Continue with Google failed (500).
-- Nothing existing changes. Safe to run twice.

BEGIN;

ALTER TABLE users ALTER COLUMN google_avatar TYPE text;

INSERT INTO migrations (migration, batch)
SELECT '2026_10_21_000001_widen_users_google_avatar',
       (SELECT COALESCE(MAX(batch), 0) + 1 FROM migrations)
 WHERE NOT EXISTS (
    SELECT 1 FROM migrations WHERE migration = '2026_10_21_000001_widen_users_google_avatar'
 );

COMMIT;

-- Check it landed (expect text):
-- SELECT data_type FROM information_schema.columns
--  WHERE table_name = 'users' AND column_name = 'google_avatar';
