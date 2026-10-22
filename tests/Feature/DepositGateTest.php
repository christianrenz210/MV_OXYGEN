<?php

use App\Models\Customer;
use App\Models\Rental;
use App\Models\RentalRequest;
use App\Models\User;

beforeEach(function () {
    $this->admin = User::factory()->create(['role' => 'admin']);
    config(['tanks.minimum_deposit' => 1000]);
});

/** A request sitting at 'preparing', with a rental carrying the given deposit. */
function requestReadyToDispatch(float $deposit): RentalRequest
{
    $customer = Customer::create([
        'first_name' => 'Deposit', 'last_name' => 'Gate',
        'contact_number' => '+639171234567', 'municipality' => 'Gapan',
        'status' => 'active', 'total_rentals' => 0, 'join_date' => now(),
    ]);

    $rentalRequest = RentalRequest::create([
        'customer_id' => $customer->id, 'tank_type' => 'Acetylene', 'quantity' => 1,
        'contact_number' => '+639171234567', 'address' => 'a', 'purpose' => 'p',
        'status' => 'preparing', 'start_date' => now(), 'end_date' => now()->addDays(7),
    ]);

    Rental::create([
        'rental_request_id' => $rentalRequest->id,
        'customer_id' => $customer->id,
        'tank_type' => 'Acetylene',
        'quantity' => 1,
        'start_date' => now(),
        'end_date' => now()->addDays(7),
        'status' => 'active',
        'deposit_amount' => $deposit,
        'deposit_status' => $deposit > 0 ? 'partial_paid' : 'pending',
    ]);

    return $rentalRequest->fresh();
}

it('refuses to dispatch a tank when no deposit has been taken', function () {
    $rentalRequest = requestReadyToDispatch(0);

    $this->actingAs($this->admin)->post("/rentals/{$rentalRequest->id}/dispatch");

    // The tank must not leave, so the status stays put.
    expect($rentalRequest->fresh()->status)->toBe('preparing');
});

it('refuses to dispatch when the deposit is under the minimum', function () {
    $rentalRequest = requestReadyToDispatch(400);

    $this->actingAs($this->admin)->post("/rentals/{$rentalRequest->id}/dispatch");

    expect($rentalRequest->fresh()->status)->toBe('preparing');
});

it('dispatches once the deposit reaches the minimum', function () {
    $rentalRequest = requestReadyToDispatch(1000);

    $this->actingAs($this->admin)->post("/rentals/{$rentalRequest->id}/dispatch");

    expect($rentalRequest->fresh()->status)->toBe('in_transit');
});

it('uses the contract total rather than a security deposit before dispatch', function (float $paid, string $status) {
    $rentalRequest = requestReadyToDispatch($paid);
    $rentalRequest->update(['payment_type' => 'full', 'rental_charge' => 600, 'security_deposit' => 0, 'delivery_fee' => 60, 'estimated_total' => 660]);

    $this->actingAs($this->admin)->post("/rentals/{$rentalRequest->id}/dispatch");

    expect($rentalRequest->fresh()->status)->toBe($status);
})->with([[660.0, 'in_transit'], [659.0, 'preparing']]);

it('releases without a deposit when no minimum is configured', function () {
    // Businesses that do not take a deposit should not be blocked by this.
    config(['tanks.minimum_deposit' => 0]);

    $rentalRequest = requestReadyToDispatch(0);

    $this->actingAs($this->admin)->post("/rentals/{$rentalRequest->id}/dispatch");

    expect($rentalRequest->fresh()->status)->toBe('in_transit');
});

it('requires the quoted deposit rather than the old minimum before dispatch', function () {
    $rentalRequest = requestReadyToDispatch(1000);
    $rentalRequest->update(['payment_type' => 'deposit', 'rental_charge' => 0, 'security_deposit' => 10000, 'delivery_fee' => 75, 'estimated_total' => 10075]);
    $this->actingAs($this->admin)->post("/rentals/{$rentalRequest->id}/dispatch");
    expect($rentalRequest->fresh()->status)->toBe('preparing');

    $rentalRequest->rental->update(['deposit_amount' => 10075]);
    $this->actingAs($this->admin)->post("/rentals/{$rentalRequest->id}/dispatch");
    expect($rentalRequest->fresh()->status)->toBe('in_transit');
});
