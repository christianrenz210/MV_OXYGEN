<?php

use App\Models\Customer;
use App\Models\Rental;
use App\Models\RentalRequest;
use App\Models\Sale;
use App\Models\User;
use App\Services\RentalReport;
use Illuminate\Http\Request;
use Inertia\Testing\AssertableInertia;

/**
 * Section I — Rental Reports.
 *
 * Every number comes from one filtered set of released rentals, so the KPI
 * total, the chart total and the table's record count agree. The old page
 * computed each separately, counted requests that never left the shop, and
 * showed a rental with no charge as ₱0.00.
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

function reportRental(string $status, string $start, array $rental = [], array $request = []): Rental
{
    $req = RentalRequest::create($request + [
        'customer_id' => test()->customer->id,
        'tank_type' => 'Acetylene',
        'quantity' => 1,
        'contact_number' => '+639171234567',
        'address' => '12 Tinio St',
        'purpose' => 'Welding',
        'status' => $status,
        'start_date' => $start,
        'end_date' => \Carbon\Carbon::parse($start)->addDays(7),
    ]);

    return Rental::create($rental + [
        'rental_request_id' => $req->id,
        'customer_id' => test()->customer->id,
        'start_date' => $start,
        'end_date' => \Carbon\Carbon::parse($start)->addDays(7),
        'status' => 'active',
        'total_amount' => 1100,
        'deposit_amount' => 1100,
    ]);
}

function build(array $query = []): array
{
    $report = app(RentalReport::class);

    return $report->build($report->filters(Request::create('/reports', 'GET', $query)));
}

it('counts only released rentals, never requests that did not leave', function () {
    foreach (['in_transit', 'delivered', 'completed'] as $s) {
        reportRental($s, '2026-09-10');
    }
    // Approved requests already have a rental row, but no tank has left.
    foreach (['pending', 'approved', 'preparing', 'rejected', 'canceled'] as $s) {
        reportRental($s, '2026-09-10');
    }

    expect(build()['kpis']['rentals']['value'])->toBe(3);
});

it('reconciles the KPI total, the chart total and the table count', function () {
    reportRental('delivered', '2026-09-02');
    reportRental('completed', '2026-09-09', ['deposit_amount' => 500]);
    reportRental('completed', '2026-09-20');
    reportRental('completed', '2026-08-30'); // outside September

    $r = build();

    expect($r['kpis']['rentals']['value'])->toBe(3);
    expect(collect($r['series'])->sum('rentals'))->toBe(3);
    expect($r['table']['total'])->toBe(3);
    expect(collect($r['series'])->sum('sales'))->toBe($r['kpis']['sales']['value']);
});

it('labels the charts with real dates, never week numbers or Today/Yesterday', function () {
    $monthly = build();
    expect($monthly['periodLabel'])->toBe('September 2026');
    expect(collect($monthly['series'])->pluck('label')->all())
        ->toBe(['Sep 1–6', 'Sep 7–13', 'Sep 14–20', 'Sep 21–27', 'Sep 28–30']);

    $weekly = build(['range' => 'weekly', 'from' => '2026-09-23']);
    expect($weekly['rangeLabel'])->toBe('Sep 21–27, 2026');
    expect(collect($weekly['series'])->pluck('label')->first())->toBe('Sep 21');

    $labels = collect([$monthly, $weekly])->flatMap(fn ($r) => collect($r['series'])->pluck('label'))->implode(' ');
    expect($labels)->not->toContain('Week')->not->toContain('Today')->not->toContain('Yesterday');
});

it('reads a readable range across two months', function () {
    $report = app(RentalReport::class);

    expect($report->rangeLabel(\Carbon\CarbonImmutable::parse('2026-08-31'), \Carbon\CarbonImmutable::parse('2026-09-06'), false))
        ->toBe('Aug 31–Sep 6');
});

it('filters by status, tank type and customer', function () {
    reportRental('delivered', '2026-09-12'); // ends Sep 19: still active on Sep 15
    reportRental('completed', '2026-09-04', [], ['tank_type' => 'Argon Big']);
    reportRental('completed', '2026-09-05', [], ['recipient_name' => 'Someone']);

    expect(build(['status' => 'returned'])['table']['total'])->toBe(2);
    expect(build(['status' => 'active'])['table']['total'])->toBe(1);
    expect(build(['tank_type' => 'Argon Big'])['table']['total'])->toBe(1);
    expect(build(['customer' => 'mario'])['table']['total'])->toBe(3);
    expect(build(['customer' => 'nobody'])['table']['total'])->toBe(0);
});

it('compares with the previous period of the same length', function () {
    reportRental('completed', '2026-08-10');
    reportRental('completed', '2026-09-10');
    reportRental('completed', '2026-09-11');

    $r = build(['vs_previous' => '1']);

    expect($r['previousWindow'])->toBe(['2026-08-01', '2026-08-31']);
    expect($r['kpis']['rentals']['change'])->toBe(100.0);
    expect(collect($r['series'])->sum('previousRentals'))->toBe(1);
    expect(build()['kpis']['rentals']['change'])->toBeNull();
});

it('counts active and overdue as tanks out now, whatever the period', function () {
    reportRental('delivered', '2026-09-12');           // active, ends Sep 19
    reportRental('delivered', '2026-08-20');           // ended Aug 27: overdue
    reportRental('completed', '2026-09-01');           // returned

    $r = build(['range' => 'daily', 'from' => '2026-09-01']);

    expect($r['kpis']['active']['value'])->toBe(2);
    expect($r['kpis']['overdue']['value'])->toBe(1);
});

it('reports collected sales and the outstanding balance', function () {
    reportRental('completed', '2026-09-02', ['total_amount' => 1100, 'deposit_amount' => 1100]);
    reportRental('delivered', '2026-09-03', ['total_amount' => 2200, 'deposit_amount' => 1000]);

    $k = build()['kpis'];

    expect($k['sales']['value'])->toBe(2100.0);
    expect($k['outstanding']['value'])->toBe(1200.0);
    expect($k['average']['value'])->toBe(1650.0);
});

it('flags a rental with no charge instead of showing ₱0.00', function () {
    $rental = reportRental('completed', '2026-09-02', ['total_amount' => 0, 'deposit_amount' => 0]);

    $r = build();

    expect($r['table']['rows'][0]['charge'])->toBeNull();
    expect($r['chargeNotSet'])->toBe(['RNT-' . str_pad((string) $rental->rental_request_id, 4, '0', STR_PAD_LEFT)]);
    expect($r['kpis']['average']['value'])->toBe(0.0);
});

it('counts walk-in counter rentals once, without the sales that mirror online rentals', function () {
    reportRental('completed', '2026-09-02');
    Sale::create(['user_id' => $this->admin->id, 'tracking_number' => 'MV-ABC12345', 'customer_name' => 'Walk-in Juan', 'payment_method' => 'cash',
        'total_amount' => 1700, 'amount_paid' => 1700, 'payment_status' => 'fully_paid', 'status' => 'completed',
        'items' => [['tank_type' => 'Industrial Oxygen', 'quantity' => 1]]]);
    Sale::create(['user_id' => $this->admin->id, 'tracking_number' => 'RNT-0001', 'customer_name' => 'Mario Cruz', 'payment_method' => 'cash',
        'total_amount' => 1100, 'amount_paid' => 1100, 'payment_status' => 'fully_paid', 'status' => 'completed',
        'items' => []]);

    $r = build();

    expect($r['table']['total'])->toBe(2);
    expect(collect($r['table']['rows'])->firstWhere('status', 'walk_in')['tank_type'])->toBe('Industrial Oxygen');
    expect($r['kpis']['sales']['value'])->toBe(2800.0);
});

it('moves refundable deposits out of rental sales when the owner says so', function () {
    config(['reports.deposits_are_refundable' => true, 'tanks.minimum_deposit' => 1000]);
    reportRental('completed', '2026-09-02', ['total_amount' => 1100, 'deposit_amount' => 1100]);

    $r = build();

    expect($r['kpis']['sales']['value'])->toBe(100.0);
    expect($r['deposits']['held'])->toBe(1000.0);
});

it('exports every filtered row as CSV, for staff only', function () {
    foreach (range(1, 30) as $i) {
        reportRental('completed', '2026-09-' . str_pad((string) min($i, 28), 2, '0', STR_PAD_LEFT));
    }

    $csv = $this->actingAs($this->admin)->get('/reports/rentals.csv')->assertOk()->streamedContent();
    $lines = array_values(array_filter(explode("\n", trim(ltrim($csv, "\xEF\xBB\xBF")))));

    expect(str_getcsv($lines[0]))->toBe(['Rental No.', 'Date', 'Customer', 'Tank Type', 'Tank ID', 'Rental Period', 'Status', 'Rental Charge', 'Amount Paid']);
    expect(count($lines))->toBe(31); // header + all 30, not just the 25 on the first page

    $customer = User::factory()->create(['role' => 'user']);
    $this->actingAs($customer)->get('/reports/rentals.csv')->assertForbidden();
});

it('opens on Rental Reports and keeps the other reports under their own tab', function () {
    reportRental('completed', '2026-09-02');

    $this->actingAs($this->admin)->get('/reports')->assertInertia(fn (AssertableInertia $page) => $page
        ->component('reports/index')
        ->where('activeTab', 'rental')
        ->where('rentalReport.kpis.rentals.value', 1)
        ->has('otherReports.slides.payments')
    );

    $this->actingAs($this->admin)->get('/reports?tab=other')->assertInertia(fn (AssertableInertia $page) => $page
        ->where('activeTab', 'other')
    );
});

it('pages the table 10 at a time', function () {
    foreach (range(1, 27) as $i) {
        reportRental('completed', '2026-09-' . str_pad((string) min($i, 28), 2, '0', STR_PAD_LEFT));
    }

    $third = build(['page' => '3'])['table'];

    expect($third['total'])->toBe(27);
    expect($third['lastPage'])->toBe(3);
    expect($third['from'])->toBe(21);
    expect($third['to'])->toBe(27);
    expect(count($third['rows']))->toBe(7);
});

it('shows the page title and subtitle the panelists asked for', function () {
    $page = file_get_contents(resource_path('js/pages/reports/index.tsx'));

    expect($page)->toContain('Monitor rental activity, returns, tank utilization, and rental sales.');

    $other = file_get_contents(resource_path('js/components/reports/other-reports.tsx'));
    expect($other)->not->toContain("compare: 'none'");
});

it('keeps the Reports page to staff', function () {
    foreach (['user', 'rider', 'supplier'] as $role) {
        $this->actingAs(User::factory()->create(['role' => $role]))->get('/reports')->assertForbidden();
    }

    foreach (['admin', 'cashier'] as $role) {
        $this->actingAs(User::factory()->create(['role' => $role]))->get('/reports')->assertOk();
    }
});

it('prints the report on paper with every row, for staff only', function () {
    // More rows than one screen page: the printout lists them all.
    config(['reports.per_page' => 2]);
    foreach (['2026-09-02', '2026-09-09', '2026-09-16'] as $start) {
        reportRental('delivered', $start);
    }

    $html = $this->actingAs($this->admin)->get('/reports/print?from=2026-09-01&autoprint=1')
        ->assertOk()
        ->assertSee('Rental Report')
        ->assertSee('September 2026')
        ->assertSee('Rental Details (3)')
        ->assertSee('Back to Reports')
        ->getContent();
    expect(substr_count($html, 'RNT-'))->toBeGreaterThanOrEqual(3)
        ->and($html)->toContain('window.print()')
        ->and($html)->toContain('href="/reports?from=2026-09-01"');

    $this->actingAs($this->admin)->get('/reports/print?tab=other&slide=inventory')
        ->assertOk()
        ->assertSee('Inventory Report');

    $this->actingAs(User::factory()->create(['role' => 'user']))->get('/reports/print')->assertForbidden();
});
