-- Production equivalent of
--   2026_09_29_000002_allow_preparing_status_everywhere
--
-- Fixes "Start Preparing" on the rentals page, which fails on the live site.
--
-- 2026_09_11_000004 added 'preparing' for MySQL only. Production is Postgres,
-- where rental_requests.status carries a CHECK constraint listing the
-- allowed statuses, and 'preparing' was never added to it. Moving an approved
-- request to Preparing therefore violates the constraint.
--
-- Rebuilds the constraint with every status the app uses. Only widens the
-- list, so no existing row can fail it. Safe to run twice.

BEGIN;

ALTER TABLE rental_requests DROP CONSTRAINT IF EXISTS rental_requests_status_check;

ALTER TABLE rental_requests ADD CONSTRAINT rental_requests_status_check
    CHECK (status IN ('pending', 'approved', 'preparing', 'in_transit', 'delivered', 'rejected', 'completed', 'canceled'));

INSERT INTO migrations (migration, batch)
SELECT '2026_09_29_000002_allow_preparing_status_everywhere',
       (SELECT COALESCE(MAX(batch), 0) + 1 FROM migrations)
 WHERE NOT EXISTS (
    SELECT 1 FROM migrations WHERE migration = '2026_09_29_000002_allow_preparing_status_everywhere'
 );

COMMIT;

-- Check it landed (the list should include 'preparing'):
-- SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'rental_requests_status_check';
