-- Supplier product catalogue: product_type
--
-- Run this in the Supabase SQL editor BEFORE deploying, not after. The deploy
-- itself never runs migrations (vercel.json's buildCommand is only
-- `npm run build`), and once the new code is live the supplier "Add Product"
-- form writes product_type, so without this column saving a product fails.
--
-- Reading is unaffected either way: the artwork accessor returns null for a
-- missing product_type rather than erroring, so existing rows stay visible.
--
-- One column only. Capacity is part of the item name on the shop's price
-- board -- "Argon Big" is the whole product -- so there is no separate size
-- to store, and the cylinder artwork is derived from this value rather than
-- saved beside it.
--
-- Safe to run twice.

ALTER TABLE supplier_products
    ADD COLUMN IF NOT EXISTS product_type varchar(255);

-- Point the products that already exist at their catalogue entry, so they get
-- a cylinder on screen without anyone re-entering them. Matched ignoring case
-- and punctuation, because the names were typed by hand.
--
-- A name that still does not match -- a misspelling such as "Medical Oxygen
-- Meduim" -- is left null on purpose rather than guessed at. Those rows still
-- show the right cylinder: the artwork falls back to matching the gas word.
UPDATE supplier_products p
   SET product_type = c.name
  FROM (VALUES
          ('Argon Small'), ('Argon Big'), ('Nitro'),
          ('Medical Oxygen Big'), ('Medical Oxygen Medium'),
          ('Flask Type Standard'), ('Flask Type Small'),
          ('Industrial Oxygen'), ('Acetylene')
       ) AS c(name)
 WHERE p.product_type IS NULL
   AND regexp_replace(lower(p.product_name), '[^a-z0-9]', '', 'g')
     = regexp_replace(lower(c.name),         '[^a-z0-9]', '', 'g');

-- Tell Laravel both migrations are already applied, so a future
-- `artisan migrate` against production does not repeat them.
INSERT INTO migrations (migration, batch)
SELECT m.name, (SELECT COALESCE(MAX(batch), 0) + 1 FROM migrations)
  FROM (VALUES
          ('2026_09_26_000001_add_product_type_to_supplier_products'),
          ('2026_09_26_000002_backfill_supplier_product_types')
       ) AS m(name)
 WHERE NOT EXISTS (
    SELECT 1 FROM migrations WHERE migration = m.name
 );

-- Check it landed:
-- SELECT product_name, product_type FROM supplier_products ORDER BY id;
