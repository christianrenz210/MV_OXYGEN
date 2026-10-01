-- Production equivalent of
--   2026_10_02_000002_visitor_security
--
-- Admin → Security. Run this in the Supabase SQL editor BEFORE deploying:
-- every request checks blocked_ips, and visitor pages are written to
-- page_visits (kept 30 days).
--
-- Adds two tables; nothing existing is changed. Safe to run twice.

BEGIN;

CREATE TABLE IF NOT EXISTS page_visits (
    id          bigserial PRIMARY KEY,
    ip          varchar(45) NOT NULL,
    session_id  varchar(255),
    method      varchar(10) NOT NULL,
    path        varchar(500) NOT NULL,
    status      smallint NOT NULL,
    user_agent  text,
    referer     varchar(500),
    is_bot      boolean NOT NULL DEFAULT false,
    created_at  timestamp(0) without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS page_visits_created_at_index ON page_visits (created_at);
CREATE INDEX IF NOT EXISTS page_visits_ip_created_at_index ON page_visits (ip, created_at);

CREATE TABLE IF NOT EXISTS blocked_ips (
    id          bigserial PRIMARY KEY,
    ip          varchar(45) NOT NULL,
    reason      varchar(255),
    blocked_by  bigint REFERENCES users (id) ON DELETE SET NULL,
    created_at  timestamp(0) without time zone,
    updated_at  timestamp(0) without time zone,
    CONSTRAINT blocked_ips_ip_unique UNIQUE (ip)
);

INSERT INTO migrations (migration, batch)
SELECT '2026_10_02_000002_visitor_security',
       (SELECT COALESCE(MAX(batch), 0) + 1 FROM migrations)
 WHERE NOT EXISTS (
    SELECT 1 FROM migrations WHERE migration = '2026_10_02_000002_visitor_security'
 );

COMMIT;

-- Check it landed (expect 2):
-- SELECT COUNT(*) FROM information_schema.tables WHERE table_name IN ('page_visits', 'blocked_ips');
