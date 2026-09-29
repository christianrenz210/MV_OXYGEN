-- Production equivalent of
--   2026_09_29_000004_two_factor_login
--
-- Two-factor login with an on/off switch. Run this in the Supabase SQL editor
-- BEFORE deploying: the new login reads users.two_factor_enabled on every
-- sign-in.
--
-- Adds one column (default ON, so every customer keeps the email code they
-- already had) and two new tables. Nothing existing is changed.
-- Safe to run twice.

BEGIN;

ALTER TABLE users ADD COLUMN IF NOT EXISTS two_factor_enabled boolean NOT NULL DEFAULT true;

-- "Don't ask again on this device for 30 days". Only a hash of the token.
CREATE TABLE IF NOT EXISTS trusted_devices (
    id           bigserial PRIMARY KEY,
    user_id      bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    token_hash   varchar(64) NOT NULL,
    ip_address   varchar(45),
    user_agent   text,
    last_used_at timestamp(0) without time zone,
    expires_at   timestamp(0) without time zone NOT NULL,
    created_at   timestamp(0) without time zone,
    updated_at   timestamp(0) without time zone
);

CREATE INDEX IF NOT EXISTS trusted_devices_user_id_index ON trusted_devices (user_id);

-- A login code waiting on a new device, shown on the account's other
-- signed-in devices. The code is encrypted with the app key.
CREATE TABLE IF NOT EXISTS login_code_requests (
    id             bigserial PRIMARY KEY,
    user_id        bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    code_encrypted text NOT NULL,
    session_id     varchar(255) NOT NULL,
    ip_address     varchar(45),
    user_agent     text,
    status         varchar(255) NOT NULL DEFAULT 'pending',
    expires_at     timestamp(0) without time zone NOT NULL,
    created_at     timestamp(0) without time zone,
    updated_at     timestamp(0) without time zone
);

CREATE INDEX IF NOT EXISTS login_code_requests_user_id_status_index ON login_code_requests (user_id, status);

INSERT INTO migrations (migration, batch)
SELECT '2026_09_29_000004_two_factor_login',
       (SELECT COALESCE(MAX(batch), 0) + 1 FROM migrations)
 WHERE NOT EXISTS (
    SELECT 1 FROM migrations WHERE migration = '2026_09_29_000004_two_factor_login'
 );

COMMIT;

-- Check it landed (expect 1, 1, 1, and every user ON):
-- SELECT COUNT(*) FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'two_factor_enabled';
-- SELECT COUNT(*) FROM information_schema.tables WHERE table_name = 'trusted_devices';
-- SELECT COUNT(*) FROM information_schema.tables WHERE table_name = 'login_code_requests';
-- SELECT two_factor_enabled, COUNT(*) FROM users GROUP BY 1;
