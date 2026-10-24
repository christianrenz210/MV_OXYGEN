-- Production equivalent of
--   2026_10_23_000001_restore_customer_refill_requests
--
-- Needed before My Rentals > Refills can open on the live site. Without it,
-- /user/refills fails (500) with "column rental_requests.source_rental_id
-- does not exist", and refill pricing has no tank_types.content_price /
-- deposit_price to read.
--
-- Adds three nullable columns and fills the two new price columns once from
-- config/tanks.php (deposit_contract_rates + rental_price_aliases), falling
-- back to the type's rental_rate and the PHP 1,000 minimum deposit, exactly
-- as the migration does. request_type already allows 'refill' on Postgres.
-- Nothing existing changes. Safe to run twice.

BEGIN;

ALTER TABLE tank_types ADD COLUMN IF NOT EXISTS content_price numeric(10, 2) NULL;
ALTER TABLE tank_types ADD COLUMN IF NOT EXISTS deposit_price numeric(10, 2) NULL;

WITH terms (tank_type, deposit, contract) AS (VALUES
    ('mo2 (medical oxygen big)', 7000, 600),
    ('flask type standard', 3500, 1540),
    ('mo2 medium', 5000, 500),
    ('flask type small', 3000, 350),
    ('io2 (industrial oxygen)', 7000, 570),
    ('acetylene', 7000, 1700),
    ('argon big', 7000, 2000),
    ('argon small', 4000, 1100),
    ('nitro big (nitrogen)', 7000, 900),
    ('nitro small (nitrogen)', 4000, 700)
), aliases (alias, tank_type) AS (VALUES
    ('medical oxygen big', 'mo2 (medical oxygen big)'),
    ('mo2', 'mo2 (medical oxygen big)'),
    ('mo2 big', 'mo2 (medical oxygen big)'),
    ('medical oxygen medium', 'mo2 medium'),
    ('medical oxygen meduim', 'mo2 medium'),
    ('industrial oxygen', 'io2 (industrial oxygen)'),
    ('io2', 'io2 (industrial oxygen)'),
    ('nitro', 'nitro big (nitrogen)'),
    ('nitro big', 'nitro big (nitrogen)'),
    ('nitrogen big', 'nitro big (nitrogen)'),
    ('nitro small', 'nitro small (nitrogen)'),
    ('nitrogen small', 'nitro small (nitrogen)')
)
UPDATE tank_types tt
   SET content_price = COALESCE(t.contract, tt.rental_rate),
       deposit_price = COALESCE(t.deposit, 1000)
  FROM tank_types src
  LEFT JOIN aliases a ON a.alias = lower(trim(src.name))
  LEFT JOIN terms t ON t.tank_type = COALESCE(a.tank_type, lower(trim(src.name)))
 WHERE tt.id = src.id
   AND tt.content_price IS NULL
   AND tt.deposit_price IS NULL;

ALTER TABLE rental_requests ADD COLUMN IF NOT EXISTS source_rental_id bigint NULL;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'rental_requests_source_rental_id_foreign') THEN
        ALTER TABLE rental_requests ADD CONSTRAINT rental_requests_source_rental_id_foreign
            FOREIGN KEY (source_rental_id) REFERENCES rentals (id) ON DELETE RESTRICT;
    END IF;
END $$;

INSERT INTO migrations (migration, batch)
SELECT '2026_10_23_000001_restore_customer_refill_requests',
       (SELECT COALESCE(MAX(batch), 0) + 1 FROM migrations)
 WHERE NOT EXISTS (
    SELECT 1 FROM migrations WHERE migration = '2026_10_23_000001_restore_customer_refill_requests'
 );

COMMIT;

-- Check it landed (expect three rows, and a price on every tank type):
-- SELECT table_name, column_name FROM information_schema.columns
--  WHERE (table_name = 'rental_requests' AND column_name = 'source_rental_id')
--     OR (table_name = 'tank_types' AND column_name IN ('content_price', 'deposit_price'));
-- SELECT name, rental_rate, content_price, deposit_price FROM tank_types ORDER BY id;
