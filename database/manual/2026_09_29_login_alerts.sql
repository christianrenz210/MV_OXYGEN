-- Production equivalent of
--   2026_09_29_000003_create_login_alerts
--
-- "Was this you?" for customers signed in on another device. Run this in the
-- Supabase SQL editor BEFORE deploying: the new code reads login_alerts and
-- users.password_change_required_at on every customer page and at login.
--
-- Only adds a table and a nullable column; nothing existing is changed.
-- Safe to run twice.

BEGIN;

CREATE TABLE IF NOT EXISTS login_alerts (
    id           bigserial PRIMARY KEY,
    user_id      bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    session_id   varchar(255) NOT NULL,
    ip_address   varchar(45),
    user_agent   text,
    status       varchar(255) NOT NULL DEFAULT 'pending',
    responded_at timestamp(0) without time zone,
    created_at   timestamp(0) without time zone,
    updated_at   timestamp(0) without time zone
);

CREATE INDEX IF NOT EXISTS login_alerts_user_id_status_index ON login_alerts (user_id, status);

ALTER TABLE users ADD COLUMN IF NOT EXISTS password_change_required_at timestamp(0) without time zone;

INSERT INTO migrations (migration, batch)
SELECT '2026_09_29_000003_create_login_alerts',
       (SELECT COALESCE(MAX(batch), 0) + 1 FROM migrations)
 WHERE NOT EXISTS (
    SELECT 1 FROM migrations WHERE migration = '2026_09_29_000003_create_login_alerts'
 );

COMMIT;

-- Check it landed (expect 1 and 1):
-- SELECT COUNT(*) FROM information_schema.tables WHERE table_name = 'login_alerts';
-- SELECT COUNT(*) FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'password_change_required_at';
