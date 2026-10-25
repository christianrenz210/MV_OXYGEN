<?php

namespace App\Services;

use App\Models\Notification;
use App\Models\PurchaseOrder;
use App\Models\PurchaseOrderItem;
use App\Models\PurchaseOrderLog;
use App\Models\PurchaseOrderPayment;
use App\Models\PurchaseRequest;
use App\Models\SupplierProduct;
use App\Models\Tank;
use App\Models\User;
use Illuminate\Support\Facades\DB;

/**
 * Section H — every step of a purchase order, each in one transaction and each
 * written to the PO's activity log.
 *
 *   draft ─ issue ─▶ awaiting delivery ─ receive ─▶ partially / fully received
 *   payments at any time after issue; fully received + paid ─▶ closed
 *   cancel (with a reason) only before anything has arrived; never deleted
 */
class PurchaseOrders
{
    public function __construct(private TankInventory $inventory)
    {
    }

    /**
     * New PO as a draft, issued straight away when `$issue` is true.
     *
     * @param  array{supplier_id:int, order_date:string, expected_delivery_date:string, payment_method:string,
     *               additional_charges?:float|null, notes?:?string, purchase_request_id?:?int,
     *               items: array<int, array{product_id:int, line_type:string, quantity:int, price:float}>}  $data
     *
     * @throws PurchaseOrderRefused
     */
    public function create(array $data, User $by, bool $issue = false): PurchaseOrder
    {
        $po = DB::transaction(function () use ($data, $by) {
            $po = PurchaseOrder::create([
                'supplier_id' => $data['supplier_id'],
                'po_number' => $this->nextNumber(),
                'order_date' => $data['order_date'],
                'expected_delivery_date' => $data['expected_delivery_date'],
                'payment_method' => $data['payment_method'],
                'notes' => $data['notes'] ?? null,
                'status' => PurchaseOrder::DRAFT,
                'payment_status' => 'unpaid',
                'created_by' => $by->id,
            ]);
            $this->writeLines($po, $data);
            $this->log($po, $by, 'created', null, $this->summary($po));

            if (! empty($data['purchase_request_id'])) {
                PurchaseRequest::whereKey($data['purchase_request_id'])->where('status', 'pending')
                    ->update(['status' => 'converted', 'purchase_order_id' => $po->id]);
            }

            return $po;
        });

        return $issue ? $this->issue($po, $by) : $po;
    }

    /** A draft can still change anything: supplier, dates, lines, charges. */
    public function update(PurchaseOrder $po, array $data, User $by): PurchaseOrder
    {
        if (! $po->isDraft()) {
            throw new PurchaseOrderRefused('Only a draft can be edited. Once issued, the supplier, quantities and costs are locked.');
        }

        return DB::transaction(function () use ($po, $data, $by) {
            $before = $this->summary($po);
            $po->update([
                'supplier_id' => $data['supplier_id'],
                'order_date' => $data['order_date'],
                'expected_delivery_date' => $data['expected_delivery_date'],
                'payment_method' => $data['payment_method'],
                'notes' => $data['notes'] ?? null,
            ]);
            $po->items()->delete();
            $this->writeLines($po, $data);
            $this->log($po, $by, 'updated', $before, $this->summary($po));

            return $po;
        });
    }

    /** Send it to the supplier: their stock is reserved and the lines lock. */
    public function issue(PurchaseOrder $po, User $by): PurchaseOrder
    {
        if (! $po->isDraft()) {
            throw new PurchaseOrderRefused('This purchase order has already been issued.');
        }

        DB::transaction(function () use ($po, $by) {
            foreach ($po->items()->with('supplierProduct')->get() as $item) {
                $product = $item->supplierProduct;
                if ($product && $product->stock_quantity < $item->quantity) {
                    throw new PurchaseOrderRefused("Not enough stock at the supplier for {$item->product_name}: {$product->stock_quantity} available, {$item->quantity} ordered.");
                }
                $product?->decrement('stock_quantity', $item->quantity);
            }

            $po->update(['status' => PurchaseOrder::AWAITING, 'issued_at' => now()]);
            $this->log($po, $by, 'issued', 'Draft', 'Awaiting Delivery');

            if ($po->supplier?->user_id) {
                $this->notify($po->supplier->user_id, 'New Purchase Order',
                    "{$po->po_number} for ₱" . number_format((float) $po->total_amount, 2) . ' has been issued to you.', '/supplier/orders');
            }
        });

        return $po->refresh();
    }

    /** The supplier's own step; the PO stays Awaiting Delivery. */
    public function markShipped(PurchaseOrder $po, User $by): void
    {
        if ($po->status !== PurchaseOrder::AWAITING || $po->shipped_at) {
            throw new PurchaseOrderRefused('Only an issued purchase order that has not shipped yet can be marked as shipped.');
        }

        $po->update(['shipped_at' => now()]);
        $this->log($po, $by, 'shipped', null, 'Shipped by supplier');
        User::where('role', 'admin')->pluck('id')->each(fn ($id) => $this->notify($id, 'Purchase Order Shipped',
            "{$po->po_number} has been shipped by {$po->supplier_name}.", "/purchase-order/{$po->id}"));
    }

    /**
     * One delivery. Each line takes at most what is still owed. New cylinders
     * become Tank IDs; a refill service records a refill on the tanks chosen.
     *
     * @param  array{delivery_receipt_no:string, received_at?:?string, notes?:?string,
     *               lines: array<int, array{item_id:int, quantity:int, tank_ids?:array<int,int>}>}  $data
     */
    public function receive(PurchaseOrder $po, array $data, User $by): void
    {
        if (! $po->canReceive()) {
            throw new PurchaseOrderRefused('Items can only be received on an issued purchase order that is not fully received.');
        }

        $items = $po->items()->with('supplierProduct')->get()->keyBy('id');
        $lines = collect($data['lines'])->filter(fn ($l) => (int) ($l['quantity'] ?? 0) > 0)->values();
        if ($lines->isEmpty()) {
            throw new PurchaseOrderRefused('Enter how many arrived for at least one item.');
        }

        foreach ($lines as $line) {
            $item = $items->get($line['item_id']);
            if (! $item) {
                throw new PurchaseOrderRefused('That item is not on this purchase order.');
            }
            if ((int) $line['quantity'] > $item->remaining) {
                throw new PurchaseOrderRefused("Only {$item->remaining} left to receive for {$item->product_name}.");
            }
            if ($item->isRefill()) {
                $ids = collect($line['tank_ids'] ?? [])->map(fn ($v) => (int) $v)->unique();
                if ($ids->count() !== (int) $line['quantity']) {
                    throw new PurchaseOrderRefused("Choose {$line['quantity']} different tanks that came back refilled for {$item->product_name}.");
                }
                if (Tank::whereIn('id', $ids)->where('status', '!=', Tank::STATUS_RETIRED)->count() !== $ids->count()) {
                    throw new PurchaseOrderRefused('One of the chosen tanks does not exist or has been retired.');
                }
            }
        }

        DB::transaction(function () use ($po, $data, $by, $items, $lines) {
            $receipt = $po->receipts()->create([
                'delivery_receipt_no' => $data['delivery_receipt_no'],
                'received_at' => $data['received_at'] ?? now(),
                'received_by' => $by->id,
                'notes' => $data['notes'] ?? null,
            ]);

            $parts = [];
            foreach ($lines as $line) {
                $item = $items->get($line['item_id']);
                $qty = (int) $line['quantity'];

                if ($item->isRefill()) {
                    $tanks = Tank::whereIn('id', $line['tank_ids'])->get();
                    $tanks->each(fn (Tank $t) => $this->inventory->recordRefill($t, "Refilled on {$po->po_number}", $by->id));
                    $codes = $tanks->pluck('tank_id')->all();
                } else {
                    // Inventory changes only now, on a confirmed receipt.
                    $codes = $this->inventory->receive($item->tankTypeName(), $qty, "Received on {$po->po_number}")->pluck('tank_id')->all();
                }

                $receipt->lines()->create(['purchase_order_item_id' => $item->id, 'quantity' => $qty, 'tank_ids' => $codes]);
                $item->increment('received_quantity', $qty);
                $parts[] = "{$qty} × {$item->product_name}" . ($codes ? ' (' . implode(', ', $codes) . ')' : '');
            }

            $before = $po->status_label;
            $this->refreshStatus($po->refresh(), $by);
            $this->log($po, $by, 'received', $before, "DR {$data['delivery_receipt_no']}: " . implode('; ', $parts) . " → {$po->status_label}");
        });
    }

    /**
     * A payment to the supplier for what has arrived (PurchaseOrder::amount_due):
     * never for units only ordered, never more than is owed, and only by a
     * method the supplier accepts. Also after the PO is fully received, which
     * the old receive dialogs never allowed.
     *
     * @param  array{amount:float, payment_method:string, reference_number?:?string, paid_at:string, proof_image?:?string, notes?:?string}  $data
     */
    public function recordPayment(PurchaseOrder $po, array $data, User $by): PurchaseOrderPayment
    {
        if (in_array($po->status, [PurchaseOrder::DRAFT, PurchaseOrder::CANCELLED], true)) {
            throw new PurchaseOrderRefused('Payments are recorded on an issued purchase order.');
        }
        $po->loadMissing(['items', 'payments', 'supplier']);
        if ($po->items->isNotEmpty() && $po->received_count === 0) {
            throw new PurchaseOrderRefused('Nothing has been received on this purchase order yet. The supplier is paid for what arrives: receive the items first.');
        }
        $accepted = (array) ($po->supplier?->payment_methods ?? []);
        if ($accepted && ! in_array($data['payment_method'], $accepted, true)) {
            $names = implode(' or ', array_map(fn ($m) => \App\Models\Supplier::PAYMENT_METHODS[$m] ?? $m, $accepted));
            throw new PurchaseOrderRefused("{$po->supplier->name} accepts {$names} only.");
        }
        $balance = $po->outstanding_balance;
        if ((float) $data['amount'] > $balance + 0.001) {
            throw new PurchaseOrderRefused($balance > 0
                ? 'The amount is more than what is owed for the items received: ₱' . number_format($balance, 2) . '.'
                : 'Everything received so far is already paid. Pay the rest when the remaining items arrive.');
        }

        return DB::transaction(function () use ($po, $data, $by, $balance) {
            $payment = $po->payments()->create([
                'amount' => $data['amount'],
                'payment_method' => $data['payment_method'],
                'reference_number' => $data['reference_number'] ?? null,
                'gcash_reference' => $data['payment_method'] === 'gcash' ? ($data['reference_number'] ?? null) : null,
                'paid_at' => $data['paid_at'],
                'proof_image' => $data['proof_image'] ?? null,
                'recorded_by' => $by->id,
                'notes' => $data['notes'] ?? null,
            ]);

            $po->load('payments');
            $po->update(['payment_status' => $po->derivePaymentStatus()]);
            $this->log($po, $by, 'payment_recorded', 'Balance ₱' . number_format($balance, 2),
                '₱' . number_format((float) $data['amount'], 2) . ' ' . strtoupper($data['payment_method']) .
                (! empty($data['reference_number']) ? " ref {$data['reference_number']}" : '') .
                ' → balance ₱' . number_format($po->outstanding_balance, 2));
            $this->refreshStatus($po, $by);

            return $payment;
        });
    }

    /** Only before anything has arrived. The PO stays, marked Cancelled with its reason. */
    public function cancel(PurchaseOrder $po, string $reason, User $by): void
    {
        $po->loadMissing('items');
        $po->loadMissing('payments');
        if (! $po->canCancel()) {
            throw new PurchaseOrderRefused(match (true) {
                in_array($po->status, [PurchaseOrder::PARTIAL, PurchaseOrder::RECEIVED, PurchaseOrder::CLOSED], true)
                    => 'Items have already been received on this purchase order. Use Close Short if the rest will not come; it cannot be cancelled.',
                $po->amount_paid > 0
                    => '₱' . number_format($po->amount_paid, 2) . ' has been paid on this purchase order, so it cannot be cancelled.',
                default => 'This purchase order can no longer be cancelled.',
            });
        }

        DB::transaction(function () use ($po, $reason, $by) {
            $wasIssued = $po->status === PurchaseOrder::AWAITING;
            if ($wasIssued) {
                foreach ($po->items as $item) {
                    SupplierProduct::whereKey($item->supplier_product_id)->increment('stock_quantity', $item->quantity);
                }
            }

            $before = $po->status_label;
            $po->update(['status' => PurchaseOrder::CANCELLED, 'cancelled_at' => now(), 'cancel_reason' => $reason]);
            $this->log($po, $by, 'cancelled', $before, 'Cancelled', $reason);

            if ($wasIssued && $po->supplier?->user_id) {
                $this->notify($po->supplier->user_id, 'Purchase Order Cancelled', "{$po->po_number} has been cancelled: {$reason}", '/supplier/orders');
            }
        });
    }

    /**
     * Close Short: part of the order arrived and the rest will not. Each line
     * becomes what was received (the ordered amount stays in the log), the
     * units that never came go back to the supplier's stock, and the total —
     * and so what is owed — is what was delivered. Paid in full, it closes.
     */
    public function closeShort(PurchaseOrder $po, string $reason, User $by): void
    {
        $po->load(['items', 'payments']);
        if (! $po->canCloseShort()) {
            throw new PurchaseOrderRefused('Only a partially received purchase order can be closed short.');
        }

        DB::transaction(function () use ($po, $reason, $by) {
            $parts = [];
            foreach ($po->items as $item) {
                $received = min((int) $item->received_quantity, (int) $item->quantity);
                $short = (int) $item->quantity - $received;
                if ($short <= 0) {
                    continue;
                }
                SupplierProduct::whereKey($item->supplier_product_id)->increment('stock_quantity', $short);
                $parts[] = "{$item->product_name}: {$received} of {$item->quantity} received, {$short} not delivered";
                $item->update(['quantity' => $received, 'total' => round($received * (float) $item->price, 2)]);
            }

            $subtotal = round((float) $po->items()->sum('total'), 2);
            $po->update(['subtotal' => $subtotal, 'total_amount' => $subtotal + (float) $po->additional_charges]);
            $this->log($po, $by, 'closed_short', 'Partially Received', implode('; ', $parts) . ' → total ₱' . number_format((float) $po->total_amount, 2), $reason);

            $po->update(['status' => PurchaseOrder::RECEIVED]);
            $this->refreshStatus($po, $by);
        });
    }

    /** Fulfillment from what was received; Fully Received and Paid closes it. */
    public function refreshStatus(PurchaseOrder $po, User $by): void
    {
        if (! in_array($po->status, [PurchaseOrder::AWAITING, PurchaseOrder::PARTIAL, PurchaseOrder::RECEIVED], true)) {
            return;
        }
        $po->load(['items', 'payments']);

        $received = $po->received_count;
        $status = $received === 0 ? PurchaseOrder::AWAITING : ($received < $po->items_count ? PurchaseOrder::PARTIAL : PurchaseOrder::RECEIVED);
        $payment = $po->derivePaymentStatus();

        if ($status === PurchaseOrder::RECEIVED && $payment === 'paid') {
            $po->update(['status' => PurchaseOrder::CLOSED, 'payment_status' => $payment, 'closed_at' => now()]);
            $this->log($po, $by, 'closed', 'Fully Received · Paid', 'Closed');

            return;
        }

        $po->update(['status' => $status, 'payment_status' => $payment]);
    }

    /** PO-001, PO-002… one more than the highest number used so far. */
    public function nextNumber(): string
    {
        $max = PurchaseOrder::where('po_number', 'like', 'PO-%')->pluck('po_number')
            ->map(fn ($n) => (int) preg_replace('/\D/', '', $n))->max() ?? 0;

        return 'PO-' . str_pad((string) ($max + 1), 3, '0', STR_PAD_LEFT);
    }

    private function writeLines(PurchaseOrder $po, array $data): void
    {
        $products = SupplierProduct::whereIn('id', collect($data['items'])->pluck('product_id'))->get()->keyBy('id');
        $subtotal = 0;

        foreach ($data['items'] as $line) {
            $product = $products->get($line['product_id']);
            if (! $product || (int) $product->supplier_id !== (int) $data['supplier_id']) {
                throw new PurchaseOrderRefused('Every item must be a product of the chosen supplier.');
            }
            $total = round((int) $line['quantity'] * (float) $line['price'], 2);
            $subtotal += $total;

            $po->items()->create([
                'supplier_product_id' => $product->id,
                'product_name' => $product->product_name,
                'line_type' => $line['line_type'] ?? PurchaseOrderItem::NEW_CYLINDERS,
                'quantity' => (int) $line['quantity'],
                'price' => (float) $line['price'],
                'total' => $total,
            ]);
        }

        $charges = round((float) ($data['additional_charges'] ?? 0), 2);
        $po->update(['subtotal' => $subtotal, 'additional_charges' => $charges, 'total_amount' => $subtotal + $charges]);
    }

    private function summary(PurchaseOrder $po): string
    {
        $po->load('items');

        return "{$po->po_number} · {$po->items->count()} line(s), {$po->items_count} unit(s) · ₱" . number_format((float) $po->total_amount, 2);
    }

    private function log(PurchaseOrder $po, User $by, string $action, ?string $old, ?string $new, ?string $reason = null): void
    {
        PurchaseOrderLog::create([
            'purchase_order_id' => $po->id, 'user_id' => $by->id, 'action' => $action,
            'old_value' => $old, 'new_value' => $new, 'reason' => $reason,
        ]);
    }

    private function notify(int $userId, string $title, string $message, string $link): void
    {
        Notification::create(['user_id' => $userId, 'type' => 'info', 'title' => $title, 'message' => $message, 'link' => $link, 'read' => false]);
    }
}
