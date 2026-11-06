<?php

use App\Models\CashierShift;
use App\Models\Customer;
use App\Models\Deposit;
use App\Models\RentalRequest;
use App\Models\Sale;
use App\Models\Tank;
use App\Models\TankType;
use App\Models\User;
use App\Services\RentalReport;
use Illuminate\Http\Request;
use Inertia\Testing\AssertableInertia;

/**
 * Section J — Cashier Rental Checkout.
 *
 * The till used to sell tanks for good: no due date, no Tank ID, no way back.
 * A counter checkout is now a real rental on a real shift.
 */

beforeEach(function () {
    $this->travelTo(\Carbon\Carbon::parse('2026-09-30 09:00:00'));
    $this->cashier = User::factory()->create(['role' => 'cashier']);
    $this->customer = Customer::create([
        'first_name' => 'Mario', 'last_name' => 'Cruz',
        'contact_number' => '+639171234567', 'municipality' => 'Gapan',
        'status' => 'active', 'total_rentals' => 0, 'join_date' => now(),
    ]);
    $this->oxygen = cylinders('Industrial Oxygen', 3, 'available', 1100)->first()->type;
    $this->argon = cylinders('Argon Big', 2, 'available', 2200)->first()->type;
});

/** A real 1×1 PNG: UploadedFile::fake()->image() needs GD, which CI may lack. */
function selfie(): \Illuminate\Http\UploadedFile
{
    $path = tempnam(sys_get_temp_dir(), 'selfie');
    file_put_contents($path, base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='));

    return new \Illuminate\Http\UploadedFile($path, 'selfie.png', 'image/png', null, true);
}

function openShift(float $opening = 2000): CashierShift
{
    test()->actingAs(test()->cashier)
        ->post('/cashier/start-shift', ['opening_cash' => $opening, 'selfie' => selfie()])
        ->assertSessionHas('success');

    return CashierShift::sole();
}

function checkout(array $overrides = [])
{
    return test()->actingAs(test()->cashier)->post('/cashier/checkout', array_merge([
        'customer_id' => test()->customer->id,
        'lines' => [['tank_type_id' => test()->oxygen->id], ['tank_type_id' => test()->argon->id]],
        'start_date' => '2026-09-30',
        'days' => 14,
        'payment_method' => 'cash',
        'payment_type' => 'full',
        // Priced as Request a Rental: content 570 + 2,000 and tank deposit 7,000 + 7,000.
        'amount_paid' => 16570,
        'cash_tendered' => 17000,
    ], $overrides));
}

it('opens a shift with an ID and the opening cash', function () {
    $shift = openShift(2000);

    expect($shift->code)->toBe('SH-260930-0001');
    expect((float) $shift->opening_cash)->toBe(2000.0);

    $this->actingAs($this->cashier)->get('/cashier')->assertInertia(fn (AssertableInertia $page) => $page
        ->component('cashier/index')
        ->where('shift.code', 'SH-260930-0001')
        ->where('shift.opening_cash', 2000)
    );
});

it('refuses to start a shift without a time-in selfie', function () {
    $this->actingAs($this->cashier)
        ->post('/cashier/start-shift', ['opening_cash' => 2000])
        ->assertSessionHasErrors('selfie');

    expect(CashierShift::count())->toBe(0);
});

it('keeps the time-in selfie on the shift and shows it', function () {
    $shift = openShift(2000);

    expect($shift->start_selfie)->toStartWith('media/');
    expect(\App\Models\StoredImage::forPath($shift->start_selfie))->not->toBeNull();

    $this->actingAs($this->cashier)->get('/cashier')->assertInertia(fn (AssertableInertia $page) => $page
        ->where('shift.start_selfie', $shift->start_selfie)
    );
});

it('refuses a checkout with no shift open', function () {
    checkout()->assertSessionHas('error');

    expect(RentalRequest::count())->toBe(0);
});

it('releases a real rental with its own Tank IDs and due date', function () {
    $shift = openShift();

    checkout()->assertSessionHas('success');

    $request = RentalRequest::with(['tanks', 'rental'])->sole();
    expect($request->source)->toBe('counter');
    expect($request->status)->toBe('delivered');
    expect($request->cashier_shift_id)->toBe($shift->id);
    expect($request->end_date->toDateString())->toBe('2026-10-14');
    expect($request->tanks)->toHaveCount(2);
    expect($request->tanks->pluck('status')->unique()->all())->toBe(['rented']);
    expect((float) $request->rental->total_amount)->toBe(16570.0);
    expect((float) $request->rental->deposit_amount)->toBe(16570.0);
    expect((float) $request->rental->change_amount)->toBe(430.0);
    expect((float) $request->rental_charge)->toBe(2570.0);
    expect((float) $request->security_deposit)->toBe(14000.0);
    expect($request->payment_type)->toBe('full');

    // The payment belongs to the shift; no separate sale is booked.
    expect(Deposit::sole()->cashier_shift_id)->toBe($shift->id);
    expect(Sale::count())->toBe(0);
});

it('hands back a receipt with the Tank IDs and the return date', function () {
    openShift();

    // From the cashier page, as a browser would be, so "back" lands there.
    $this->from('/cashier')->followingRedirects();
    checkout()->assertInertia(fn (AssertableInertia $page) => $page
        ->where('receipt.due', 'Oct 14, 2026')
        ->has('receipt.tanks', 2)
        ->where('receipt.total', 16570)
        ->where('receipt.change', 430)
        ->where('receipt.payment_type', 'Full Payment')
        ->where('receipt.deposit', 14000)
        ->has('recent', 1)
    );
});

it('uses the Tank ID the cashier picked, and refuses one that is gone', function () {
    openShift();
    $wanted = Tank::where('tank_type', 'Industrial Oxygen')->orderByDesc('id')->first();

    checkout(['lines' => [['tank_type_id' => $this->oxygen->id, 'tank_id' => $wanted->id]], 'amount_paid' => 7570, 'cash_tendered' => null])
        ->assertSessionHas('success');
    expect(RentalRequest::sole()->tanks->pluck('id')->all())->toBe([$wanted->id]);

    checkout(['lines' => [['tank_type_id' => $this->oxygen->id, 'tank_id' => $wanted->id]], 'amount_paid' => 7570, 'cash_tendered' => null])
        ->assertSessionHas('error');
    expect(RentalRequest::count())->toBe(1);
});

it('only accepts the offered durations, and charges a listed type its content once', function () {
    openShift();

    checkout(['days' => 10])->assertSessionHasErrors('days');
    checkout(['days' => 7, 'cash_tendered' => null])->assertSessionHas('success');

    expect((float) RentalRequest::sole()->rental->total_amount)->toBe(16570.0);
});

it('prices a type with no price list per 7 days, with the minimum deposit, as Request a Rental does', function () {
    config(['tanks.minimum_deposit' => 1000]);
    $helium = cylinders('Helium', 1, 'available', 500)->first()->type;
    openShift();

    // 500 × 2 weeks, plus the 1,000 minimum deposit.
    checkout(['lines' => [['tank_type_id' => $helium->id]], 'amount_paid' => 2000, 'cash_tendered' => null])->assertSessionHas('success');

    expect((float) RentalRequest::sole()->rental->total_amount)->toBe(2000.0);
});

it('takes a Deposit like Request a Rental: the tank deposit now, the content as the balance', function () {
    openShift();

    checkout(['payment_type' => 'deposit'])->assertSessionHasErrors('amount_paid');
    expect(RentalRequest::count())->toBe(0);

    checkout(['payment_type' => 'deposit', 'amount_paid' => 14000, 'cash_tendered' => 14000])->assertSessionHas('success');

    $request = RentalRequest::with('rental')->sole();
    expect($request->payment_type)->toBe('deposit')
        ->and($request->pod_delivered_at)->not->toBeNull()
        ->and((float) $request->rental->total_amount)->toBe(16570.0)
        ->and((float) $request->rental->deposit_amount)->toBe(14000.0)
        ->and($request->rental->deposit_type)->toBe('Deposit')
        ->and($request->getBillingSummary()['outstanding_balance'])->toBe(2570.0);

    // ₱100 comes off the deposit every 30 days out, as online.
    $this->travel(31)->days();
    expect(\App\Services\DepositPlan::status($request->fresh())['deducted'])->toBe(100.0);
});

it('asks for the deposit amount of a type with no price list, paid by Deposit', function () {
    $helium = cylinders('Helium', 1, 'available', 500)->first()->type;
    openShift();

    checkout(['payment_type' => 'deposit', 'lines' => [['tank_type_id' => $helium->id]], 'amount_paid' => 3000, 'cash_tendered' => null])
        ->assertSessionHasErrors('deposit_amount');

    checkout(['payment_type' => 'deposit', 'lines' => [['tank_type_id' => $helium->id]], 'deposit_amount' => 3000, 'amount_paid' => 3000, 'cash_tendered' => null])
        ->assertSessionHas('success');
    expect((float) RentalRequest::sole()->security_deposit)->toBe(3000.0);
});

it('takes a Full Payment as the whole amount due', function () {
    openShift();

    checkout(['payment_type' => 'full', 'amount_paid' => 5000])->assertSessionHasErrors('amount_paid');
    checkout(['payment_type' => 'full', 'amount_paid' => 0])->assertSessionHasErrors('amount_paid');
    // Partial is not offered, online or at the counter.
    checkout(['payment_type' => 'partial', 'amount_paid' => 2000, 'cash_tendered' => 2000])->assertSessionHasErrors('payment_type');
    expect(RentalRequest::count())->toBe(0);

    checkout()->assertSessionHas('success');
    expect(RentalRequest::sole()->rental->outstanding_balance)->toBe(0.0);
});

it('checks out a walk-in by the name typed, without registering them', function () {
    openShift();

    checkout(['customer_id' => null])->assertSessionHasErrors('customer_id');
    checkout(['customer_id' => null, 'customer_name' => 'Juan 23'])->assertSessionHasErrors('customer_name');
    expect(RentalRequest::count())->toBe(0);

    checkout(['customer_id' => null, 'customer_name' => 'Pedro Santos'])->assertSessionHas('success');

    $walkIn = Customer::where('name', 'Pedro Santos')->sole();
    expect($walkIn->account_source)->toBe(Customer::SOURCE_WALK_IN)
        ->and(RentalRequest::sole()->customer_id)->toBe($walkIn->id)
        ->and(RentalRequest::sole()->recipient_name)->toBe('Pedro Santos');

    // The same name again is the same walk-in, not a copy.
    checkout(['customer_id' => null, 'customer_name' => 'pedro santos', 'lines' => [['tank_type_id' => test()->oxygen->id]], 'amount_paid' => 7570, 'cash_tendered' => 7570])
        ->assertSessionHas('success');
    expect(Customer::where('account_source', Customer::SOURCE_WALK_IN)->count())->toBe(1)
        ->and(RentalRequest::where('customer_id', $walkIn->id)->count())->toBe(2);
});

it('needs a verified GCash reference and records the server time', function () {
    openShift();

    checkout(['payment_method' => 'gcash', 'cash_tendered' => null])->assertSessionHasErrors(['gcash_reference', 'confirmed']);

    checkout(['payment_method' => 'gcash', 'cash_tendered' => null, 'gcash_reference' => '1234567890123', 'confirmed' => true])
        ->assertSessionHas('success');

    $payment = Deposit::sole();
    expect($payment->payment_method)->toBe('gcash');
    expect($payment->reference_number)->toBe('1234567890123');
    expect($payment->payment_date->toDateString())->toBe('2026-09-30');
});

it('has no customer search or registration: the name typed at checkout is enough', function () {
    $this->actingAs($this->cashier)->getJson('/cashier/customers?q=mario')->assertNotFound();
    $this->actingAs($this->cashier)->postJson('/cashier/customers', [
        'first_name' => 'Ana', 'last_name' => 'Reyes', 'contact_number' => '09181234567',
    ])->assertNotFound();
    expect(Customer::where('name', 'Ana Reyes')->exists())->toBeFalse();
});

it('counts the drawer at End Shift', function () {
    $shift = openShift(2000);
    checkout();   // ₱16,570 cash
    checkout(['payment_method' => 'gcash', 'cash_tendered' => null, 'gcash_reference' => 'REF-GCASH-1', 'confirmed' => true,
        'lines' => [['tank_type_id' => $this->oxygen->id]], 'amount_paid' => 7570]);

    $this->actingAs($this->cashier)->post('/cashier/end-shift', ['counted_cash' => 18470])
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('endShiftReport.expected_cash', 18570)
            ->where('endShiftReport.counted_cash', 18470)
            ->where('endShiftReport.difference', -100)
            ->where('endShiftReport.gcash_taken', 7570)
            ->where('endShiftReport.rentals', 2)
        );

    expect($shift->fresh()->ended_at)->not->toBeNull();
    expect(CashierShift::openFor($this->cashier))->toBeNull();
});

it('returns a counter rental to the shelf like any other', function () {
    openShift();
    checkout();
    $request = RentalRequest::sole();
    $admin = User::factory()->create(['role' => 'admin']);

    $this->actingAs($admin)->post("/rentals/{$request->id}/return");

    expect(Tank::whereIn('id', $request->tanks->pluck('id'))->pluck('status')->unique()->all())->toBe(['available']);
});

it('counts counter rentals once in Rental Reports', function () {
    openShift();
    checkout();

    $report = app(RentalReport::class);
    $built = $report->build($report->filters(Request::create('/reports', 'GET', [])));

    expect($built['kpis']['rentals']['value'])->toBe(1);
    expect($built['kpis']['sales']['value'])->toBe(16570.0);
});

it('lists counter rentals under the Walk-in filter in Rental Reports', function () {
    openShift();
    checkout();

    $report = app(RentalReport::class);

    $walkIn = $report->build($report->filters(Request::create('/reports', 'GET', ['status' => 'walk_in'])));
    expect($walkIn['kpis']['rentals']['value'])->toBe(1);
    expect($walkIn['kpis']['sales']['value'])->toBe(16570.0);
    expect($walkIn['table']['rows'][0]['status_label'])->toBe('Walk-in · Active');

    // Still an Active rental too, so it can be followed until it is returned.
    $active = $report->build($report->filters(Request::create('/reports', 'GET', ['status' => 'active'])));
    expect($active['kpis']['rentals']['value'])->toBe(1);
});

it('keeps the till to staff', function () {
    $user = User::factory()->create(['role' => 'user']);

    $this->actingAs($user)->get('/cashier')->assertForbidden();
    $this->actingAs($user)->post('/cashier/checkout', ['customer_name' => 'Pedro Santos'])->assertForbidden();
});

it('uses the panelists\' wording', function () {
    $page = file_get_contents(resource_path('js/pages/cashier/index.tsx'));

    foreach ([
        'Cashier Rental Checkout',
        'Process rentals, accept payments, and issue rental receipts.',
        'Start your shift to begin processing rental transactions and payments.',
        'Add to Rental',
        'Rental Summary',
        // The customer is the name typed at the till.
        'Customer Name',
        'Confirm Payment & Complete Rental Checkout',
        'I confirm that I verified the payment details.',
        'Enter the GCash reference number shown on the verified transaction.',
    ] as $text) {
        expect($page)->toContain($text);
    }

    foreach (['Cashier POS', 'Add to Cart', 'Process Sale', 'I understand this action cannot be undone', 'the reference is read from it'] as $old) {
        expect($page)->not->toContain($old);
    }
});

it('tells every page the cashier has a shift open, and refuses to log out until it is ended', function () {
    $this->actingAs($this->cashier)->get('/cashier')
        ->assertInertia(fn (AssertableInertia $page) => $page->where('openShift', null));

    $shift = openShift();

    $this->actingAs($this->cashier)->get('/cashier?end_shift=1')
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('openShift.code', $shift->code)
            ->where('openShift.started_at', 'Sep 30, 5:00 PM'));

    // Logging out is refused while it is open; only End Shift closes it.
    $this->actingAs($this->cashier)->from('/cashier')->post('/logout')
        ->assertRedirect('/cashier')
        ->assertSessionHas('error');
    $this->assertAuthenticatedAs($this->cashier);
    expect($shift->fresh()->ended_at)->toBeNull();

    $this->actingAs($this->cashier)->post('/cashier/end-shift', ['counted_cash' => 2000]);
    $this->actingAs($this->cashier)->get('/cashier')
        ->assertInertia(fn (AssertableInertia $page) => $page->where('openShift', null));

    // With the shift ended, the cashier can log out.
    $this->actingAs($this->cashier)->post('/logout')->assertRedirect('/');
    $this->assertGuest();

    // Nobody else is asked about a shift.
    $this->actingAs(User::factory()->create(['role' => 'admin']))->get('/dashboard')
        ->assertInertia(fn (AssertableInertia $page) => $page->where('openShift', null));
});

it('adds 12% VAT at the counter and shows it on the receipt', function () {
    config(['tanks.vat.rate' => 0.12]);
    openShift();

    // Content 2,570 plus VAT 308.40; the tank deposit 14,000 is not taxed.
    checkout()->assertSessionHasErrors('amount_paid');
    expect(RentalRequest::count())->toBe(0);

    $this->from('/cashier')->followingRedirects();
    checkout(['amount_paid' => 16878.40, 'cash_tendered' => 17000])->assertInertia(fn (AssertableInertia $page) => $page
        ->where('vatRate', 0.12)
        ->where('receipt.total', 16878.4)
        ->where('receipt.vat', 308.4)
        ->where('receipt.change', 121.6)
    );

    $r = RentalRequest::sole();
    expect((float) $r->rental->total_amount)->toBe(16878.4)
        ->and($r->vat_amount)->toBe(308.4)
        ->and($r->rental->outstanding_balance)->toBe(0.0);
});
