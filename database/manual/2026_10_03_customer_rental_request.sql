-- Production equivalent of
--   2026_10_03_000001_customer_rental_request_fields
--
-- Section L, Customer Account. Run this in the Supabase SQL editor BEFORE
-- deploying: the new Request a Rental form saves these columns.
--
-- Adds columns to rental_requests only; existing rows keep their values and
-- get a Fulfillment Method worked out from their address. Safe to run twice.

BEGIN;

ALTER TABLE rental_requests ADD COLUMN IF NOT EXISTS fulfillment_method       varchar(20);
ALTER TABLE rental_requests ADD COLUMN IF NOT EXISTS alternate_contact_number varchar(20);
ALTER TABLE rental_requests ADD COLUMN IF NOT EXISTS landmark                 varchar(255);
ALTER TABLE rental_requests ADD COLUMN IF NOT EXISTS preferred_delivery_at    timestamp(0) without time zone;
ALTER TABLE rental_requests ADD COLUMN IF NOT EXISTS rental_charge            numeric(10, 2);
ALTER TABLE rental_requests ADD COLUMN IF NOT EXISTS security_deposit         numeric(10, 2) NOT NULL DEFAULT 0;
ALTER TABLE rental_requests ADD COLUMN IF NOT EXISTS estimated_total          numeric(10, 2);
ALTER TABLE rental_requests ADD COLUMN IF NOT EXISTS terms_accepted_at        timestamp(0) without time zone;

UPDATE rental_requests
   SET fulfillment_method = CASE WHEN address IN ('Pickup at Store', 'Pickup') THEN 'pickup' ELSE 'delivery' END
 WHERE fulfillment_method IS NULL;

INSERT INTO migrations (migration, batch)
SELECT '2026_10_03_000001_customer_rental_request_fields',
       (SELECT COALESCE(MAX(batch), 0) + 1 FROM migrations)
 WHERE NOT EXISTS (
    SELECT 1 FROM migrations WHERE migration = '2026_10_03_000001_customer_rental_request_fields'
 );

COMMIT;

-- Check it landed (expect 8):
-- SELECT COUNT(*) FROM information_schema.columns
--  WHERE table_name = 'rental_requests'
--    AND column_name IN ('fulfillment_method', 'alternate_contact_number', 'landmark', 'preferred_delivery_at',
--                        'rental_charge', 'security_deposit', 'estimated_total', 'terms_accepted_at');
