-- Suppliers: supplier_code, status, status_reason
--
-- Run this in the Supabase SQL editor BEFORE deploying, not after. The deploy
-- never runs migrations (vercel.json's buildCommand is only `npm run build`),
-- and the new code writes all three columns immediately: adding a supplier
-- sets status, and archiving writes status_reason.
--
-- Safe to run twice.

ALTER TABLE suppliers
    ADD COLUMN IF NOT EXISTS supplier_code varchar(255),
    ADD COLUMN IF NOT EXISTS status        varchar(255) NOT NULL DEFAULT 'active',
    ADD COLUMN IF NOT EXISTS status_reason varchar(255);

CREATE UNIQUE INDEX IF NOT EXISTS suppliers_supplier_code_unique
    ON suppliers (supplier_code);

-- Carry the old boolean over. `is_active` is deliberately kept and stays in
-- step with `status` from the model, because SupplierOrderController still
-- filters on it when listing suppliers to order from.
UPDATE suppliers SET status = 'inactive' WHERE is_active = false;

-- Derive each code from the primary key, exactly as Supplier::codeFor() does
-- for new rows. Numbering 1..n by creation order instead would put existing
-- suppliers on a different scheme from every later one.
UPDATE suppliers
   SET supplier_code = 'SUP-' || LPAD(id::text, 4, '0')
 WHERE supplier_code IS NULL;

-- Tell Laravel the migration is already applied.
INSERT INTO migrations (migration, batch)
SELECT '2026_09_26_000003_add_code_and_status_to_suppliers',
       (SELECT COALESCE(MAX(batch), 0) + 1 FROM migrations)
WHERE NOT EXISTS (
    SELECT 1 FROM migrations
    WHERE migration = '2026_09_26_000003_add_code_and_status_to_suppliers'
);

-- Check it landed:
-- SELECT supplier_code, name, status, status_reason, is_active
--   FROM suppliers ORDER BY id;
