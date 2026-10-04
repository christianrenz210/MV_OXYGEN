-- Production equivalent of
--   2026_10_06_000001_region_vpn_guard
--
-- Admin → Security: "Philippines only" and "Block VPN and server IPs".
-- Run this in the Supabase SQL editor BEFORE deploying: every request reads
-- security_settings and staff_devices.
--
-- Adds three tables and one column; both switches start OFF, so nothing
-- changes for visitors until the admin turns them on. Safe to run twice.

BEGIN;

CREATE TABLE IF NOT EXISTS security_settings (
    id          bigserial PRIMARY KEY,
    key         varchar(50) NOT NULL,
    value       varchar(255),
    updated_by  bigint REFERENCES users (id) ON DELETE SET NULL,
    created_at  timestamp(0) without time zone,
    updated_at  timestamp(0) without time zone,
    CONSTRAINT security_settings_key_unique UNIQUE (key)
);

CREATE TABLE IF NOT EXISTS ip_checks (
    id          bigserial PRIMARY KEY,
    ip          varchar(45) NOT NULL,
    country     varchar(2),
    is_vpn      boolean NOT NULL DEFAULT false,
    vpn_type    varchar(40),
    provider    varchar(255),
    checked_at  timestamp(0) without time zone NOT NULL,
    CONSTRAINT ip_checks_ip_unique UNIQUE (ip)
);
CREATE INDEX IF NOT EXISTS ip_checks_checked_at_index ON ip_checks (checked_at);

CREATE TABLE IF NOT EXISTS staff_devices (
    id            bigserial PRIMARY KEY,
    device_id     varchar(64) NOT NULL,
    user_id       bigint REFERENCES users (id) ON DELETE SET NULL,
    last_seen_at  timestamp(0) without time zone,
    created_at    timestamp(0) without time zone,
    updated_at    timestamp(0) without time zone,
    CONSTRAINT staff_devices_device_id_unique UNIQUE (device_id)
);

ALTER TABLE page_visits ADD COLUMN IF NOT EXISTS refused_reason varchar(20);

INSERT INTO migrations (migration, batch)
SELECT '2026_10_06_000001_region_vpn_guard',
       (SELECT COALESCE(MAX(batch), 0) + 1 FROM migrations)
 WHERE NOT EXISTS (
    SELECT 1 FROM migrations WHERE migration = '2026_10_06_000001_region_vpn_guard'
 );

COMMIT;

-- Check it landed (expect 3, then 1):
-- SELECT COUNT(*) FROM information_schema.tables  WHERE table_name IN ('security_settings', 'ip_checks', 'staff_devices');
-- SELECT COUNT(*) FROM information_schema.columns WHERE table_name = 'page_visits' AND column_name = 'refused_reason';
--
-- Emergency: switch both protections off without signing in:
--   UPDATE security_settings SET value = '0' WHERE key IN ('philippines_only', 'block_vpn');
--   (takes effect within a minute)
