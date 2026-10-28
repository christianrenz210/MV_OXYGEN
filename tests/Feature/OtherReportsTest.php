<?php

use App\Models\Customer;
use App\Models\Deposit;
use App\Models\PurchaseOrder;
use App\Models\PurchaseOrderPayment;
use App\Models\Rental;
use App\Models\RentalRequest;
use App\Models\Sale;
use App\Models\Supplier;
use App\Models\User;
use App\Services\OtherReports;
use App\Services\RentalReport;
use Illuminate\Http\Request;
use Inertia\Testing\AssertableInertia;

/**
 * Other Reports — inventory, payments, outstanding balances, supplier
 * purchases, deliveries and refills, one slide each, on the Rental Reports period.
 */

beforeEach(function () {
    $this->travelTo(\Carbon\Carbon::parse('2026-09-15 10:00:00'));
    $this->admin = User::factory()->create(['role' => 'admin']);
    $this->customer = Customer::create([
        'first_name' => 'Mario', 'last_name' => 'Cruz',
        'contact_number' => '+639171234567', 'municipality' => 'Gapan',
        'status' => 'active', 'total_rentals' => 0, 'join_date' => now(),
    ]);
});

function otherRental(string $status, string $start, float $charge, float $paid): Rental
{
    $req = RentalRequest::create([
        'customer_id' => test()->customer->id, 'tank_type' => 'Acetylene', 'quantity' => 1,
        'contact_number' => '+639171234567', 'address' => '12 Tinio St', 'purpose' => 'Welding',
        'status' => $status, 'start_date' => $start, 'end_date' => \Carbon\Carbon::parse($start)->addDays(7),
    ]);

    return Rental::create([
        'rental_request_id' => $req->id, 'customer_id' => test()->customer->id,
        'start_date' => $start, 'end_date' => \Carbon\Carbon::parse($start)->addDays(7),
        'status' => 'active', 'total_amount' => $charge, 'deposit_amount' => $paid,
    ]);
}

function slides(array $query = []): array
{
    $filters = app(RentalReport::class)->filters(Request::create('/reports', 'GET', $query));

    return app(OtherReports::class)->build($filters, $query['slide'] ?? 'inventory')['slides'];
}

it('counts each payment once: rental payments and walk-in sales, not the completion sale', function () {
    $rental = otherRental('completed', '2026-09-02', 1100, 1100);
    Deposit::create(['rental_id' => $rental->id, 'customer_id' => $this->customer->id, 'amount' => 1100,
        'payment_method' => 'cash', 'status' => 'paid', 'payment_date' => '2026-09-02']);
    Sale::create(['user_id' => $this->admin->id, 'tracking_number' => 'RNT-' . str_pad((string) $rental->rental_request_id, 4, '0', STR_PAD_LEFT),
        'customer_name' => 'Mario Cruz', 'payment_method' => 'cash', 'total_amount' => 1100, 'amount_paid' => 1100,
        'payment_status' => 'fully_paid', 'status' => 'completed', 'items' => []]);
    Sale::create(['user_id' => $this->admin->id, 'tracking_number' => 'MV-WALKIN01', 'customer_name' => 'Juan',
        'payment_method' => 'gcash', 'total_amount' => 1700, 'amount_paid' => 1700,
        'payment_status' => 'fully_paid', 'status' => 'completed', 'items' => []]);
    Deposit::create(['rental_id' => $rental->id, 'customer_id' => $this->customer->id, 'amount' => 500,
        'payment_method' => 'cash', 'status' => 'paid', 'payment_date' => '2026-08-20']); // previous month

    $p = slides()['payments'];

    expect(count($p['rows']))->toBe(2);
    expect($p['kpis'][0]['value'])->toBe(2800.0);
    expect($p['kpis'][1]['value'])->toBe(1100.0);   // cash
    expect($p['kpis'][2]['value'])->toBe(1700.0);   // gcash
    expect(collect($p['series'])->sum(fn ($b) => $b['cash'] + $b['gcash']))->toBe(2800.0);
});

it('ages outstanding balances and ignores rentals that never left', function () {
    otherRental('delivered', '2026-09-12', 2200, 1000);   // 3 days, partially paid
    otherRental('delivered', '2026-08-01', 1100, 0);      // 45 days, unpaid
    otherRental('completed', '2026-09-01', 1100, 1100);   // fully paid
    otherRental('approved', '2026-09-01', 1100, 0);       // not released

    $o = slides()['outstanding'];

    expect($o['kpis'][0]['value'])->toBe(2300.0);
    expect($o['kpis'][1]['value'])->toBe(2);
    expect($o['kpis'][3]['value'])->toBe(1);
    expect(collect($o['series'])->pluck('amount')->all())->toBe([1200.0, 0.0, 1100.0]);
    expect(collect($o['split'])->pluck('count')->all())->toBe([1, 1]);
});

it('reports purchase orders placed in the period with what is still owed', function () {
    $supplier = Supplier::create(['name' => 'Gapan Gas Supply', 'plant_name' => 'Main Plant', 'address' => 'Gapan',
        'contact_person' => 'Rosa Lim', 'contact_number' => '+639171234567', 'email' => 'orders@gapangas.test']);
    $po = PurchaseOrder::create(['supplier_id' => $supplier->id, 'po_number' => 'PO-0001', 'order_date' => '2026-09-05',
        'expected_delivery_date' => '2026-09-10', 'total_amount' => 5000, 'status' => 'received']);
    PurchaseOrderPayment::create(['purchase_order_id' => $po->id, 'amount' => 3000, 'payment_method' => 'cash']);
    PurchaseOrder::create(['supplier_id' => $supplier->id, 'po_number' => 'PO-0002', 'order_date' => '2026-08-05',
        'expected_delivery_date' => '2026-08-10', 'total_amount' => 9999, 'status' => 'received']);

    $pu = slides()['purchases'];

    expect($pu['kpis'][0]['value'])->toBe(1);
    expect($pu['kpis'][2]['value'])->toBe(3000.0);
    expect($pu['kpis'][3]['value'])->toBe(2000.0);
    expect($pu['bySupplier'][0]['supplier'])->toBe('Gapan Gas Supply');
});

it('counts deliveries by where this period\'s orders are now', function () {
    otherRental('in_transit', '2026-09-10', 1100, 1100);
    otherRental('completed', '2026-09-10', 1100, 1100);
    otherRental('canceled', '2026-09-10', 1100, 0);

    $d = slides()['deliveries'];

    expect($d['kpis'][0]['value'])->toBe(3);
    expect($d['kpis'][1]['value'])->toBe(1);
    expect($d['kpis'][2]['value'])->toBe(1);
    expect($d['kpis'][3]['value'])->toBe(1);
    expect(collect($d['series'])->sum(fn ($b) => $b['waiting'] + $b['out'] + $b['delivered'] + $b['stopped']))->toBe(3);
});

it('reports the refills customers asked for in the period', function () {
    $source = otherRental('delivered', '2026-09-01', 1100, 1100);
    $refill = fn (string $status, float $total, string $method = 'delivery') => RentalRequest::create([
        'customer_id' => $this->customer->id, 'tank_type' => 'Acetylene', 'quantity' => 1,
        'contact_number' => '+639171234567', 'address' => '12 Tinio St', 'purpose' => 'Welding',
        'request_type' => 'refill', 'source_rental_id' => $source->id, 'assigned_tank_id' => 'ACE-0001',
        'fulfillment_method' => $method, 'estimated_total' => $total, 'status' => $status,
    ]);
    $refill('completed', 625.50);
    $refill('delivered', 625.50, 'pickup');
    $refill('pending', 625.50);
    $refill('rejected', 625.50);

    $r = slides()['refills'];

    expect($r['kpis'][0]['value'])->toBe(4);
    expect($r['kpis'][1]['value'])->toBe(2);
    expect($r['kpis'][2]['value'])->toBe(1);
    expect($r['kpis'][3]['value'])->toBe(1251.0);
    expect(collect($r['series'])->sum(fn ($b) => $b['refilled'] + $b['in_progress'] + $b['stopped']))->toBe(4);
    expect($r['byType'][0])->toBe(['tank_type' => 'Acetylene', 'count' => 4, 'total' => 1251.0]);
    expect(collect($r['rows'])->pluck('status_label')->sort()->values()->all())->toBe(['Declined', 'Pending Review', 'Refilled', 'Refilled']);

    $csv = $this->actingAs($this->admin)->get('/reports/other.csv?slide=refills')->assertOk()->streamedContent();
    expect(str_getcsv(explode("\n", ltrim($csv, "\xEF\xBB\xBF"))[0]))
        ->toBe(['Date', 'Customer', 'Tracking No.', 'Tank ID', 'Tank Type', 'Method', 'Total', 'Status']);
});

it('reads inventory from the physical cylinders', function () {
    cylinders('Acetylene', 12, 'available', 1100);
    cylinders('Acetylene', 1, 'rented', 1100);
    cylinders('Argon Big', 5, 'available', 2200);

    $i = slides()['inventory'];

    expect($i['kpis'][0]['value'])->toBe(18);
    expect($i['kpis'][1]['value'])->toBe(2);
    expect($i['kpis'][2]['value'])->toBe(1);          // Argon Big at 5 is low
    expect($i['kpis'][3]['value'])->toBe(24200.0);    // 12×1100 + 5×2200
});

it('labels every chart with real dates', function () {
    $labels = collect(slides()['payments']['series'])->pluck('label')->implode(' ');

    expect($labels)->toContain('Sep 7–13')->not->toContain('Week');
});

it('keeps the slide in the page and exports it as CSV for staff only', function () {
    $this->actingAs($this->admin)->get('/reports?tab=other&slide=payments')
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('activeTab', 'other')
            ->where('otherReports.slide', 'payments')
        );

    $this->actingAs($this->admin)->get('/reports?tab=other&slide=nonsense')
        ->assertInertia(fn (AssertableInertia $page) => $page->where('otherReports.slide', 'inventory'));

    $csv = $this->actingAs($this->admin)->get('/reports/other.csv?slide=outstanding')->assertOk()->streamedContent();
    $first = str_getcsv(explode("\n", ltrim($csv, "\xEF\xBB\xBF"))[0]);
    expect($first)->toBe(['Rental No.', 'Customer', 'Rental Charge', 'Amount Paid', 'Balance', 'Days Owing', 'Status']);

    $this->actingAs(User::factory()->create(['role' => 'user']))->get('/reports/other.csv')->assertForbidden();
});
