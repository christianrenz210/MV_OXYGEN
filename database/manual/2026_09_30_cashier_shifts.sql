-- Production equivalent of
--   2026_09_30_000001_cashier_shifts
--
-- Cashier Rental Checkout. Run this in the Supabase SQL editor BEFORE
-- deploying: the new cashier page reads cashier_shifts, and counter checkouts
-- write rental_requests.source / cashier_shift_id and deposits.cashier_shift_id.
--
-- Adds one table and three nullable columns; nothing existing is changed.
-- Every existing request is an online one (source defaults to 'online').
-- Safe to run twice.

BEGIN;

CREATE TABLE IF NOT EXISTS cashier_shifts (
    id            bigserial PRIMARY KEY,
    code          varchar(255) NOT NULL,
    user_id       bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    started_at    timestamp(0) without time zone NOT NULL,
    opening_cash  numeric(12, 2) NOT NULL DEFAULT 0,
    ended_at      timestamp(0) without time zone,
    expected_cash numeric(12, 2),
    counted_cash  numeric(12, 2),
    difference    numeric(12, 2),
    notes         text,
    created_at    timestamp(0) without time zone,
    updated_at    timestamp(0) without time zone,
    CONSTRAINT cashier_shifts_code_unique UNIQUE (code)
);

CREATE INDEX IF NOT EXISTS cashier_shifts_user_id_ended_at_index ON cashier_shifts (user_id, ended_at);

ALTER TABLE rental_requests ADD COLUMN IF NOT EXISTS source varchar(255) NOT NULL DEFAULT 'online';
ALTER TABLE rental_requests ADD COLUMN IF NOT EXISTS cashier_shift_id bigint REFERENCES cashier_shifts (id) ON DELETE SET NULL;
ALTER TABLE deposits ADD COLUMN IF NOT EXISTS cashier_shift_id bigint REFERENCES cashier_shifts (id) ON DELETE SET NULL;

INSERT INTO migrations (migration, batch)
SELECT '2026_09_30_000001_cashier_shifts',
       (SELECT COALESCE(MAX(batch), 0) + 1 FROM migrations)
 WHERE NOT EXISTS (
    SELECT 1 FROM migrations WHERE migration = '2026_09_30_000001_cashier_shifts'
 );

COMMIT;

-- Check it landed (expect 1, 1, 1, 1):
-- SELECT COUNT(*) FROM information_schema.tables WHERE table_name = 'cashier_shifts';
-- SELECT COUNT(*) FROM information_schema.columns WHERE table_name = 'rental_requests' AND column_name = 'source';
-- SELECT COUNT(*) FROM information_schema.columns WHERE table_name = 'rental_requests' AND column_name = 'cashier_shift_id';
-- SELECT COUNT(*) FROM information_schema.columns WHERE table_name = 'deposits' AND column_name = 'cashier_shift_id';
