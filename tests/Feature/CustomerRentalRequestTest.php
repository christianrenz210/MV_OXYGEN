<?php

use App\Models\Customer;
use App\Models\Rental;
use App\Models\RentalRequest;
use App\Models\User;
use Inertia\Testing\AssertableInertia;

/**
 * Section L — the customer's dashboard and Request a Rental form.
 */

beforeEach(function () {
    // 10:00 in Manila, 3 Oct 2026.
    $this->travelTo('2026-10-03 02:00:00');
    config(['tanks.minimum_deposit' => 1000, 'tanks.rate_basis_days' => 7]);

    $this->user = User::factory()->create(['role' => 'user', 'name' => 'Diego Santos', 'first_name' => 'Diego', 'phone' => '+639171234567']);
    $this->customer = Customer::create([
        'name' => 'Diego Santos',
        'contact_number' => '+639171234567',
        'address' => '12 Rizal St, Bago, General Tinio, Nueva Ecija',
        'house_no' => '12',
        'street' => 'Rizal St',
        'barangay' => 'Bago',
        'status' => 'active',
        'total_rentals' => 0,
        'join_date' => now(),
    ]);
    cylinders('Medical Oxygen Medium', 5, 'available', 1100);
});

function rentalPayload(array $overrides = []): array
{
    return array_merge([
        'tank_type' => 'Medical Oxygen Medium',
        // 10,000 L fits every size, so any tank type can use this payload.
        'tank_fill' => 10000,
        'quantity' => 1,
        'start_date' => '2026-10-03',
        'end_date' => '2026-10-10',
        'fulfillment_method' => 'delivery',
        'recipient_name' => 'Diego Santos',
        'contact_number' => '+639171234567',
        'address_source' => 'saved',
        'purpose' => 'Medical Use',
        'terms_accepted' => true,
        'payment_type' => 'full',
        'payment_method' => 'cash',
        'amount_paid' => 500,
        'cash_amount' => 20000,
    ], $overrides);
}

function submitRental(array $overrides = [])
{
    return test()->actingAs(test()->user)->post('/user/rentals', rentalPayload($overrides));
}

it('shows the dashboard wording, the four KPIs and the last five requests', function () {
    foreach (range(1, 6) as $i) {
        RentalRequest::create([
            'customer_id' => $this->customer->id, 'tank_type' => 'Medical Oxygen Medium', 'quantity' => 1,
            'contact_number' => '+639171234567', 'address' => 'x', 'status' => 'pending',
            'tracking_number' => "MV-TEST000{$i}", 'start_date' => '2026-10-03', 'end_date' => '2026-10-10',
        ]);
    }
    // Out with the customer: one due back in two days, one already late.
    RentalRequest::create(['customer_id' => $this->customer->id, 'tank_type' => 'X', 'quantity' => 1, 'contact_number' => 'x', 'address' => 'x',
        'status' => 'delivered', 'start_date' => '2026-09-28', 'end_date' => '2026-10-05']);
    RentalRequest::create(['customer_id' => $this->customer->id, 'tank_type' => 'X', 'quantity' => 1, 'contact_number' => 'x', 'address' => 'x',
        'status' => 'delivered', 'start_date' => '2026-09-20', 'end_date' => '2026-09-27']);

    $this->actingAs($this->user)->get('/user/dashboard')->assertInertia(fn (AssertableInertia $page) => $page
        ->component('user/dashboard')
        ->where('firstName', 'Diego')
        ->where('stats.pending_requests', 6)
        ->where('stats.due_soon', 1)
        ->where('stats.overdue', 1)
        ->where('stats.due_soon_overdue', 2)
        ->has('stats.active_rentals')
        ->has('stats.completed_rentals')
        ->missing('stats.approved_requests')
        ->has('recentRentals', 5)
    );

    $page = file_get_contents(resource_path('js/pages/user/dashboard.tsx'));
    expect($page)
        ->toContain('Manage your rental requests, active rentals, payments, and returns.')
        ->toContain('Due Soon / Overdue')
        ->toContain('Completed Rentals')
        ->toContain('Request a Rental')
        ->toContain('View My Rentals')
        ->toContain('Recent Rental Activity')
        ->not->toContain('New Request')
        ->not->toContain('View All Rentals');
});

it('fills the form from the profile', function () {
    $this->actingAs($this->user)->get('/user/rentals/create')->assertInertia(fn (AssertableInertia $page) => $page
        ->component('user/rentals/create')
        ->where('profile.name', 'Diego Santos')
        ->where('profile.contact_number', '+639171234567')
        ->where('profile.saved_address', '12, Rizal St, Bago, General Tinio, Nueva Ecija')
        ->where('pricing.security_deposit', 1000)
        ->where('pricing.rate_basis_days', 7)
        ->where('pricing.delivery_fee_minimum', 50)
        ->where('pricing.delivery_fee_maximum', 200)
        ->has('pricing.deposit_contract_rates', 10)
        ->where('tankTypes.0.price', 500)
        ->where('tankTypes.0.deposit', 5000)
        ->where('today', '2026-10-03')
    );
});

it('saves a delivery to the saved address with the server\'s own totals', function () {
    submitRental([
        'landmark' => 'beside the church',
        'alternate_contact_number' => '+639181112222',
        'preferred_delivery_at' => '2026-10-04T09:30',
        // Whatever the page claims is ignored.
        'estimated_total' => 1, 'delivery_fee' => 0, 'priority' => 'urgent', 'request_type' => 'refill',
    ])->assertSessionHas('success');

    $r = RentalRequest::sole();
    expect($r->fulfillment_method)->toBe('delivery')
        ->and($r->address)->toBe('12, Rizal St, Bago, General Tinio, Nueva Ecija (Near: beside the church)')
        ->and($r->landmark)->toBe('beside the church')
        ->and($r->alternate_contact_number)->toBe('+639181112222')
        ->and($r->preferred_delivery_at->toDateTimeString())->toBe('2026-10-04 01:30:00') // 09:30 Manila
        ->and($r->start_date->toDateString())->toBe('2026-10-03')
        ->and($r->end_date->toDateString())->toBe('2026-10-10')
        ->and((float) $r->rental_charge)->toBe(500.0)
        ->and((float) $r->security_deposit)->toBe(5000.0)
        ->and((float) $r->delivery_fee)->toBe(50.0)
        ->and((float) $r->estimated_total)->toBe(5550.0)
        ->and((float) $r->amount_paid)->toBe(5550.0)
        ->and($r->priority)->toBe('normal')
        ->and($r->request_type)->toBe('rental')
        ->and($r->terms_accepted_at)->not->toBeNull();
});

it('takes another address when chosen', function () {
    submitRental(['address_source' => 'other', 'address' => '5, Mabini St, Pias, General Tinio, Nueva Ecija'])->assertSessionHas('success');

    expect(RentalRequest::sole()->address)->toBe('5, Mabini St, Pias, General Tinio, Nueva Ecija');

    submitRental(['address_source' => 'other', 'address' => ''])->assertSessionHasErrors('address');
});

it('needs no address and charges no delivery fee for Store Pickup', function () {
    submitRental(['fulfillment_method' => 'pickup', 'address_source' => null, 'landmark' => 'ignored', 'preferred_delivery_at' => '2026-10-05T09:00'])->assertSessionHas('success');

    $r = RentalRequest::sole();
    expect($r->fulfillment_method)->toBe('pickup')
        ->and($r->address)->toBe('Pickup at Store')
        ->and($r->landmark)->toBeNull()
        ->and((float) $r->delivery_fee)->toBe(0.0)
        ->and((float) $r->estimated_total)->toBe(5500.0);
});

it('refuses a saved address when the profile has none', function () {
    $this->customer->update(['address' => 'Pickup', 'house_no' => null, 'street' => null, 'barangay' => null]);

    submitRental()->assertSessionHasErrors('address_source');
    expect(RentalRequest::count())->toBe(0);
});

it('needs a default address on the profile before any rental, pickup or another address included', function (string $address) {
    $this->customer->update(['address' => $address, 'house_no' => null, 'street' => null, 'barangay' => null]);

    submitRental(['address_source' => 'other', 'address' => '5, Mabini St, Pias, General Tinio, Nueva Ecija'])
        ->assertSessionHasErrors(['address_source' => 'Set your default address in Settings before requesting a rental.']);
    submitRental(['fulfillment_method' => 'pickup', 'address_source' => null, 'preferred_delivery_at' => '2026-10-05T09:00'])
        ->assertSessionHasErrors('address_source');
    expect(RentalRequest::count())->toBe(0);
})->with(['Pickup', \App\Models\Customer::TEST_ADDRESS_PLACEHOLDER]);

it('charges gas content once per cylinder regardless of rental duration', function (string $endDate) {
    submitRental(['end_date' => $endDate, 'quantity' => 2])->assertSessionHas('success');

    // Two fills at ₱500 each; keeping the cylinders longer does not buy more gas.
    $r = RentalRequest::sole();
    expect((float) $r->rental_charge)->toBe(1000.0)
        ->and((float) $r->security_deposit)->toBe(10000.0)
        ->and((float) $r->delivery_fee)->toBe(100.0)
        ->and((float) $r->estimated_total)->toBe(11100.0);
})->with(['2026-10-10', '2026-10-13', '2026-11-03']);

it('checks the rental period', function () {
    submitRental(['start_date' => '2026-10-02'])->assertSessionHasErrors(['start_date' => 'The start date cannot be in the past.']);
    submitRental(['end_date' => '2026-10-03'])->assertSessionHasErrors('end_date');
    submitRental(['preferred_delivery_at' => '2026-10-02T09:00', 'start_date' => '2026-10-05', 'end_date' => '2026-10-12'])
        ->assertSessionHasErrors('preferred_delivery_at');

    expect(RentalRequest::count())->toBe(0);
});

it('needs the terms acknowledged', function () {
    submitRental(['terms_accepted' => false])->assertSessionHasErrors('terms_accepted');
    expect(RentalRequest::count())->toBe(0);
});

it('takes the amount to pay from the server and needs the cash to cover it', function () {
    // Full Payment: content ₱500 + deposit ₱5,000 + delivery ₱50, whatever the page sends.
    submitRental(['payment_type' => 'full', 'amount_paid' => 99999, 'cash_amount' => 5549.99])->assertSessionHasErrors('cash_amount');
    expect(RentalRequest::count())->toBe(0);

    submitRental(['payment_type' => 'full', 'amount_paid' => 1, 'cash_amount' => 6000])->assertSessionHas('success');
    $r = RentalRequest::sole();
    expect((float) $r->amount_paid)->toBe(5550.0)
        ->and((float) $r->cash_amount)->toBe(6000.0)
        ->and($r->getBillingSummary()['outstanding_balance'])->toBe(0.0)
        ->and($r->getBillingSummary()['payment_status'])->toBe('fully_paid');
});

it('reads content and deposit prices from the tank type in the database', function () {
    \App\Models\TankType::where('name', 'Medical Oxygen Medium')->update(['content_price' => 650, 'deposit_price' => 4500]);

    submitRental(['fulfillment_method' => 'pickup', 'address_source' => null, 'preferred_delivery_at' => '2026-10-05T09:00'])->assertSessionHas('success');

    $r = RentalRequest::sole();
    expect((float) $r->rental_charge)->toBe(650.0)
        ->and((float) $r->security_deposit)->toBe(4500.0)
        ->and((float) $r->estimated_total)->toBe(5150.0);
});

/** A real 1×1 PNG: UploadedFile::fake()->image() needs GD, which CI may lack. */
function receiptPng(): \Illuminate\Http\UploadedFile
{
    $path = tempnam(sys_get_temp_dir(), 'receipt');
    file_put_contents($path, base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='));

    return new \Illuminate\Http\UploadedFile($path, 'gcash.png', 'image/png', null, true);
}

it('keeps the GCash receipt with the order and shows it to staff', function () {
    submitRental([
        'payment_method' => 'gcash',
        'cash_amount' => null,
        'reference_number' => '8046087137254',
        'payment_receipt' => receiptPng(),
    ])->assertSessionHas('success');

    $r = RentalRequest::sole();
    expect($r->reference_number)->toBe('8046087137254');
    expect($r->payment_receipt)->toStartWith('media/');
    expect(\App\Models\StoredImage::forPath($r->payment_receipt))->not->toBeNull();

    $admin = User::factory()->create(['role' => 'admin']);
    $this->actingAs($admin)->get("/rentals/{$r->id}")->assertInertia(fn ($page) => $page
        ->where('rentalRequest.reference_number', '8046087137254')
        ->where('rentalRequest.payment_receipt', $r->payment_receipt)
        ->where('billing.amount_paid', 5550)
    );
});

it('does not keep a receipt on a cash order', function () {
    submitRental(['payment_receipt' => receiptPng()])->assertSessionHas('success');

    expect(RentalRequest::sole()->payment_receipt)->toBeNull();
});

it('still refuses more tanks than are on the shelf', function () {
    submitRental(['quantity' => 6])->assertSessionHasErrors('quantity');
});

it('bills the quoted total on approval and in the billing summary', function () {
    submitRental()->assertSessionHas('success');
    $r = RentalRequest::sole();
    expect($r->getBillingSummary()['total_amount'])->toBe(5550.0);

    $admin = User::factory()->create(['role' => 'admin']);
    $this->actingAs($admin)->post("/rentals/{$r->id}/approve");

    expect((float) Rental::sole()->total_amount)->toBe(5550.0);
});

it('bills older requests exactly as before', function () {
    $old = RentalRequest::create([
        'customer_id' => $this->customer->id, 'tank_type' => 'Medical Oxygen Medium', 'quantity' => 2,
        'contact_number' => 'x', 'address' => 'x', 'status' => 'pending', 'amount_paid' => 0,
    ]);

    expect($old->getBillingSummary()['total_amount'])->toBe(2200.0);
});

it('edits a pending request with the same rules and a fresh quote', function () {
    submitRental()->assertSessionHas('success');
    $r = RentalRequest::sole();

    $this->actingAs($this->user)->put("/user/rentals/{$r->id}", rentalPayload([
        'fulfillment_method' => 'delivery', 'address_source' => 'current', 'landmark' => 'near the plaza',
        'end_date' => '2026-10-17', 'quantity' => 2,
    ]))->assertRedirect("/user/rentals/{$r->id}");

    $r->refresh();
    // The old landmark is replaced, not stacked.
    expect($r->address)->toBe('12, Rizal St, Bago, General Tinio, Nueva Ecija (Near: near the plaza)')
        ->and($r->quantity)->toBe(2)
        ->and((float) $r->rental_charge)->toBe(1000.0)
        ->and((float) $r->security_deposit)->toBe(10000.0)
        ->and((float) $r->delivery_fee)->toBe(100.0)
        ->and((float) $r->estimated_total)->toBe(11100.0);

    // New sign-ups cannot use "current"; it only exists when editing.
    submitRental(['address_source' => 'current'])->assertSessionHasErrors('address_source');
});

it('uses the new wording on the form', function () {
    $form = file_get_contents(resource_path('js/components/rentals/rental-request-form.tsx'));

    expect($form)
        ->toContain('Submit Rental Request')
        ->toContain('Fulfillment Method')
        ->toContain('Store Pickup')
        ->toContain('Recipient is different from account holder')
        ->toContain('Use Saved Address')
        ->toContain('Use Another Address')
        ->toContain('Preferred Delivery Date / Time')
        ->toContain('Security Deposit')
        ->toContain('Estimated Total')
        ->toContain('I acknowledge the safety guidelines')
        ->not->toContain('Priority Level')
        ->not->toContain('Request Type')
        ->not->toContain('Pickup Type');

    // The customer's menu is user-sidebar.tsx; app-sidebar.tsx is the admin's
    // and no longer carries a copy of it.
    expect(file_get_contents(resource_path('js/components/user-sidebar.tsx')))
        ->toContain("title: 'Request a Rental'")
        ->not->toContain("title: 'New Request'");
    expect(file_get_contents(resource_path('js/components/app-sidebar.tsx')))
        ->not->toContain("title: 'New Request'");
});

it('will not take a GCash request without a reference read off the receipt', function () {
    // "No reference number found": the receipt read gave nothing, so nothing goes in.
    foreach ([null, ''] as $missing) {
        submitRental(['payment_method' => 'gcash', 'cash_amount' => null, 'reference_number' => $missing])
            ->assertSessionHasErrors('reference_number');
    }
    expect(RentalRequest::count())->toBe(0);

    // And the Submit button stays off until there is one, terms ticked or not.
    expect(file_get_contents(resource_path('js/components/rentals/rental-request-form.tsx')))
        ->toContain("const gcashUnverified = !editing && form.payment_method === 'gcash' && !form.reference_number;")
        ->toContain('|| notEnoughStock || !tank || gcashUnverified}')
        ->toContain('Upload a GCash receipt that shows the reference number before you can submit.');
});

it('takes a deposit by GCash', function () {
    // Partial Payment gave way to Deposit; see DepositPaymentTest.
    submitRental([
        'payment_method' => 'gcash', 'payment_type' => 'deposit', 'deposit_amount' => 3000, 'amount_paid' => 0,
        'cash_amount' => null, 'reference_number' => '1012345678909',
    ])->assertSessionHasNoErrors();

    // Deposit ₱5,000 and delivery ₱50 now; the ₱500 content is the balance.
    $r = RentalRequest::sole();
    expect($r->payment_method)->toBe('gcash')
        ->and($r->payment_type)->toBe('deposit')
        ->and((float) $r->security_deposit)->toBe(5000.0)
        ->and((float) $r->rental_charge)->toBe(500.0)
        ->and((float) $r->estimated_total)->toBe(5550.0)
        ->and((float) $r->amount_paid)->toBe(5050.0)
        ->and($r->getBillingSummary()['outstanding_balance'])->toBe(500.0)
        ->and($r->getBillingSummary()['payment_status'])->toBe('partially_paid');
});

it('charges the barangay\'s delivery fee where one is set, else 10%', function () {
    config(['address.delivery_fees' => ['Bago' => 75]]);

    submitRental(['address_source' => 'other', 'address' => 'Rizal St, Bago, General Tinio, Nueva Ecija', 'barangay' => 'Bago'])
        ->assertSessionHasNoErrors();
    expect((float) RentalRequest::latest('id')->first()->delivery_fee)->toBe(75.0);

    submitRental(['address_source' => 'other', 'address' => 'Mabini St, Pias, General Tinio, Nueva Ecija', 'barangay' => 'Pias'])
        ->assertSessionHasNoErrors();
    $r = RentalRequest::latest('id')->first();
    expect((float) $r->delivery_fee)->toBe(round((float) $r->rental_charge * 0.10, 2));
});

it('bounds delivery fees for rental and deposit payments', function (float $rate, ?float $flatFee, string $paymentType, float $expectedFee) {
    // Exercise arbitrary rates for types outside the owner's fixed price list.
    config(['tanks.deposit_contract_rates' => []]);
    \App\Models\TankType::where('name', 'Medical Oxygen Medium')->update(['rental_rate' => $rate]);
    config(['address.delivery_fees' => $flatFee === null ? [] : ['Bago' => $flatFee]]);

    submitRental(['payment_type' => $paymentType, 'deposit_amount' => 3000, 'delivery_fee' => 1])
        ->assertSessionHasNoErrors();

    // Unlisted types: the rate, plus the entered deposit (Deposit) or the minimum deposit (Full).
    $deposit = $paymentType === 'deposit' ? 3000.0 : 1000.0;
    $r = RentalRequest::sole();
    expect((float) $r->delivery_fee)->toBe($expectedFee)
        ->and((float) $r->estimated_total)->toBe($rate + $deposit + $expectedFee)
        ->and((float) $r->amount_paid)->toBe($paymentType === 'deposit' ? $deposit + $expectedFee : $rate + $deposit + $expectedFee);
})->with([
    'below minimum' => [100.0, null, 'full', 50.0],
    'at minimum' => [500.0, null, 'full', 50.0],
    'at maximum' => [2000.0, null, 'full', 200.0],
    'above maximum' => [3000.0, null, 'full', 200.0],
    'flat below minimum' => [1100.0, 25.0, 'full', 50.0],
    'flat above maximum' => [1100.0, 250.0, 'full', 200.0],
    'deposit minimum' => [100.0, null, 'deposit', 50.0],
    'deposit maximum' => [3000.0, null, 'deposit', 200.0],
]);

it('keeps the default address from Settings by barangay and street', function () {
    $this->actingAs($this->user)->post('/user/settings/profile', [
        'name' => $this->user->name, 'barangay' => 'Pias', 'street' => 'Luna Street', 'house_no' => 'Blk 7',
    ])->assertSessionHasNoErrors();

    expect($this->customer->fresh()->street)->toBe('Luna Street')
        ->and($this->customer->fresh()->barangay)->toBe('Pias');

    $this->actingAs($this->user)->post('/user/settings/profile', ['name' => $this->user->name, 'street' => 'Luna Street'])
        ->assertSessionHasErrors('barangay');
});

it('charges the owner content price once per cylinder for every tank type', function (string $type, float $deposit, float $content, string $paymentType) {
    if ($type !== 'Medical Oxygen Medium') {
        // Deliberately different from the owner's prices: inventory cannot override the quote.
        cylinders($type, 2, 'available', 123);
    }
    // Both types are charged content, deposit and delivery; Deposit leaves the content as the balance.
    $rental = $content * 2;
    $security = $deposit * 2;
    $delivery = min(200.0, max(50.0, round($content * 2 * 0.1, 2)));
    $total = $rental + $security + $delivery;
    $due = $paymentType === 'deposit' ? $security + $delivery : $total;

    submitRental([
        'tank_type' => $type, 'quantity' => 2, 'end_date' => '2026-10-17',
        'payment_type' => $paymentType, 'deposit_amount' => 1,
        'amount_paid' => $total, 'cash_amount' => $total,
        'rental_charge' => 1, 'security_deposit' => 1, 'estimated_total' => 1,
    ])->assertSessionHasNoErrors();

    $r = RentalRequest::sole();
    expect((float) $r->rental_charge)->toBe($rental)
        ->and((float) $r->security_deposit)->toBe($security)
        ->and((float) $r->delivery_fee)->toBe($delivery)
        ->and((float) $r->estimated_total)->toBe($total)
        ->and((float) $r->amount_paid)->toBe($due)
        ->and($r->getBillingSummary()['outstanding_balance'])->toBe($total - $due);
})->with([
    ['Medical Oxygen Big', 7000.0, 600.0],
    ['Flask Type Standard', 3500.0, 1540.0],
    ['Medical Oxygen Medium', 5000.0, 500.0],
    ['Flask Type Small', 3000.0, 350.0],
    ['Industrial Oxygen', 7000.0, 570.0],
    ['Acetylene', 7000.0, 1700.0],
    ['Argon Big', 7000.0, 2000.0],
    ['Argon Small', 4000.0, 1100.0],
    ['Nitro Big', 7000.0, 900.0],
    ['Nitro Small', 4000.0, 700.0],
])->with(['deposit', 'full']);

it('recalculates the fixed deposit when a pending request changes quantity', function () {
    submitRental(['payment_type' => 'deposit', 'deposit_amount' => 1])->assertSessionHasNoErrors();
    $r = RentalRequest::sole();

    $this->actingAs($this->user)->put("/user/rentals/{$r->id}", rentalPayload(['quantity' => 2]))
        ->assertSessionHasNoErrors();

    expect((float) $r->fresh()->security_deposit)->toBe(10000.0)
        ->and((float) $r->fresh()->estimated_total)->toBe(11100.0);
});

it('takes payment amounts and quantities as plain numbers only', function () {
    // "5e3" is numeric to PHP; it is not an amount anyone types on a receipt.
    foreach (['5e3', '1e+5', '+6000', '-1', '6,000', '123456789012'] as $bad) {
        submitRental(['cash_amount' => $bad])->assertSessionHasErrors('cash_amount');
    }
    submitRental(['quantity' => '50000000000000000000'])->assertSessionHasErrors('quantity');
    submitRental(['quantity' => 1000])->assertSessionHasErrors('quantity');
    expect(RentalRequest::count())->toBe(0);

    submitRental(['cash_amount' => '6000.50'])->assertSessionHasNoErrors();
    expect((float) RentalRequest::sole()->cash_amount)->toBe(6000.5);

    // Every number field in the browser is guarded by one listener.
    expect(file_get_contents(resource_path('js/app.tsx')))->toContain('guardNumberInputs();');
});

it('asks a Store Pickup for its pickup schedule, within the rental and while the store is open', function () {
    $pickup = ['fulfillment_method' => 'pickup', 'address_source' => null];

    submitRental($pickup)->assertSessionHasErrors(['preferred_delivery_at' => 'Choose when you will pick up the tank at the store.']);
    // 4 Oct 2026 is a Sunday; 7:30 AM and 5:30 PM are outside store hours.
    foreach (['2026-10-04T10:00', '2026-10-05T07:30', '2026-10-05T17:30'] as $closed) {
        submitRental($pickup + ['preferred_delivery_at' => $closed])
            ->assertSessionHasErrors(['preferred_delivery_at' => 'The store is open Monday to Saturday, 8:00 AM to 5:00 PM. Pick a time within those hours.']);
    }
    // The rental runs 3 to 10 Oct.
    submitRental($pickup + ['preferred_delivery_at' => '2026-10-12T09:00'])
        ->assertSessionHasErrors(['preferred_delivery_at' => 'Pick a pickup date within your rental period.']);
    expect(RentalRequest::count())->toBe(0);

    submitRental($pickup + ['preferred_delivery_at' => '2026-10-06T14:30'])->assertSessionHas('success');
    $r = RentalRequest::sole();
    expect($r->fulfillment_method)->toBe('pickup')
        ->and($r->preferred_delivery_at->timezone('Asia/Manila')->format('Y-m-d H:i'))->toBe('2026-10-06 14:30');

    // Staff see it on the request as its pickup schedule.
    expect(file_get_contents(resource_path('js/pages/rentals/show.tsx')))->toContain("'Pickup schedule'");
    expect(file_get_contents(resource_path('js/components/rentals/rental-request-form.tsx')))->toContain('title="Pickup Schedule"');
});

it('refuses a mashed house no. or address on Request a Rental', function () {
    submitRental(['address_source' => 'other', 'address' => 'wksnsskksa, Camia-A, Rio Chico, General Tinio, Nueva Ecija',
        'barangay' => 'Rio Chico', 'street' => 'Camia-A', 'house_no' => 'wksnsskksa'])->assertSessionHasErrors(['house_no', 'address']);
    submitRental(['address_source' => 'other', 'address' => '12, Camia-A, Rio Chico, General Tinio, Nueva Ecija',
        'barangay' => 'Rio Chico', 'street' => 'Camia-A', 'house_no' => '12'])->assertSessionHasNoErrors();
});

it('adds 12% VAT on the content and delivery fee, not the refundable deposit', function () {
    config(['tanks.vat.rate' => 0.12]);
    submitRental()->assertSessionHas('success');

    // Content 500 + deposit 5,000 + delivery 50, then VAT: 60 + 6.
    $r = RentalRequest::sole();
    expect((float) $r->rental_charge)->toBe(500.0)
        ->and((float) $r->security_deposit)->toBe(5000.0)
        ->and((float) $r->delivery_fee)->toBe(50.0)
        ->and($r->vat_amount)->toBe(66.0)
        ->and((float) $r->estimated_total)->toBe(5616.0)
        ->and((float) $r->amount_paid)->toBe(5616.0)
        ->and($r->minimum_release_payment)->toBe(5616.0);

    $this->actingAs($this->user)->get('/user/rentals/create')->assertInertia(fn (AssertableInertia $page) => $page
        ->where('pricing.vat.rate', 0.12)->where('pricing.vat.on_deposit', false));
});

it('taxes the deposit too when VAT on deposit is turned on', function () {
    config(['tanks.vat.rate' => 0.12, 'tanks.vat.on_deposit' => true]);
    submitRental()->assertSessionHas('success');

    // VAT: 60 (content) + 600 (deposit) + 6 (delivery).
    expect(RentalRequest::sole()->vat_amount)->toBe(666.0)
        ->and((float) RentalRequest::sole()->estimated_total)->toBe(6216.0);
});

it('reads no VAT on a request made before VAT', function () {
    submitRental()->assertSessionHas('success');
    expect(RentalRequest::sole()->vat_amount)->toBe(0.0);
});

it('takes Cash on Delivery without asking how much cash will be handed over', function () {
    $payload = rentalPayload();
    unset($payload['cash_amount']);
    $this->actingAs($this->user)->post('/user/rentals', $payload)->assertSessionHasNoErrors()->assertSessionHas('success');

    $r = RentalRequest::sole();
    expect($r->payment_method)->toBe('cash')
        ->and($r->cash_amount)->toBeNull()
        ->and($r->collection()['collect'])->toBe((float) $r->amount_paid)
        ->and($r->collection()['change'])->toBe(0.0);
});

it('lists only delivered requests in History, ten to a page, filtered by request date', function () {
    $request = fn (string $status, string $day) => RentalRequest::create([
        'customer_id' => $this->customer->id, 'tank_type' => 'Medical Oxygen Medium', 'quantity' => 1,
        'contact_number' => '+639171234567', 'address' => 'x', 'status' => $status,
        'start_date' => '2026-10-03', 'end_date' => '2026-10-10',
    ])->forceFill(['created_at' => $day])->save();

    foreach (range(1, 11) as $i) {
        $request($i % 2 ? 'delivered' : 'completed', '2026-09-' . str_pad((string) $i, 2, '0', STR_PAD_LEFT));
    }
    // Not delivered yet: not history.
    foreach (['pending', 'approved', 'preparing', 'in_transit', 'rejected', 'canceled'] as $status) {
        $request($status, '2026-09-05');
    }

    $this->actingAs($this->user)->get('/user/history')->assertInertia(fn (AssertableInertia $page) => $page
        ->component('user/history')
        ->has('history.data', 10)
        ->where('history.total', 11)
        ->where('history.data.0.status', 'delivered')
    );
    $this->actingAs($this->user)->get('/user/history?page=2')->assertInertia(fn (AssertableInertia $page) => $page->has('history.data', 1));

    $this->actingAs($this->user)->get('/user/history?from=2026-09-03&to=2026-09-05')->assertInertia(fn (AssertableInertia $page) => $page
        ->where('history.total', 3)
        ->where('filters', ['from' => '2026-09-03', 'to' => '2026-09-05'])
    );
});
