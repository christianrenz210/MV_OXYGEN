<?php

use App\Models\Customer;
use App\Models\Rental;
use App\Models\RentalRequest;
use App\Models\Sale;
use App\Models\User;
use App\Services\DepositPlan;
use App\Services\RentalReport;
use Carbon\CarbonImmutable;
use Inertia\Testing\AssertableInertia;

/**
 * Paying by Deposit: the customer pays the listed deposit per cylinder and the
 * delivery fee up front, and that is the whole payment — the deposit covers
 * the rental, so nothing is owed later. Every full 30 days the tank is out,
 * ₱100 is taken from the deposit; the rest is refunded on return. It replaces
 * Partial Payment on the customer's form.
 */

beforeEach(function () {
    $this->travelTo('2026-10-03 02:00:00');
    config([
        'tanks.minimum_deposit' => 1000,
        'tanks.rate_basis_days' => 7,
        'tanks.deposit_plan' => ['minimum' => 3000, 'maximum' => 7000, 'deduction' => 100, 'every_days' => 30],
        'address.delivery_fees' => ['Bago' => 75],
    ]);

    $this->user = User::factory()->create(['role' => 'user', 'name' => 'Diego Santos', 'first_name' => 'Diego', 'phone' => '+639171234567']);
    $this->admin = User::factory()->create(['role' => 'admin']);
    $this->customer = Customer::create([
        'name' => 'Diego Santos', 'contact_number' => '+639171234567',
        'address' => '12 Rizal St, Bago, General Tinio, Nueva Ecija',
        'house_no' => '12', 'street' => 'Rizal St', 'barangay' => 'Bago',
        'status' => 'active', 'total_rentals' => 0, 'join_date' => now(),
    ]);
    cylinders('Medical Oxygen Medium', 5, 'available', 1100);
});

function depositRequest(array $overrides = [])
{
    return test()->actingAs(test()->user)->post('/user/rentals', array_merge([
        'tank_type' => 'Medical Oxygen Medium', 'tank_fill' => 20000, 'quantity' => 2,
        'start_date' => '2026-10-03', 'end_date' => '2026-10-10',
        'fulfillment_method' => 'delivery', 'recipient_name' => 'Diego Santos', 'contact_number' => '+639171234567',
        'address_source' => 'saved', 'purpose' => 'Medical Use', 'terms_accepted' => true,
        'payment_type' => 'deposit', 'deposit_amount' => 5000,
        'payment_method' => 'cash', 'amount_paid' => 0, 'cash_amount' => 20000,
    ], $overrides));
}

/** A Deposit request whose tank went out $daysAgo days ago. */
function depositOut(int $daysAgo, float $deposit = 3000, float $fee = 75, float $content = 0): RentalRequest
{
    // Paid up front: the deposit and the delivery fee; the content is owed.
    $request = RentalRequest::create([
        'customer_id' => test()->customer->id, 'tank_type' => 'Medical Oxygen Medium', 'quantity' => 1,
        'contact_number' => '+639171234567', 'address' => 'a', 'purpose' => 'p', 'status' => 'delivered',
        'start_date' => now()->subDays($daysAgo), 'end_date' => now()->addDays(30),
        'payment_type' => 'deposit', 'rental_charge' => $content, 'security_deposit' => $deposit, 'delivery_fee' => $fee,
        'estimated_total' => $content + $deposit + $fee, 'amount_paid' => $deposit + $fee,
        'pod_delivered_at' => now()->subDays($daysAgo),
    ]);

    Rental::create([
        'rental_request_id' => $request->id, 'customer_id' => test()->customer->id,
        'start_date' => now()->subDays($daysAgo), 'end_date' => now()->addDays(30), 'status' => 'active',
        'total_amount' => $content + $deposit + $fee, 'deposit_amount' => $deposit + $fee,
        'deposit_status' => $content > 0 ? 'partial_paid' : 'paid', 'payment_type' => 'deposit',
    ]);

    return $request->fresh();
}

it('offers Full Payment and Deposit, with the deposit limits, on the form', function () {
    $this->actingAs($this->user)->get('/user/rentals/create')->assertInertia(fn (AssertableInertia $page) => $page
        ->component('user/rentals/create')
        ->where('pricing.deposit_plan.minimum', 3000)
        ->where('pricing.deposit_plan.maximum', 7000)
        ->where('pricing.deposit_plan.deduction', 100)
        ->where('pricing.deposit_plan.every_days', 30)
    );

    $form = file_get_contents(resource_path('js/components/rentals/rental-request-form.tsx'));
    expect($form)
        ->toContain('Full Payment')
        ->toContain("changePaymentType('deposit')")
        ->toContain('Deposit Amount (₱) *')
        ->not->toContain('Partial Payment');
});

it('takes the deposit with the delivery fee and leaves nothing owed', function () {
    depositRequest()->assertSessionHasNoErrors();

    $r = RentalRequest::sole();
    expect($r->payment_type)->toBe('deposit')
        ->and((float) $r->rental_charge)->toBe(1000.0)
        ->and((float) $r->security_deposit)->toBe(10000.0)
        ->and((float) $r->delivery_fee)->toBe(75.0)
        ->and((float) $r->estimated_total)->toBe(11075.0)
        // The deposit and delivery fee, whatever the page sent.
        ->and((float) $r->amount_paid)->toBe(10075.0)
        // The deposit covers the rental: no balance is left to collect.
        ->and($r->getBillingSummary()['outstanding_balance'])->toBe(0.0)
        ->and($r->getBillingSummary()['payment_status'])->toBe('fully_paid')
        // The tank can go out on what was paid now.
        ->and($r->minimum_release_payment)->toBe(10075.0);
});

it('needs a Full Payment to cover content, deposit and delivery fee before release', function () {
    depositRequest(['payment_type' => 'full'])->assertSessionHasNoErrors();

    $r = RentalRequest::sole();
    expect((float) $r->estimated_total)->toBe(11075.0)
        ->and((float) $r->amount_paid)->toBe(11075.0)
        ->and($r->getBillingSummary()['outstanding_balance'])->toBe(0.0)
        ->and($r->getBillingSummary()['payment_status'])->toBe('fully_paid')
        ->and($r->minimum_release_payment)->toBe(11075.0);
});

it('calculates the deposit from type and quantity regardless of the submitted amount', function (?float $submitted) {
    depositRequest(['deposit_amount' => $submitted])->assertSessionHasNoErrors();
    expect((float) RentalRequest::sole()->security_deposit)->toBe(10000.0);
})->with([null, 1.0, 3000.0, 7000.0, 99999.0]);

it('no longer takes a partial payment from the customer form', function () {
    depositRequest(['payment_type' => 'partial', 'amount_paid' => 1000])->assertSessionHasErrors('payment_type');
    expect(RentalRequest::count())->toBe(0);
});

it('takes ₱100 after every full 30 days out', function (int $days, float $deducted, float $balance) {
    $status = DepositPlan::status(depositOut($days));

    expect($status['deducted'])->toBe($deducted)
        ->and($status['balance'])->toBe($balance)
        ->and($status['periods'])->toBe((int) ($deducted / 100));
})->with([
    'just delivered' => [0, 0.0, 3000.0],
    'day 29' => [29, 0.0, 3000.0],
    'day 30' => [30, 100.0, 2900.0],
    'day 59' => [59, 100.0, 2900.0],
    'day 65' => [65, 200.0, 2800.0],
    'a year' => [365, 1200.0, 1800.0],
]);

it('says when the next deduction falls, and starts counting only once the tank is out', function () {
    $status = DepositPlan::status(depositOut(35));
    expect($status['started_at'])->toBe('2026-08-29')
        ->and($status['next_deduction_at'])->toBe('2026-10-28');

    $notOut = depositOut(0);
    $notOut->update(['pod_delivered_at' => null, 'status' => 'approved']);
    expect(DepositPlan::status($notOut->fresh()))
        ->toMatchArray(['started_at' => null, 'deducted' => 0.0, 'next_deduction_at' => null]);
});

it('never takes more than the deposit', function () {
    $status = DepositPlan::status(depositOut(31 * 30, 3000));

    expect($status['deducted'])->toBe(3000.0)
        ->and($status['balance'])->toBe(0.0)
        ->and($status['used_up'])->toBeTrue();
});

it('refunds the rest on return and books only the deductions and delivery fee as the sale', function () {
    $request = depositOut(65, 3000, 75);

    $this->actingAs($this->admin)->post("/rentals/{$request->id}/return")
        ->assertSessionHas('success', 'Tank marked as returned. Refund ₱2,800.00 of the ₱3,000.00 deposit (₱200.00 deducted).');

    $sale = Sale::sole();
    expect((float) $sale->total_amount)->toBe(275.0)
        ->and((float) $sale->amount_paid)->toBe(275.0)
        ->and($sale->payment_type)->toBe('deposit');

    // Settled as of the return: a later look does not keep deducting.
    $this->travel(90)->days();
    expect(DepositPlan::status($request->fresh()))->toMatchArray(['deducted' => 200.0, 'balance' => 2800.0, 'returned' => true]);
});

it('counts only what was taken from a deposit as rental sales', function () {
    depositOut(65, 3000, 75);

    $rows = app(RentalReport::class)->rows(CarbonImmutable::parse('2026-07-01'), CarbonImmutable::parse('2026-10-31'), ['status' => '', 'tank_type' => '', 'customer' => '']);

    expect($rows->sole()['paid'])->toBe(275.0)
        ->and($rows->sole()['charge'])->toBe(275.0);
});

it('books the content charge as paid from the deposit', function () {
    $request = depositOut(65, 3000, 75, 500);
    $report = fn () => app(RentalReport::class)->rows(CarbonImmutable::parse('2026-07-01'), CarbonImmutable::parse('2026-10-31'), ['status' => '', 'tank_type' => '', 'customer' => ''])->sole();

    // The deposit covers the content charge, so it is paid in the books.
    expect($report()['charge'])->toBe(775.0)
        ->and($report()['paid'])->toBe(775.0)
        ->and($request->fresh()->getBillingSummary()['outstanding_balance'])->toBe(0.0);

    $this->actingAs($this->admin)->post("/rentals/{$request->id}/return")
        ->assertSessionHas('success', 'Tank marked as returned. Refund ₱2,800.00 of the ₱3,000.00 deposit (₱200.00 deducted).');
    expect((float) Sale::sole()->total_amount)->toBe(775.0)
        ->and((float) Sale::sole()->amount_paid)->toBe(775.0)
        ->and(Sale::sole()->payment_status)->toBe('fully_paid');
});

it('covers the content charge from the deposit on the sale booked at return', function () {
    $request = depositOut(65, 3000, 75, 500);

    $this->actingAs($this->admin)->post("/rentals/{$request->id}/return")->assertSessionHas('success');

    expect((float) Sale::sole()->total_amount)->toBe(775.0)
        ->and((float) Sale::sole()->amount_paid)->toBe(775.0)
        ->and(Sale::sole()->payment_status)->toBe('fully_paid');
});

it('shows the customer and staff where the deposit stands', function () {
    $request = depositOut(65, 3000, 75);
    $this->customer->update(['name' => $this->user->name]);

    $this->actingAs($this->user)->get("/user/rentals/{$request->id}")->assertInertia(fn (AssertableInertia $page) => $page
        ->component('user/rentals/show')
        ->where('depositPlan.deducted', 200)
        ->where('depositPlan.balance', 2800)
    );

    $this->actingAs($this->admin)->get("/rentals/{$request->id}")->assertInertia(fn (AssertableInertia $page) => $page
        ->component('rentals/show')
        ->where('depositPlan.balance', 2800)
    );
});

it('lists the tank deposit on each rental and what comes back on return', function () {
    $byDeposit = depositOut(65, 3000, 75, 1100);

    $full = depositOut(10, 1000, 75, 1100);
    $full->update(['payment_type' => 'full', 'amount_paid' => 2175]);
    $full->rental->update(['deposit_amount' => 2175, 'payment_type' => 'full']);

    $this->actingAs($this->admin)->get('/rentals')->assertInertia(fn (AssertableInertia $page) => $page
        ->component('rentals/index')
        ->where('rentalRequests', fn ($rows) => collect($rows)->firstWhere('id', $byDeposit->id)['deposit_info'] == [
            'payment_type' => 'deposit', 'tank_deposit' => 3000, 'deducted' => 200, 'refund_due' => 2800,
            'periods' => 2, 'paid' => 3075, 'balance' => 0, 'returned' => false,
            // The price beside it; the deposit covers the rental, so it is settled.
            'content' => 1100, 'delivery_fee' => 75, 'vat' => 0, 'total' => 4175,
            'delivered' => true, 'balance_due' => 'settled',
        ] && collect($rows)->firstWhere('id', $full->id)['deposit_info'] == [
            // Full Payment: nothing is taken; the whole deposit comes back.
            'payment_type' => 'full', 'tank_deposit' => 1000, 'deducted' => 0, 'refund_due' => 1000,
            'periods' => 0, 'paid' => 2175, 'balance' => 0, 'returned' => false,
            'content' => 1100, 'delivery_fee' => 75, 'vat' => 0, 'total' => 2175,
            'delivered' => true, 'balance_due' => 'settled',
        ])
    );
});

it('keeps the deposit when the customer edits the request', function () {
    depositRequest()->assertSessionHasNoErrors();
    $r = RentalRequest::sole();

    $this->actingAs($this->user)->put("/user/rentals/{$r->id}", [
        'tank_type' => 'Medical Oxygen Medium', 'tank_fill' => 20000, 'quantity' => 2,
        'start_date' => '2026-10-04', 'end_date' => '2026-10-20',
        'fulfillment_method' => 'delivery', 'recipient_name' => 'Diego Santos', 'contact_number' => '+639171234567',
        'address_source' => 'saved', 'purpose' => 'Medical Use',
    ])->assertSessionHasNoErrors();

    expect((float) $r->fresh()->rental_charge)->toBe(1000.0)
        ->and((float) $r->fresh()->security_deposit)->toBe(10000.0)
        ->and((float) $r->fresh()->estimated_total)->toBe(11075.0);
});

it('approves with the payment the customer chose, nothing typed again', function () {
    depositRequest(['cash_amount' => 10500])->assertSessionHasNoErrors();
    $r = RentalRequest::sole();

    // What the Approve summary shows.
    $this->actingAs($this->admin)->get("/rentals/{$r->id}")->assertInertia(fn (AssertableInertia $page) => $page
        ->component('rentals/show')
        ->where('collection.method', 'cash')
        ->where('collection.collect', 10075)
        ->where('collection.change', 425)
        ->where('collection.balance_later', 0)
    );

    $this->actingAs($this->admin)->post("/rentals/{$r->id}/approve")->assertSessionHas('success');

    $rental = Rental::sole();
    expect($r->fresh()->status)->toBe('approved')
        ->and($rental->payment_type)->toBe('deposit')
        ->and((float) $rental->total_amount)->toBe(11075.0)
        ->and((float) $rental->deposit_amount)->toBe(10075.0)
        ->and((float) $rental->change_amount)->toBe(425.0);

    // Paying the content balance later keeps it a Deposit rental.
    $this->actingAs($this->admin)->post("/rentals/{$r->id}/pay-remaining-balance", [
        'amount' => 1000, 'payment_method' => 'cash', 'cash_amount' => 1000,
    ])->assertSessionHasNoErrors();
    expect($rental->fresh()->payment_type)->toBe('deposit')
        ->and($rental->fresh()->deposit_status)->toBe('paid');
});

it('no longer offers Partial Payment to staff on the rental pages', function () {
    foreach (['js/pages/rentals/show.tsx', 'js/pages/rentals/index.tsx'] as $page) {
        expect(file_get_contents(resource_path($page)))
            ->not->toContain('Partial Payment')
            ->not->toContain('Approve with Deposit')
            // Tailwind v4 has no bg-opacity-*: the overlay rendered solid black.
            ->not->toContain('bg-opacity-')
            ->toContain('<ApproveRequestModal');
    }
    expect(file_get_contents(resource_path('js/components/rentals/approve-request-modal.tsx')))
        ->toContain('Rider collects on delivery')
        ->toContain('backdrop-blur-sm');
});

it('gives the rentals list what each request collects, for its Approve summary', function () {
    depositRequest(['cash_amount' => 10500])->assertSessionHasNoErrors();

    $this->actingAs($this->admin)->get('/rentals')->assertInertia(fn (AssertableInertia $page) => $page
        ->component('rentals/index')
        ->where('rentalRequests.0.payment_type', 'deposit')
        ->where('rentalRequests.0.collection.collect', 10075)
        ->where('rentalRequests.0.collection.change', 425)
        ->where('rentalRequests.0.collection.balance_later', 0)
    );
});

it('shows on Track Delivery what was ordered and the cash to pay on delivery', function () {
    $this->customer->update(['name' => $this->user->name]);
    // Deposit, cash: the deposit and delivery fee are paid on arrival, the content later.
    $request = depositOut(0, 3000, 75, 1100);
    $request->update(['status' => 'in_transit', 'quantity' => 2, 'tank_size' => '20,000 mL (20 L)', 'payment_method' => 'cash',
        'fulfillment_method' => 'delivery']);

    $this->actingAs($this->user)->get("/user/rentals/{$request->id}/track")->assertInertia(fn (AssertableInertia $page) => $page
        ->component('user/rentals/track')
        ->where('rental.order.tank_type', 'Medical Oxygen Medium')
        ->where('rental.order.tank_size', '20,000 mL (20 L)')
        ->where('rental.order.quantity', 2)
        ->where('rental.order.unit_price', 550)
        ->where('rental.order.total', 4175)
        ->where('rental.order.pay_on_arrival', 3075)
        ->where('rental.order.balance', 0)
    );

    // Paid by GCash when ordered: nothing to hand over.
    $request->update(['payment_method' => 'gcash']);
    $this->actingAs($this->user)->get("/user/rentals/{$request->id}/track")->assertInertia(fn (AssertableInertia $page) => $page
        ->where('rental.order.pay_on_arrival', 0)
    );
});

it('by Deposit takes the VAT on the delivery fee now, the content VAT covered by the deposit', function () {
    config(['tanks.vat.rate' => 0.12]);
    depositRequest(['cash_amount' => 10500])->assertSessionHasNoErrors();

    // Content 1,000 (VAT 120, covered by the deposit) · deposit 10,000 · delivery 75 (VAT 9, paid now).
    $r = RentalRequest::sole();
    expect($r->vat_amount)->toBe(129.0)
        ->and((float) $r->estimated_total)->toBe(11204.0)
        ->and((float) $r->amount_paid)->toBe(10084.0)
        ->and($r->minimum_release_payment)->toBe(10084.0)
        ->and($r->collection()['balance_later'])->toBe(0.0);

    $this->actingAs($this->admin)->post("/rentals/{$r->id}/approve")->assertSessionHas('success');
    expect((float) Rental::sole()->total_amount)->toBe(11204.0)
        ->and((float) Rental::sole()->deposit_amount)->toBe(10084.0)
        ->and(Rental::sole()->deposit_status)->toBe('paid')
        ->and($r->fresh()->getBillingSummary()['outstanding_balance'])->toBe(0.0);
});

it('shows the price, what was paid and nothing owed on a deposit rental', function () {
    // Like RNT-0057: ₱900 content, ₱7,000 deposit, ₱90 delivery, 12% VAT on content and delivery.
    config(['tanks.vat.rate' => 0.12]);
    $request = RentalRequest::create([
        'customer_id' => $this->customer->id, 'tank_type' => 'Medical Oxygen Medium', 'quantity' => 1,
        'contact_number' => '+639171234567', 'address' => 'a', 'purpose' => 'p', 'status' => 'approved',
        'start_date' => now(), 'end_date' => now()->addDays(30), 'payment_type' => 'deposit', 'payment_method' => 'cash',
        'rental_charge' => 900, 'security_deposit' => 7000, 'delivery_fee' => 90,
        'estimated_total' => 8108.80, 'amount_paid' => 7100.80,
    ]);
    Rental::create([
        'rental_request_id' => $request->id, 'customer_id' => $this->customer->id,
        'start_date' => now(), 'end_date' => now()->addDays(30), 'status' => 'active',
        'total_amount' => 8108.80, 'deposit_amount' => 7100.80, 'payment_type' => 'deposit',
    ]);
    $request = $request->fresh();

    $info = $request->depositInfo();
    expect($info['content'])->toBe(900.0)
        ->and($info['tank_deposit'])->toBe(7000.0)
        ->and($info['vat'])->toBe(118.8)
        ->and($info['total'])->toBe(8108.8)
        ->and($info['paid'])->toBe(7100.8)
        // The deposit covers the rental, so nothing is owed.
        ->and($info['balance'])->toBe(0.0)
        ->and($info['balance_due'])->toBe('settled');

    $receipt = $request->receipt();
    expect($receipt['number'])->toBe('RNT-' . str_pad((string) $request->id, 4, '0', STR_PAD_LEFT))
        ->and($receipt['lines'])->toBe([
            ['Content charge (covered by the deposit)', 900.0], ['Deposit (refundable)', 7000.0],
            ['Delivery fee', 90.0], ['VAT (12%)', 118.8],
        ])
        ->and($receipt['balance'])->toBe(0.0)
        ->and($receipt['source'])->toBe('Online order');

    // The customer and the admin both get the receipt.
    $this->actingAs($this->user)->get("/user/rentals/{$request->id}")
        ->assertInertia(fn (AssertableInertia $page) => $page->where('receipt.balance', 0));
    $this->actingAs($this->admin)->get("/rentals/{$request->id}")
        ->assertInertia(fn (AssertableInertia $page) => $page->where('receipt.total', 8108.8));
});

it('issues a request receipt while a request is still pending', function () {
    $request = RentalRequest::create([
        'customer_id' => $this->customer->id, 'tank_type' => 'Medical Oxygen Medium', 'quantity' => 1,
        'contact_number' => '+639171234567', 'address' => 'a', 'purpose' => 'p', 'status' => 'pending',
        'start_date' => now(), 'end_date' => now()->addDays(30), 'payment_type' => 'full',
        'rental_charge' => 900, 'security_deposit' => 7000, 'delivery_fee' => 90, 'estimated_total' => 8108.80,
    ]);

    expect($request->receipt())
        ->toMatchArray(['title' => 'Request Receipt', 'request_status' => 'Pending review', 'paid' => 0.0, 'total' => 8108.8]);
});
