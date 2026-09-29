-- Production equivalent of
--   2026_09_29_000001_physical_tanks
--
-- Vercel deploys never run migrations. Run this in the Supabase SQL editor
-- BEFORE deploying: the new code reads tank_types and one row per cylinder,
-- and would break against the old aggregate shape.
--
-- WHAT PRODUCTION HELD (checked 29 Sep 2026):
--   tanks: one row, id 21, ACE-0001 "Acetylene", quantity 71, price 1100,
--          last_refilled 2026-09-22
--   no rental request between approved and delivered, no open maintenance
--
-- So the split is simple: 71 available cylinders, ACE-0001 to ACE-0071. Row 21
-- is reused as ACE-0001 so the foreign keys from purchase_requests and
-- inventory_quantity_logs stay valid.
--
-- THE GUARD. The Laravel migration also rebuilds cylinders that are out on
-- hire or under maintenance, because `quantity` counted only the shelf. This
-- script does not, so it refuses to run if any exist rather than silently lose
-- them. If it stops with that message, the state has changed since 29 Sep —
-- ask before going further.
--
-- Everything is in one transaction: if any statement fails, nothing changes.
-- Backups are taken first; to undo, see the ROLLBACK notes at the end.

BEGIN;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM rental_requests WHERE status IN ('approved', 'preparing', 'in_transit', 'delivered')) THEN
        RAISE EXCEPTION 'Active rentals exist; this script only handles a fleet with nothing out on hire.';
    END IF;
    IF EXISTS (SELECT 1 FROM maintenances WHERE status IN ('pending', 'in_maintenance')) THEN
        RAISE EXCEPTION 'Open maintenance records exist; this script only handles a fleet with nothing under maintenance.';
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'tank_types') THEN
        RAISE EXCEPTION 'tank_types already exists; this has been run before.';
    END IF;
END $$;

-- 1. Backups -----------------------------------------------------------------
CREATE TABLE tanks_backup_20260929 AS SELECT * FROM tanks;
CREATE TABLE maintenances_backup_20260929 AS SELECT * FROM maintenances;
CREATE TABLE rental_request_refs_backup_20260929 AS SELECT id, assigned_tank_id FROM rental_requests;
CREATE TABLE rental_refs_backup_20260929 AS SELECT id, tank_id FROM rentals;

-- 2. New tables and columns --------------------------------------------------
CREATE TABLE tank_types (
    id          bigserial PRIMARY KEY,
    name        varchar(255) NOT NULL,
    rental_rate numeric(12, 2) NOT NULL DEFAULT 0,
    image       varchar(255),
    created_at  timestamp(0) without time zone,
    updated_at  timestamp(0) without time zone,
    CONSTRAINT tank_types_name_unique UNIQUE (name)
);

ALTER TABLE tanks
    ADD COLUMN tank_type_id bigint REFERENCES tank_types (id),
    ADD COLUMN last_refilled_at timestamp(0) without time zone;

CREATE TABLE tank_refills (
    id          bigserial PRIMARY KEY,
    tank_id     bigint NOT NULL REFERENCES tanks (id),
    refilled_at timestamp(0) without time zone NOT NULL,
    recorded_by bigint REFERENCES users (id) ON DELETE SET NULL,
    notes       varchar(255),
    created_at  timestamp(0) without time zone,
    updated_at  timestamp(0) without time zone
);

CREATE TABLE rental_request_tanks (
    id                bigserial PRIMARY KEY,
    rental_request_id bigint NOT NULL REFERENCES rental_requests (id) ON DELETE CASCADE,
    tank_id           bigint NOT NULL REFERENCES tanks (id),
    created_at        timestamp(0) without time zone,
    updated_at        timestamp(0) without time zone,
    CONSTRAINT rental_request_tanks_rental_request_id_tank_id_unique UNIQUE (rental_request_id, tank_id)
);

ALTER TABLE maintenances
    ADD COLUMN tank_id bigint REFERENCES tanks (id),
    ADD COLUMN issue varchar(255),
    ADD COLUMN started_at timestamp(0) without time zone,
    ADD COLUMN completed_at timestamp(0) without time zone;

-- 3. The type: rate and image move off the tank row -------------------------
INSERT INTO tank_types (name, rental_rate, image, created_at, updated_at)
SELECT tank_type, MAX(price), MAX(image), now(), now()
  FROM tanks
 GROUP BY tank_type;

-- 4. Row 21 becomes the first cylinder --------------------------------------
UPDATE tanks t
   SET tank_type_id     = tt.id,
       status           = 'available',
       last_refilled_at = t.last_refilled::timestamp,
       updated_at       = now()
  FROM tank_types tt
 WHERE tt.name = t.tank_type;

-- 5. The other 70: ACE-0002 to ACE-0071 -------------------------------------
INSERT INTO tanks (tank_id, tank_type, tank_type_id, status, last_refilled_at, quantity, price, created_at, updated_at)
SELECT 'ACE-' || lpad(n::text, 4, '0'),
       src.tank_type, src.tank_type_id, 'available', src.last_refilled_at,
       1, 0,              -- columns dropped in step 7; required until then
       now(), now()
  FROM tanks src
 CROSS JOIN generate_series(2, (SELECT quantity FROM tanks WHERE tank_id = 'ACE-0001')) AS n
 WHERE src.tank_id = 'ACE-0001';

-- 6. Each cylinder's refill history starts with the carried-over date -------
INSERT INTO tank_refills (tank_id, refilled_at, notes, created_at, updated_at)
SELECT id, last_refilled_at, 'Carried over from the aggregate record', now(), now()
  FROM tanks
 WHERE last_refilled_at IS NOT NULL;

-- 7. Drop what is now derived ------------------------------------------------
ALTER TABLE tanks
    DROP COLUMN quantity,
    DROP COLUMN price,
    DROP COLUMN last_refilled,
    DROP COLUMN image;

ALTER TABLE maintenances DROP COLUMN quantity;

-- 8. Tell Laravel it is applied ----------------------------------------------
INSERT INTO migrations (migration, batch)
SELECT '2026_09_29_000001_physical_tanks',
       (SELECT COALESCE(MAX(batch), 0) + 1 FROM migrations)
 WHERE NOT EXISTS (
    SELECT 1 FROM migrations WHERE migration = '2026_09_29_000001_physical_tanks'
 );

COMMIT;

-- Check it landed (expect 71 / 1 / 71, and ACE-0001 .. ACE-0071):
-- SELECT COUNT(*) FROM tanks;
-- SELECT COUNT(*) FROM tank_types;
-- SELECT COUNT(*) FROM tank_refills;
-- SELECT MIN(tank_id), MAX(tank_id), COUNT(DISTINCT tank_id) FROM tanks;
--
-- ROLLBACK, only if needed (restores the aggregate row from the backups):
--   BEGIN;
--   DROP TABLE rental_request_tanks, tank_refills;
--   DELETE FROM tanks WHERE id NOT IN (SELECT id FROM tanks_backup_20260929);
--   ALTER TABLE tanks DROP COLUMN tank_type_id, DROP COLUMN last_refilled_at,
--       ADD COLUMN quantity integer NOT NULL DEFAULT 0, ADD COLUMN price numeric NOT NULL DEFAULT 0,
--       ADD COLUMN last_refilled date, ADD COLUMN image varchar(255);
--   UPDATE tanks t SET quantity = b.quantity, price = b.price, last_refilled = b.last_refilled,
--       image = b.image, status = b.status FROM tanks_backup_20260929 b WHERE b.id = t.id;
--   ALTER TABLE maintenances DROP COLUMN tank_id, DROP COLUMN issue, DROP COLUMN started_at,
--       DROP COLUMN completed_at, ADD COLUMN quantity integer NOT NULL DEFAULT 1;
--   DROP TABLE tank_types;
--   DELETE FROM migrations WHERE migration = '2026_09_29_000001_physical_tanks';
--   COMMIT;
