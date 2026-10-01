-- Production equivalent of
--   2026_10_01_000001_delivery_tasks
--
-- Section K — Delivery Rider. Run this in the Supabase SQL editor BEFORE
-- deploying: the rider pages and the admin's Assign Rider / Assign Pickup read
-- and write delivery_tasks.
--
-- Adds one table; nothing existing is changed. Requests already out for
-- delivery or delivered by a rider get a matching task so the rider's history
-- is not empty. Safe to run twice.

BEGIN;

CREATE TABLE IF NOT EXISTS delivery_tasks (
    id                bigserial PRIMARY KEY,
    code              varchar(255) NOT NULL,
    type              varchar(20) NOT NULL,
    rental_request_id bigint NOT NULL REFERENCES rental_requests (id) ON DELETE CASCADE,
    rider_id          bigint REFERENCES users (id) ON DELETE SET NULL,
    assigned_by       bigint REFERENCES users (id) ON DELETE SET NULL,
    status            varchar(20) NOT NULL DEFAULT 'assigned',
    scheduled_date    date NOT NULL,
    started_at        timestamp(0) without time zone,
    completed_at      timestamp(0) without time zone,
    failed_at         timestamp(0) without time zone,
    failed_reason     varchar(255),
    failed_note       text,
    pod_signed_by     varchar(255),
    pod_notes         text,
    pod_photo         varchar(255),
    created_at        timestamp(0) without time zone,
    updated_at        timestamp(0) without time zone,
    CONSTRAINT delivery_tasks_code_unique UNIQUE (code)
);

CREATE INDEX IF NOT EXISTS delivery_tasks_rider_id_status_index ON delivery_tasks (rider_id, status);
CREATE INDEX IF NOT EXISTS delivery_tasks_rental_request_id_type_index ON delivery_tasks (rental_request_id, type);

INSERT INTO delivery_tasks (code, type, rental_request_id, rider_id, status, scheduled_date,
                            started_at, completed_at, pod_signed_by, pod_notes, pod_photo, created_at, updated_at)
SELECT 'DEL-' || to_char(rr.created_at, 'YYYY') || '-' ||
           lpad((row_number() OVER (PARTITION BY to_char(rr.created_at, 'YYYY') ORDER BY rr.id))::text, 4, '0'),
       'delivery', rr.id, rr.rider_id,
       CASE WHEN rr.status = 'in_transit' THEN 'in_progress' ELSE 'completed' END,
       COALESCE(rr.start_date, rr.created_at::date),
       rr.updated_at,
       CASE WHEN rr.status = 'in_transit' THEN NULL ELSE COALESCE(rr.pod_delivered_at, rr.updated_at) END,
       rr.pod_signed_by, rr.pod_notes, rr.pod_photo, NOW(), NOW()
  FROM rental_requests rr
 WHERE rr.rider_id IS NOT NULL
   AND rr.status IN ('in_transit', 'delivered', 'completed')
   AND NOT EXISTS (SELECT 1 FROM delivery_tasks t WHERE t.rental_request_id = rr.id);

INSERT INTO migrations (migration, batch)
SELECT '2026_10_01_000001_delivery_tasks',
       (SELECT COALESCE(MAX(batch), 0) + 1 FROM migrations)
 WHERE NOT EXISTS (
    SELECT 1 FROM migrations WHERE migration = '2026_10_01_000001_delivery_tasks'
 );

COMMIT;

-- Check it landed (expect 1, then the number of backfilled tasks):
-- SELECT COUNT(*) FROM information_schema.tables WHERE table_name = 'delivery_tasks';
-- SELECT status, COUNT(*) FROM delivery_tasks GROUP BY status;
