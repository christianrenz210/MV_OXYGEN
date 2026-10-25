<?php

namespace App\Http\Controllers;

use App\Models\PurchaseOrder;
use App\Models\PurchaseOrderItem;
use App\Models\PurchaseOrderLog;
use App\Models\PurchaseOrderPayment;
use App\Models\PurchaseRequest;
use App\Models\Supplier;
use App\Models\Tank;
use App\Rules\UnusedGcashReference;
use App\Services\PurchaseOrderRefused;
use App\Services\PurchaseOrders;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Section H — Purchase Orders (panel items 1–85). Every step goes through
 * App\Services\PurchaseOrders; this controller validates and presents.
 */
class PurchaseOrderController extends Controller
{
    public function __construct(private PurchaseOrders $orders)
    {
    }

    public function index(): Response
    {
        $today = CarbonImmutable::now('Asia/Manila')->startOfDay();
        $pos = PurchaseOrder::with(['supplier', 'items', 'payments'])->orderByDesc('created_at')->orderByDesc('id')->get();

        $open = $pos->whereNotIn('status', [PurchaseOrder::DRAFT, PurchaseOrder::CANCELLED]);

        return Inertia::render('purchase-order/index', [
            'purchaseOrders' => $pos->map(fn (PurchaseOrder $po) => $this->row($po, $today))->values(),
            'kpis' => [
                'total' => $pos->count(),
                'awaiting' => $pos->where('status', PurchaseOrder::AWAITING)->count(),
                'partial' => $pos->where('status', PurchaseOrder::PARTIAL)->count(),
                'received' => $pos->whereIn('status', [PurchaseOrder::RECEIVED, PurchaseOrder::CLOSED])->count(),
                'payables' => round($open->sum(fn (PurchaseOrder $po) => $po->outstanding_balance), 2),
            ],
            'suppliers' => $this->suppliers(),
            'nextPoNumber' => $this->orders->nextNumber(),
            'today' => $today->toDateString(),
            'purchaseRequests' => PurchaseRequest::with('requestedBy:id,name')->where('status', 'pending')->latest()->get()
                ->map(fn ($pr) => [
                    'id' => $pr->id,
                    'tank_type' => $pr->tank_type,
                    'quantity_requested' => $pr->quantity_requested,
                    'requested_by' => $pr->requestedBy?->name,
                    'notes' => $pr->notes,
                    'created_at' => $pr->created_at->format('M j, Y'),
                ]),
        ]);
    }

    /** PO Details: info, items, receiving, financials, payments and activity. */
    public function show(PurchaseOrder $order): Response
    {
        return Inertia::render('purchase-order/show', $this->details($order) + [
            'suppliers' => $this->suppliers(),
            'today' => CarbonImmutable::now('Asia/Manila')->toDateString(),
        ]);
    }

    /** Printable PO: print it, or save it as PDF from the print window. */
    public function print(PurchaseOrder $order): Response
    {
        return Inertia::render('purchase-order/print', $this->details($order) + [
            'business' => ['name' => 'MV Oxygen Trading', 'address' => 'General Tinio, Nueva Ecija'],
        ]);
    }

    /** The data the Receive Items dialog needs: what is still owed, and tanks for refill lines. */
    public function receiveOptions(PurchaseOrder $order)
    {
        return response()->json(['items' => $this->itemRows($order->load('items.supplierProduct'), true)]);
    }

    public function store(Request $request)
    {
        $data = $this->validatePo($request);
        $issue = $request->boolean('issue');

        try {
            $po = $this->orders->create($data, $request->user());
        } catch (PurchaseOrderRefused $e) {
            return back()->with('error', $e->getMessage());
        }

        if (! $issue) {
            return back()->with('success', "{$po->po_number} saved as a draft.");
        }

        try {
            $this->orders->issue($po, $request->user());
        } catch (PurchaseOrderRefused $e) {
            return back()->with('error', "{$po->po_number} was saved as a draft but could not be issued: {$e->getMessage()}");
        }

        return back()->with('success', "{$po->po_number} issued to {$po->supplier_name}.");
    }

    public function update(Request $request, PurchaseOrder $order)
    {
        $data = $this->validatePo($request);

        try {
            $this->orders->update($order, $data, $request->user());
            if ($request->boolean('issue')) {
                $this->orders->issue($order->refresh(), $request->user());

                return back()->with('success', "{$order->po_number} issued to {$order->supplier_name}.");
            }
        } catch (PurchaseOrderRefused $e) {
            return back()->with('error', $e->getMessage());
        }

        return back()->with('success', "{$order->po_number} draft updated.");
    }

    public function issue(Request $request, PurchaseOrder $order)
    {
        return $this->attempt(fn () => $this->orders->issue($order, $request->user()), "{$order->po_number} issued to {$order->supplier_name}.");
    }

    public function receive(Request $request, PurchaseOrder $order)
    {
        $data = $request->validate([
            'delivery_receipt_no' => 'required|string|max:100',
            'received_at' => 'nullable|date',
            'notes' => 'nullable|string|max:1000',
            'lines' => 'required|array|min:1',
            'lines.*.item_id' => 'required|integer',
            'lines.*.quantity' => 'required|integer|min:0',
            'lines.*.tank_ids' => 'nullable|array',
            'lines.*.tank_ids.*' => 'integer',
        ]);

        // The form sends Manila time; the app stores UTC.
        $data['received_at'] = ! empty($data['received_at']) ? CarbonImmutable::parse($data['received_at'], 'Asia/Manila')->utc() : now();
        if ($data['received_at']->gt(now()->addMinutes(5))) {
            return back()->withErrors(['received_at' => 'The date received cannot be in the future.']);
        }

        return $this->attempt(function () use ($order, $data, $request) {
            $this->orders->receive($order, $data, $request->user());
            $order->refresh();
        }, fn () => "Items received on {$order->po_number}. Status: {$order->status_label}.");
    }

    public function recordPayment(Request $request, PurchaseOrder $order)
    {
        $data = $request->validate([
            'amount' => 'required|numeric|min:0.01',
            'payment_method' => ['required', Rule::in(['cash', 'gcash'])],
            'reference_number' => ['nullable', 'required_if:payment_method,gcash', 'string', 'max:100',
                ...($request->input('payment_method') === 'gcash' ? [new UnusedGcashReference()] : [])],
            'paid_at' => 'required|date|before_or_equal:' . CarbonImmutable::now('Asia/Manila')->toDateString(),
            'proof' => 'nullable|image|max:2048',
            'notes' => 'nullable|string|max:1000',
        ]);

        // Kept in the database as a data URL: Vercel does not keep uploaded files.
        if ($request->hasFile('proof')) {
            $file = $request->file('proof');
            $data['proof_image'] = 'data:' . $file->getMimeType() . ';base64,' . base64_encode((string) file_get_contents($file->getRealPath()));
        }
        unset($data['proof']);
        // A payment date in Manila, kept as that day's start in UTC.
        $data['paid_at'] = CarbonImmutable::parse($data['paid_at'], 'Asia/Manila')->startOfDay()->utc();

        return $this->attempt(function () use ($order, $data, $request) {
            $this->orders->recordPayment($order, $data, $request->user());
            $order->refresh();
        }, fn () => "Payment recorded on {$order->po_number}. Payment status: {$order->payment_label}" .
            ($order->status === PurchaseOrder::CLOSED ? '. The purchase order is now closed.' : '.'));
    }

    /** Close Short: the rest of the order will not come. */
    public function closeShort(Request $request, PurchaseOrder $order)
    {
        $data = $request->validate(['reason' => 'required|string|min:5|max:1000']);

        return $this->attempt(fn () => $this->orders->closeShort($order, $data['reason'], $request->user()),
            fn () => "{$order->po_number} closed short. It now totals ₱" . number_format((float) $order->fresh()->total_amount, 2) . '.');
    }

    public function cancel(Request $request, PurchaseOrder $order)
    {
        $data = $request->validate(['reason' => 'required|string|min:5|max:1000']);

        return $this->attempt(fn () => $this->orders->cancel($order, $data['reason'], $request->user()), "{$order->po_number} cancelled.");
    }

    /** Supplier: their PO is on its way. Staff may record it too. */
    public function ship(Request $request, PurchaseOrder $order)
    {
        $user = $request->user();
        abort_unless($user->isStaff() || ($order->supplier && (int) $order->supplier->user_id === (int) $user->id), 403);

        return $this->attempt(fn () => $this->orders->markShipped($order, $user), "{$order->po_number} marked as shipped.");
    }

    /** The stored proof of payment, as an image. */
    public function proof(PurchaseOrder $order, PurchaseOrderPayment $payment)
    {
        abort_unless($payment->purchase_order_id === $order->id && $payment->proof_image, 404);
        [$meta, $data] = explode(',', $payment->proof_image, 2);
        $mime = str_replace(['data:', ';base64'], '', $meta);
        abort_unless(str_starts_with($mime, 'image/'), 404);

        return response(base64_decode($data), 200, ['Content-Type' => $mime, 'Cache-Control' => 'private, max-age=3600']);
    }

    private function attempt(callable $action, string|callable $success)
    {
        try {
            $action();
        } catch (PurchaseOrderRefused $e) {
            return back()->with('error', $e->getMessage());
        }

        return back()->with('success', is_callable($success) ? $success() : $success);
    }

    private function validatePo(Request $request): array
    {
        return $request->validate([
            'supplier_id' => 'required|exists:suppliers,id',
            'order_date' => 'required|date',
            'expected_delivery_date' => 'required|date|after_or_equal:order_date',
            'payment_method' => ['required', Rule::in(['cash', 'gcash'])],
            'additional_charges' => 'nullable|numeric|min:0',
            'notes' => 'nullable|string|max:2000',
            'purchase_request_id' => 'nullable|integer|exists:purchase_requests,id',
            'items' => 'required|array|min:1',
            'items.*.product_id' => 'required|exists:supplier_products,id',
            'items.*.line_type' => ['required', Rule::in([PurchaseOrderItem::NEW_CYLINDERS, PurchaseOrderItem::REFILL_SERVICE])],
            'items.*.quantity' => 'required|integer|min:1',
            'items.*.price' => 'required|numeric|min:0',
        ], [
            'items.required' => 'Add at least one item.',
        ]);
    }

    private function suppliers()
    {
        return Supplier::with(['products' => fn ($q) => $q->where('is_active', true)->orderBy('product_name')])
            ->where('is_active', true)->orderBy('name')->get()
            ->map(fn (Supplier $s) => [
                'id' => $s->id,
                'name' => $s->name,
                'code' => $s->supplier_code,
                'products' => $s->products->map(fn ($p) => [
                    'id' => $p->id,
                    'product_name' => $p->product_name,
                    'price' => (float) $p->price,
                    'stock_quantity' => (int) $p->stock_quantity,
                    'unit' => $p->unit,
                ])->values(),
            ])->values();
    }

    private function row(PurchaseOrder $po, CarbonImmutable $today): array
    {
        return [
            'id' => $po->id,
            'po_number' => $po->po_number,
            'supplier_id' => $po->supplier_id,
            'supplier_name' => $po->supplier_name,
            'order_date' => $po->order_date->toDateString(),
            'expected_delivery_date' => $po->expected_delivery_date->toDateString(),
            'expected_label' => $po->expected_delivery_date->format('M j, Y'),
            'overdue_days' => $po->overdueDays($today),
            'payment_method' => $po->payment_method,
            'subtotal' => (float) $po->subtotal,
            'additional_charges' => (float) $po->additional_charges,
            'total_amount' => (float) $po->total_amount,
            'amount_paid' => $po->amount_paid,
            // Owed so far: what has arrived (plus charges), not the whole order.
            'amount_due' => $po->amount_due,
            'outstanding_balance' => $po->outstanding_balance,
            // The methods this supplier accepts; payments are limited to them.
            'supplier_payment_methods' => array_values((array) ($po->supplier?->payment_methods ?: ['cash', 'gcash'])),
            'status' => $po->status,
            'status_label' => $po->status_label,
            'payment_status' => $po->payment_status,
            'payment_label' => $po->payment_label,
            'items_count' => $po->items_count,
            'received_count' => $po->received_count,
            'shipped' => (bool) $po->shipped_at,
            'notes' => $po->notes,
            'can_receive' => $po->canReceive(),
            'can_pay' => $po->canPay(),
            'can_cancel' => $po->canCancel(),
            'can_close_short' => $po->canCloseShort(),
            'created_at' => $po->created_at->toDateTimeString(),
            // For editing a draft.
            'lines' => $po->items->map(fn ($i) => [
                'product_id' => $i->supplier_product_id,
                'line_type' => $i->line_type,
                'quantity' => (int) $i->quantity,
                'price' => (float) $i->price,
            ])->values(),
        ];
    }

    private function itemRows(PurchaseOrder $po, bool $withTanks = false): array
    {
        return $po->items->map(function (PurchaseOrderItem $i) use ($withTanks) {
            $row = [
                'id' => $i->id,
                'product_name' => $i->product_name,
                'line_type' => $i->line_type,
                'quantity' => (int) $i->quantity,
                'received' => min((int) $i->received_quantity, (int) $i->quantity),
                'remaining' => $i->remaining,
                'price' => (float) $i->price,
                'total' => (float) $i->total,
                'tank_type' => $i->tankTypeName(),
            ];
            if ($withTanks && $i->isRefill()) {
                // Our own cylinders of this type that can come back refilled.
                $row['tanks'] = Tank::where('status', '!=', Tank::STATUS_RETIRED)
                    ->where(fn ($q) => $q->where('tank_type', $i->tankTypeName()))
                    ->orderBy('tank_id')->get(['id', 'tank_id', 'status'])
                    ->map(fn ($t) => ['id' => $t->id, 'tank_id' => $t->tank_id, 'status' => $t->status])->values();
            }

            return $row;
        })->values()->all();
    }

    private function details(PurchaseOrder $po): array
    {
        $po->load(['supplier', 'items.supplierProduct', 'payments.recordedBy:id,name', 'receipts.lines.item', 'receipts.receivedBy:id,name', 'logs.user:id,name', 'createdBy:id,name']);
        $today = CarbonImmutable::now('Asia/Manila')->startOfDay();
        $manila = fn ($t) => $t ? CarbonImmutable::parse($t)->setTimezone('Asia/Manila')->format('M j, Y g:i A') : null;

        return [
            'po' => $this->row($po, $today) + [
                'issued_at' => $manila($po->issued_at),
                'shipped_at' => $manila($po->shipped_at),
                'closed_at' => $manila($po->closed_at),
                'cancelled_at' => $manila($po->cancelled_at),
                'cancel_reason' => $po->cancel_reason,
                'order_label' => $po->order_date->format('M j, Y'),
                'created_by' => $po->createdBy?->name,
                'is_draft' => $po->isDraft(),
                'supplier' => [
                    'name' => $po->supplier?->name,
                    'code' => $po->supplier?->supplier_code,
                    'plant' => $po->supplier?->plant_name,
                    'address' => $po->supplier?->address,
                    'contact_person' => $po->supplier?->contact_person,
                    'contact_number' => $po->supplier?->contact_number,
                    'email' => $po->supplier?->email,
                ],
            ],
            'items' => $this->itemRows($po, true),
            'receipts' => $po->receipts->sortByDesc('received_at')->values()->map(fn ($r) => [
                'id' => $r->id,
                'delivery_receipt_no' => $r->delivery_receipt_no,
                'received_at' => $manila($r->received_at),
                'received_by' => $r->receivedBy?->name ?? '—',
                'notes' => $r->notes,
                'lines' => $r->lines->map(fn ($l) => [
                    'product_name' => $l->item?->product_name,
                    'line_type' => $l->item?->line_type,
                    'quantity' => (int) $l->quantity,
                    'tank_ids' => $l->tank_ids ?? [],
                ])->values(),
            ]),
            'payments' => $po->payments->sortByDesc('paid_at')->values()->map(fn ($p) => [
                'id' => $p->id,
                'amount' => (float) $p->amount,
                'payment_method' => $p->payment_method,
                'reference_number' => $p->reference_number ?? $p->gcash_reference,
                'paid_at' => CarbonImmutable::parse($p->paid_at ?? $p->created_at)->setTimezone('Asia/Manila')->format('M j, Y'),
                'recorded_by' => $p->recordedBy?->name ?? '—',
                'notes' => $p->notes,
                'proof_url' => $p->proof_image ? "/purchase-order/{$po->id}/payments/{$p->id}/proof" : null,
            ]),
            'activity' => $po->logs->sortByDesc('id')->values()->map(fn ($l) => [
                'id' => $l->id,
                'action' => PurchaseOrderLog::ACTIONS[$l->action] ?? ucfirst($l->action),
                'user' => $l->user?->name ?? 'System',
                'at' => $manila($l->created_at),
                'old_value' => $l->old_value,
                'new_value' => $l->new_value,
                'reason' => $l->reason,
            ]),
        ];
    }
}
