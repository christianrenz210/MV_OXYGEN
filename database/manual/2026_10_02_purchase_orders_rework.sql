-- Production equivalent of
--   2026_10_02_000001_purchase_orders_rework
--
-- Section H — Purchase Orders. Run this in the Supabase SQL editor BEFORE
-- deploying: the new Purchase Orders pages read the new columns and tables.
--
-- - status becomes the fulfillment status: draft, awaiting_delivery,
--   partially_received, fully_received, closed, cancelled (old values mapped)
-- - drafts, additional charges, issue/ship/close/cancel dates, cancel reason
-- - per-line type (new cylinders / refill service)
-- - receipts + receipt lines, payment date/reference/proof, activity log
-- - existing received quantities become one receipt, capped at the ordered
--   amount (repairs any 18/6 rows); fully received + paid becomes closed
-- Safe to run twice.

BEGIN;

ALTER TABLE purchase_orders DROP CONSTRAINT IF EXISTS purchase_orders_status_check;
ALTER TABLE purchase_orders ALTER COLUMN status TYPE varchar(30), ALTER COLUMN status SET DEFAULT 'draft';

ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS subtotal numeric(12, 2) NOT NULL DEFAULT 0;
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS additional_charges numeric(12, 2) NOT NULL DEFAULT 0;
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS issued_at timestamp(0) without time zone;
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS shipped_at timestamp(0) without time zone;
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS closed_at timestamp(0) without time zone;
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS cancelled_at timestamp(0) without time zone;
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS cancel_reason text;

ALTER TABLE purchase_order_items ADD COLUMN IF NOT EXISTS line_type varchar(20) NOT NULL DEFAULT 'new_cylinders';

ALTER TABLE purchase_order_payments ADD COLUMN IF NOT EXISTS paid_at timestamp(0) without time zone;
ALTER TABLE purchase_order_payments ADD COLUMN IF NOT EXISTS reference_number varchar(255);
ALTER TABLE purchase_order_payments ADD COLUMN IF NOT EXISTS proof_image text;
ALTER TABLE purchase_order_payments ADD COLUMN IF NOT EXISTS recorded_by bigint REFERENCES users (id) ON DELETE SET NULL;
ALTER TABLE purchase_order_payments ADD COLUMN IF NOT EXISTS notes text;

CREATE TABLE IF NOT EXISTS purchase_order_receipts (
    id                  bigserial PRIMARY KEY,
    purchase_order_id   bigint NOT NULL REFERENCES purchase_orders (id) ON DELETE CASCADE,
    delivery_receipt_no varchar(255) NOT NULL,
    received_at         timestamp(0) without time zone NOT NULL,
    received_by         bigint REFERENCES users (id) ON DELETE SET NULL,
    notes               text,
    created_at          timestamp(0) without time zone,
    updated_at          timestamp(0) without time zone
);

CREATE TABLE IF NOT EXISTS purchase_order_receipt_lines (
    id                        bigserial PRIMARY KEY,
    purchase_order_receipt_id bigint NOT NULL REFERENCES purchase_order_receipts (id) ON DELETE CASCADE,
    purchase_order_item_id    bigint NOT NULL REFERENCES purchase_order_items (id) ON DELETE CASCADE,
    quantity                  integer NOT NULL,
    tank_ids                  json,
    created_at                timestamp(0) without time zone,
    updated_at                timestamp(0) without time zone
);

CREATE TABLE IF NOT EXISTS purchase_order_logs (
    id                bigserial PRIMARY KEY,
    purchase_order_id bigint NOT NULL REFERENCES purchase_orders (id) ON DELETE CASCADE,
    user_id           bigint REFERENCES users (id) ON DELETE SET NULL,
    action            varchar(40) NOT NULL,
    old_value         text,
    new_value         text,
    reason            text,
    created_at        timestamp(0) without time zone,
    updated_at        timestamp(0) without time zone
);
CREATE INDEX IF NOT EXISTS purchase_order_logs_purchase_order_id_created_at_index ON purchase_order_logs (purchase_order_id, created_at);

-- Old statuses → fulfillment statuses.
UPDATE purchase_orders SET status = 'awaiting_delivery' WHERE status IN ('pending', 'order_placed', 'shipped');
UPDATE purchase_orders SET status = 'partially_received' WHERE status = 'partial_received';
UPDATE purchase_orders SET status = 'fully_received' WHERE status = 'received';

UPDATE purchase_orders SET subtotal = total_amount WHERE subtotal = 0;
UPDATE purchase_orders SET issued_at = created_at WHERE status <> 'draft' AND issued_at IS NULL;
UPDATE purchase_order_payments SET paid_at = created_at WHERE paid_at IS NULL;
UPDATE purchase_order_payments SET reference_number = gcash_reference WHERE reference_number IS NULL AND gcash_reference IS NOT NULL;

-- One receipt for what was received before receipts existed.
INSERT INTO purchase_order_receipts (purchase_order_id, delivery_receipt_no, received_at, notes, created_at, updated_at)
SELECT po.id, 'Recorded before receipts', po.updated_at,
       'Quantities received before receiving was recorded per delivery.', NOW(), NOW()
  FROM purchase_orders po
 WHERE EXISTS (SELECT 1 FROM purchase_order_items i WHERE i.purchase_order_id = po.id AND i.received_quantity > 0)
   AND NOT EXISTS (SELECT 1 FROM purchase_order_receipts r WHERE r.purchase_order_id = po.id);

-- Capped at what was ordered (repairs 18/6).
UPDATE purchase_order_items SET received_quantity = quantity WHERE received_quantity > quantity;

INSERT INTO purchase_order_receipt_lines (purchase_order_receipt_id, purchase_order_item_id, quantity, created_at, updated_at)
SELECT r.id, i.id, i.received_quantity, NOW(), NOW()
  FROM purchase_order_items i
  JOIN purchase_order_receipts r ON r.purchase_order_id = i.purchase_order_id AND r.delivery_receipt_no = 'Recorded before receipts'
 WHERE i.received_quantity > 0
   AND NOT EXISTS (SELECT 1 FROM purchase_order_receipt_lines l WHERE l.purchase_order_item_id = i.id);

-- Status from the (capped) quantities, then closed when also paid.
UPDATE purchase_orders po
   SET status = CASE WHEN t.received >= t.ordered THEN 'fully_received' ELSE 'partially_received' END
  FROM (SELECT purchase_order_id, SUM(quantity) AS ordered, SUM(received_quantity) AS received
          FROM purchase_order_items GROUP BY purchase_order_id) t
 WHERE t.purchase_order_id = po.id AND t.received > 0 AND po.status NOT IN ('cancelled', 'closed');

UPDATE purchase_orders SET status = 'closed', closed_at = updated_at WHERE status = 'fully_received' AND payment_status = 'paid';

INSERT INTO migrations (migration, batch)
SELECT '2026_10_02_000001_purchase_orders_rework',
       (SELECT COALESCE(MAX(batch), 0) + 1 FROM migrations)
 WHERE NOT EXISTS (
    SELECT 1 FROM migrations WHERE migration = '2026_10_02_000001_purchase_orders_rework'
 );

COMMIT;

-- Check it landed (expect 3 new tables and PO-001 as closed with one receipt):
-- SELECT table_name FROM information_schema.tables WHERE table_name LIKE 'purchase_order_%' ORDER BY 1;
-- SELECT po_number, status, payment_status FROM purchase_orders;
-- SELECT COUNT(*) FROM purchase_order_receipts;
