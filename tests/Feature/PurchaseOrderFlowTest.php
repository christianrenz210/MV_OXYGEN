<?php

use App\Models\Notification;
use App\Models\PurchaseOrder;
use App\Models\PurchaseOrderLog;
use App\Models\Supplier;
use App\Models\SupplierProduct;
use App\Models\Tank;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Inertia\Testing\AssertableInertia;

/**
 * Section H — Purchase Orders (panel items 1–85): draft, issue, receive, pay,
 * close, cancel, and the two logged bugs (a received PO could never be paid;
 * progress could read 18/6).
 */

beforeEach(function () {
    $this->travelTo(\Carbon\Carbon::parse('2026-10-02 02:00:00', 'UTC')); // 10:00 Manila
    $this->admin = User::factory()->create(['role' => 'admin']);
    $this->supplierUser = User::factory()->create(['role' => 'supplier']);
    $this->supplier = Supplier::create([
        'name' => 'Nueva Gas Corp', 'plant_name' => 'Main Plant', 'address' => 'Cabanatuan City', 'contact_person' => 'Ana', 'contact_number' => '+639171111111',
        'email' => 'gas@example.test', 'is_active' => true, 'user_id' => $this->supplierUser->id,
    ]);
    $this->oxygen = SupplierProduct::create([
        'supplier_id' => $this->supplier->id, 'product_name' => 'Medical Oxygen Big', 'product_type' => 'Medical Oxygen Big',
        'price' => 1500, 'stock_quantity' => 20, 'unit' => 'cylinder', 'is_active' => true,
    ]);
    $this->refill = SupplierProduct::create([
        'supplier_id' => $this->supplier->id, 'product_name' => 'Acetylene', 'product_type' => 'Acetylene',
        'price' => 400, 'stock_quantity' => 50, 'unit' => 'refill', 'is_active' => true,
    ]);
});

function poPayload(array $overrides = []): array
{
    return array_merge([
        'supplier_id' => test()->supplier->id,
        'order_date' => '2026-10-02',
        'expected_delivery_date' => '2026-10-05',
        'payment_method' => 'cash',
        'additional_charges' => 300,
        'items' => [['product_id' => test()->oxygen->id, 'line_type' => 'new_cylinders', 'quantity' => 6, 'price' => 1500]],
    ], $overrides);
}

function makePo(bool $issue = true, array $overrides = []): PurchaseOrder
{
    test()->actingAs(test()->admin)->post('/purchase-order', poPayload($overrides) + ['issue' => $issue])->assertSessionHas('success');

    return PurchaseOrder::latest('id')->first();
}

function receive(PurchaseOrder $po, array $lines, string $dr = 'DR-1001')
{
    return test()->actingAs(test()->admin)->post("/purchase-order/{$po->id}/receive", ['delivery_receipt_no' => $dr, 'lines' => $lines]);
}

function pay(PurchaseOrder $po, float $amount, array $extra = [])
{
    return test()->actingAs(test()->admin)->post("/purchase-order/{$po->id}/payments", array_merge([
        'amount' => $amount, 'payment_method' => 'cash', 'paid_at' => '2026-10-02',
    ], $extra));
}

it('saves a draft without touching the supplier stock, with line totals and a grand total', function () {
    $po = makePo(issue: false);

    expect($po->status)->toBe('draft');
    expect($po->po_number)->toBe('PO-001');
    expect((float) $po->subtotal)->toBe(9000.0);
    expect((float) $po->total_amount)->toBe(9300.0);
    expect((float) $po->items->first()->total)->toBe(9000.0);
    expect($this->oxygen->fresh()->stock_quantity)->toBe(20);
    expect(Notification::where('user_id', $this->supplierUser->id)->count())->toBe(0);
});

it('issues a draft: stock reserved, supplier notified, lines locked', function () {
    $po = makePo(issue: false);

    $this->actingAs($this->admin)->post("/purchase-order/{$po->id}/issue")->assertSessionHas('success');

    $po->refresh();
    expect($po->status)->toBe('awaiting_delivery');
    expect($po->issued_at)->not->toBeNull();
    expect($this->oxygen->fresh()->stock_quantity)->toBe(14);
    expect(Notification::where('user_id', $this->supplierUser->id)->where('title', 'New Purchase Order')->exists())->toBeTrue();

    $this->actingAs($this->admin)->put("/purchase-order/{$po->id}", poPayload(['items' => [['product_id' => $this->oxygen->id, 'line_type' => 'new_cylinders', 'quantity' => 1, 'price' => 1]]]))
        ->assertSessionHas('error');
    expect((int) $po->items()->sum('quantity'))->toBe(6);
});

it('edits a draft freely before it is issued', function () {
    $po = makePo(issue: false);

    $this->actingAs($this->admin)->put("/purchase-order/{$po->id}", poPayload([
        'additional_charges' => 0,
        'items' => [
            ['product_id' => $this->oxygen->id, 'line_type' => 'new_cylinders', 'quantity' => 2, 'price' => 1500],
            ['product_id' => $this->refill->id, 'line_type' => 'refill_service', 'quantity' => 3, 'price' => 400],
        ],
    ]))->assertSessionHas('success');

    $po->refresh();
    expect($po->items)->toHaveCount(2);
    expect((float) $po->total_amount)->toBe(4200.0);
});

it('receives 4 of 6, then the other 2, and refuses anything past the ordered amount (no more 18/6)', function () {
    $po = makePo();
    $item = $po->items->first();

    receive($po, [['item_id' => $item->id, 'quantity' => 4]])->assertSessionHas('success');
    expect($po->fresh()->status)->toBe('partially_received');
    expect(Tank::where('tank_type', 'Medical Oxygen Big')->count())->toBe(4);

    receive($po, [['item_id' => $item->id, 'quantity' => 3]], 'DR-1002')->assertSessionHas('error');
    expect($item->fresh()->received_quantity)->toBe(4);
    expect(Tank::where('tank_type', 'Medical Oxygen Big')->count())->toBe(4);

    receive($po, [['item_id' => $item->id, 'quantity' => 2]], 'DR-1002')->assertSessionHas('success');
    $po->refresh();
    expect($po->status)->toBe('fully_received');
    expect($po->received_count)->toBe(6);
    expect($po->receipts()->count())->toBe(2);
    expect($po->receipts()->first()->received_by)->toBe($this->admin->id);

    receive($po, [['item_id' => $item->id, 'quantity' => 1]], 'DR-1003')->assertSessionHas('error');
});

it('gives new cylinders their own Tank IDs on the receipt', function () {
    $po = makePo();
    receive($po, [['item_id' => $po->items->first()->id, 'quantity' => 2]]);

    $line = $po->receipts()->first()->lines()->first();
    expect($line->tank_ids)->toHaveCount(2);
    expect(Tank::whereIn('tank_id', $line->tank_ids)->pluck('status')->unique()->all())->toBe(['available']);
});

it('records refills on the chosen tanks instead of creating new ones', function () {
    $own = cylinders('Acetylene', 3, 'available', 1100);
    $po = makePo(overrides: ['items' => [['product_id' => $this->refill->id, 'line_type' => 'refill_service', 'quantity' => 2, 'price' => 400]]]);
    $item = $po->items->first();

    receive($po, [['item_id' => $item->id, 'quantity' => 2, 'tank_ids' => [$own[0]->id]]])->assertSessionHas('error');

    receive($po, [['item_id' => $item->id, 'quantity' => 2, 'tank_ids' => [$own[0]->id, $own[1]->id]]])->assertSessionHas('success');
    expect(Tank::where('tank_type', 'Acetylene')->count())->toBe(3);
    expect($own[0]->fresh()->refills()->count())->toBe(1);
    expect($own[2]->fresh()->refills()->count())->toBe(0);
    expect($po->fresh()->status)->toBe('fully_received');
});

it('takes a payment after the PO is fully received, then closes it when paid', function () {
    $po = makePo();
    receive($po, [['item_id' => $po->items->first()->id, 'quantity' => 6]]);
    expect($po->fresh()->status)->toBe('fully_received');

    pay($po, 5000)->assertSessionHas('success');
    $po->refresh();
    expect($po->payment_status)->toBe('partial_paid');
    expect($po->outstanding_balance)->toBe(4300.0);

    pay($po, 9999)->assertSessionHas('error');

    pay($po, 4300, ['payment_method' => 'gcash', 'reference_number' => '1234567890123'])->assertSessionHas('success');
    $po->refresh();
    expect($po->payment_status)->toBe('paid');
    expect($po->status)->toBe('closed');
    expect($po->closed_at)->not->toBeNull();
});

it('needs a GCash reference and keeps an optional proof image in the database', function () {
    $po = makePo();
    receive($po, [['item_id' => $po->items->first()->id, 'quantity' => 6]]);

    pay($po, 100, ['payment_method' => 'gcash'])->assertSessionHasErrors('reference_number');

    pay($po, 100, ['proof' => UploadedFile::fake()->create('proof.png', 50, 'image/png'), 'reference_number' => 'OR-7'])->assertSessionHas('success');
    $payment = $po->payments()->first();
    expect($payment->getAttributes()['proof_image'])->toStartWith('data:image/png;base64,');

    $this->actingAs($this->admin)->get("/purchase-order/{$po->id}/payments/{$payment->id}/proof")->assertOk()->assertHeader('Content-Type', 'image/png');
});

it('refuses payments on a draft and a payment date in the future', function () {
    $draft = makePo(issue: false);
    pay($draft, 100)->assertSessionHas('error');

    $po = makePo();
    pay($po, 100, ['paid_at' => '2026-10-03'])->assertSessionHasErrors('paid_at');
});

it('cancels with a reason before anything arrives, and refuses after', function () {
    $po = makePo();

    $this->actingAs($this->admin)->post("/purchase-order/{$po->id}/cancel", ['reason' => ''])->assertSessionHasErrors('reason');
    $this->actingAs($this->admin)->post("/purchase-order/{$po->id}/cancel", ['reason' => 'Supplier cannot deliver on time'])->assertSessionHas('success');

    $po->refresh();
    expect($po->status)->toBe('cancelled');
    expect($po->cancel_reason)->toBe('Supplier cannot deliver on time');
    expect($this->oxygen->fresh()->stock_quantity)->toBe(20);

    $other = makePo();
    receive($other, [['item_id' => $other->items->first()->id, 'quantity' => 1]]);
    $this->actingAs($this->admin)->post("/purchase-order/{$other->id}/cancel", ['reason' => 'Changed our mind'])->assertSessionHas('error');
    expect($other->fresh()->status)->toBe('partially_received');
    expect(PurchaseOrder::count())->toBe(2);
});

it('logs every step with who, what and why', function () {
    $po = makePo();
    receive($po, [['item_id' => $po->items->first()->id, 'quantity' => 6]]);
    pay($po, 9300);

    expect(PurchaseOrderLog::where('purchase_order_id', $po->id)->orderBy('id')->pluck('action')->all())
        ->toBe(['created', 'issued', 'received', 'payment_recorded', 'closed']);
    expect(PurchaseOrderLog::where('action', 'received')->first()->new_value)->toContain('DR DR-1001');
});

it('lets the supplier mark its own PO as shipped, and nobody else', function () {
    $po = makePo();
    $stranger = User::factory()->create(['role' => 'supplier']);

    $this->actingAs($stranger)->post("/purchase-order/{$po->id}/ship")->assertForbidden();
    $this->actingAs($this->supplierUser)->post("/purchase-order/{$po->id}/ship")->assertSessionHas('success');

    $po->refresh();
    expect($po->shipped_at)->not->toBeNull();
    expect($po->status)->toBe('awaiting_delivery');
});

it('shows KPIs, Outstanding Payables, progress and overdue on the list', function () {
    $late = makePo(overrides: ['order_date' => '2026-09-20', 'expected_delivery_date' => '2026-09-28']);
    receive($late, [['item_id' => $late->items->first()->id, 'quantity' => 4]]);
    makePo(issue: false);

    $this->actingAs($this->admin)->get('/purchase-order')->assertInertia(fn (AssertableInertia $page) => $page
        ->component('purchase-order/index')
        ->where('kpis.total', 2)
        ->where('kpis.partial', 1)
        // Owed for what arrived: 4 × ₱1,500 + ₱300 charges, not the 6 ordered.
        ->where('kpis.payables', 6300)
        ->where('purchaseOrders.1.received_count', 4)
        ->where('purchaseOrders.1.items_count', 6)
        ->where('purchaseOrders.1.overdue_days', 4)
        ->where('purchaseOrders.1.expected_label', 'Sep 28, 2026')
    );
});

it('shows the details and the printable PO', function () {
    $po = makePo();
    receive($po, [['item_id' => $po->items->first()->id, 'quantity' => 2]]);

    $this->actingAs($this->admin)->get("/purchase-order/{$po->id}")->assertInertia(fn (AssertableInertia $page) => $page
        ->component('purchase-order/show')
        ->where('items.0.remaining', 4)
        ->has('receipts', 1)
        ->has('payments', 0)
        ->has('activity', 3)
    );
    $this->actingAs($this->admin)->get("/purchase-order/{$po->id}/print")->assertInertia(fn (AssertableInertia $page) => $page->component('purchase-order/print'));
});

it('links a low-stock purchase request to the PO made from it', function () {
    $request = \App\Models\PurchaseRequest::create(['tank_type' => 'Medical Oxygen Big', 'quantity_requested' => 6, 'requested_by' => $this->admin->id, 'status' => 'pending']);

    $po = makePo(issue: false, overrides: ['purchase_request_id' => $request->id]);

    expect($request->fresh()->status)->toBe('converted');
    expect($request->fresh()->purchase_order_id)->toBe($po->id);
});

it('keeps purchase orders to staff', function () {
    $po = makePo();
    foreach (['user', 'rider', 'supplier'] as $role) {
        $this->actingAs(User::factory()->create(['role' => $role]))->get('/purchase-order')->assertForbidden();
    }
    $this->actingAs(User::factory()->create(['role' => 'user']))->post("/purchase-order/{$po->id}/receive", [])->assertForbidden();
});

it('uses the panelists\' wording', function () {
    $pages = collect(['pages/purchase-order/index.tsx', 'pages/purchase-order/show.tsx', 'components/purchase-orders/shared.tsx', 'components/purchase-orders/po-form-dialog.tsx', 'components/purchase-orders/po-actions.tsx'])
        ->map(fn ($f) => file_get_contents(resource_path("js/{$f}")))->implode("\n");

    foreach ([
        'Purchase Orders', 'Create supplier orders, monitor deliveries, record received items, and track supplier payments.',
        'Total Purchase Orders', 'Awaiting Delivery', 'Partially Received', 'Fully Received', 'Outstanding Payables',
        'Search PO number or supplier...', 'All Suppliers', 'Delivery Soonest', 'Highest Amount',
        'Save Draft', 'Issue Purchase Order', 'Unit Cost', 'Line Total', 'Subtotal', 'Grand Total', 'Add Item',
        'Receive Items', 'Delivery Receipt No.', 'Date Received', 'Received By', 'Record Payment', 'Cancel PO',
        'No supplier payments have been recorded for this purchase order.', 'Print PO / Download PDF', 'Overdue by',
    ] as $text) {
        expect($pages)->toContain($text);
    }
});

it('creates a low-stock purchase request from Inventory, which sends only the tank type', function () {
    cylinders('Medical Oxygen Big', 2);

    $this->actingAs($this->admin)->post('/purchase-requests', ['tank_type' => 'Medical Oxygen Big', 'quantity_requested' => 8])
        ->assertSessionHas('success');

    $request = \App\Models\PurchaseRequest::sole();
    expect($request->quantity_requested)->toBe(8);
    expect($request->status)->toBe('pending');
});

it('pays the supplier for what has arrived, not for what was only ordered', function () {
    $po = makePo(); // 6 × ₱1,500 + ₱300 charges = ₱9,300 ordered

    // Nothing has arrived: nothing is owed yet.
    pay($po, 1000)->assertSessionHas('error');
    expect($po->fresh()->payments()->count())->toBe(0);

    receive($po, [['item_id' => $po->items->first()->id, 'quantity' => 4]]);
    $po->refresh();
    expect($po->amount_due)->toBe(6300.0)          // 4 × ₱1,500 + ₱300
        ->and($po->outstanding_balance)->toBe(6300.0);

    // Not a peso more than what arrived.
    pay($po, 9300)->assertSessionHas('error');
    pay($po, 6300)->assertSessionHas('success');
    $po->refresh();
    expect($po->outstanding_balance)->toBe(0.0)
        ->and($po->payment_status)->toBe('partial_paid')   // the whole PO is not paid
        ->and($po->status)->toBe('partially_received');

    // The last 2 arrive: those are owed now, then it closes.
    receive($po, [['item_id' => $po->items->first()->id, 'quantity' => 2]], 'DR-1002');
    expect($po->fresh()->outstanding_balance)->toBe(3000.0);
    pay($po, 3000)->assertSessionHas('success');
    expect($po->fresh()->status)->toBe('closed');
});

it('closes a short delivery: the total becomes what arrived and the rest goes back to the supplier', function () {
    $po = makePo(); // reserves 6 of the supplier's 20
    expect($this->oxygen->fresh()->stock_quantity)->toBe(14);
    receive($po, [['item_id' => $po->items->first()->id, 'quantity' => 4]]);
    pay($po, 6300)->assertSessionHas('success');

    $this->actingAs($this->admin)->post("/purchase-order/{$po->id}/close-short", ['reason' => ''])->assertSessionHasErrors('reason');
    $this->actingAs($this->admin)->post("/purchase-order/{$po->id}/close-short", ['reason' => 'Supplier ran out of cylinders'])
        ->assertSessionHas('success');

    $po->refresh();
    expect((float) $po->total_amount)->toBe(6300.0)
        ->and($po->items->first()->quantity)->toBe(4)
        ->and($po->payment_status)->toBe('paid')
        ->and($po->status)->toBe('closed')
        ->and($this->oxygen->fresh()->stock_quantity)->toBe(16);   // the 2 never delivered are back
    expect(PurchaseOrderLog::where('purchase_order_id', $po->id)->where('action', 'closed_short')->value('new_value'))
        ->toContain('4 of 6 received');

    // Only a partly received PO can be closed short.
    $other = makePo();
    $this->actingAs($this->admin)->post("/purchase-order/{$other->id}/close-short", ['reason' => 'Nothing came at all'])->assertSessionHas('error');
});

it('will not cancel a purchase order that has payments on it', function () {
    $po = makePo();
    // An older payment made before anything arrived.
    $po->payments()->create(['amount' => 500, 'payment_method' => 'cash', 'paid_at' => now(), 'recorded_by' => $this->admin->id]);

    $this->actingAs($this->admin)->post("/purchase-order/{$po->id}/cancel", ['reason' => 'Supplier cannot deliver on time'])
        ->assertSessionHas('error');
    expect($po->fresh()->status)->toBe('awaiting_delivery');
});

it('takes Cash or GCash on any purchase order, chosen on the payment itself', function () {
    // How a supplier is paid is decided on the purchase order, not the supplier.
    $po = makePo();
    receive($po, [['item_id' => $po->items->first()->id, 'quantity' => 6]]);

    pay($po, 1000, ['payment_method' => 'gcash', 'reference_number' => '1234567890123'])->assertSessionHas('success');
    pay($po, 1000)->assertSessionHas('success');
    expect($po->fresh()->payments->pluck('payment_method')->sort()->values()->all())->toBe(['cash', 'gcash']);
});
