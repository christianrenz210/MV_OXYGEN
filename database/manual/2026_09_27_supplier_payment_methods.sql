-- Production equivalent of
--   2026_09_27_000001_add_payment_methods_to_suppliers
--
-- Vercel deploys never run migrations, so run this in the Supabase SQL editor
-- BEFORE deploying the code that reads suppliers.payment_methods.
--
-- Records how each supplier is paid. Backfilled from what is already on the
-- row: a supplier with GCash details recorded is one that takes GCash.
--
-- Safe to run twice.

ALTER TABLE suppliers
    ADD COLUMN IF NOT EXISTS payment_methods json;

UPDATE suppliers
   SET payment_methods = CASE
           WHEN gcash_number IS NOT NULL OR gcash_name IS NOT NULL THEN '["cash","gcash"]'::json
           ELSE '["cash"]'::json
       END
 WHERE payment_methods IS NULL;

INSERT INTO migrations (migration, batch)
SELECT '2026_09_27_000001_add_payment_methods_to_suppliers',
       (SELECT COALESCE(MAX(batch), 0) + 1 FROM migrations)
 WHERE NOT EXISTS (
    SELECT 1 FROM migrations WHERE migration = '2026_09_27_000001_add_payment_methods_to_suppliers'
 );

-- Check it landed:
-- SELECT id, name, payment_methods FROM suppliers ORDER BY id;
