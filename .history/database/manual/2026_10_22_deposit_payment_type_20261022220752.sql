-- Production equivalent of
--   2026_10_22_000001_add_deposit_payment_type
--
-- Needed before customers can choose Deposit as their payment on the live
-- site. Without it, submitting a Deposit request fails the CHECK constraint
-- on rental_requests.payment_type.
--
-- payment_type was created as enum('partial', 'full'); on Postgres that is a
-- varchar with a CHECK constraint. Each constraint is rebuilt to also allow
-- 'deposit'. Only widens the lists, so no existing row can fail them. Safe to
-- run twice.

BEGIN;

ALTER TABLE rental_requests DROP CONSTRAINT IF EXISTS rental_requests_payment_type_check;
ALTER TABLE rental_requests ADD CONSTRAINT rental_requests_payment_type_check
    CHECK (payment_type IN ('partial', 'full', 'deposit'));

ALTER TABLE rentals DROP CONSTRAINT IF EXISTS rentals_payment_type_check;
ALTER TABLE rentals ADD CONSTRAINT rentals_payment_type_check
    CHECK (payment_type IN ('partial', 'full', 'deposit'));

ALTER TABLE sales DROP CONSTRAINT IF EXISTS sales_payment_type_check;
ALTER TABLE sales ADD CONSTRAINT sales_payment_type_check
    CHECK (payment_type IN ('partial', 'full', 'deposit'));

INSERT INTO migrations (migration, batch)
SELECT '2026_10_22_000001_add_deposit_payment_type',
       (SELECT COALESCE(MAX(batch), 0) + 1 FROM migrations)
 WHERE NOT EXISTS (
    SELECT 1 FROM migrations WHERE migration = '2026_10_22_000001_add_deposit_payment_type'
 );

COMMIT;

-- Check it landed (each list should include 'deposit'):
-- SELECT conname, pg_get_constraintdef(oid) FROM pg_constraint
--  WHERE conname IN ('rental_requests_payment_type_check', 'rentals_payment_type_check', 'sales_payment_type_check');
