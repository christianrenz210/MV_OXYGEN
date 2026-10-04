-- Production equivalent of
--   2026_10_05_000001_device_blocking
--
-- Admin → Security: block a device (not just an IP), IP ranges, and automatic
-- blocks for flooding. Run this in the Supabase SQL editor BEFORE deploying:
-- every request checks blocked_devices.
--
-- Existing blocked IPs stay blocked and are marked "manual". Safe to run twice.

BEGIN;

CREATE TABLE IF NOT EXISTS blocked_devices (
    id          bigserial PRIMARY KEY,
    device_id   varchar(64) NOT NULL,
    reason      varchar(255),
    source      varchar(20) NOT NULL DEFAULT 'manual',
    blocked_by  bigint REFERENCES users (id) ON DELETE SET NULL,
    last_ip     varchar(45),
    user_agent  text,
    created_at  timestamp(0) without time zone,
    updated_at  timestamp(0) without time zone,
    CONSTRAINT blocked_devices_device_id_unique UNIQUE (device_id)
);

-- Room for a range such as 45.128.37.0/24.
ALTER TABLE blocked_ips ALTER COLUMN ip TYPE varchar(50);
ALTER TABLE blocked_ips ADD COLUMN IF NOT EXISTS source    varchar(20) NOT NULL DEFAULT 'manual';
ALTER TABLE blocked_ips ADD COLUMN IF NOT EXISTS device_id varchar(64);
CREATE INDEX IF NOT EXISTS blocked_ips_device_id_index ON blocked_ips (device_id);

ALTER TABLE page_visits ADD COLUMN IF NOT EXISTS device_id varchar(64);
CREATE INDEX IF NOT EXISTS page_visits_device_id_index ON page_visits (device_id);

INSERT INTO migrations (migration, batch)
SELECT '2026_10_05_000001_device_blocking',
       (SELECT COALESCE(MAX(batch), 0) + 1 FROM migrations)
 WHERE NOT EXISTS (
    SELECT 1 FROM migrations WHERE migration = '2026_10_05_000001_device_blocking'
 );

COMMIT;

-- Check it landed (expect 1, then 2, then 1):
-- SELECT COUNT(*) FROM information_schema.tables  WHERE table_name = 'blocked_devices';
-- SELECT COUNT(*) FROM information_schema.columns WHERE table_name = 'blocked_ips' AND column_name IN ('source', 'device_id');
-- SELECT COUNT(*) FROM information_schema.columns WHERE table_name = 'page_visits' AND column_name = 'device_id';
--
-- If the admin is ever blocked by mistake, this clears every automatic block:
--   DELETE FROM blocked_devices WHERE source <> 'manual';
--   DELETE FROM blocked_ips     WHERE source <> 'manual';
