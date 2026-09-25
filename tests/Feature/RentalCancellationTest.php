<?php

use App\Models\Activity;
use App\Models\Customer;
use App\Models\RentalRequest;
use App\Models\User;

/**
 * The panelists asked us to define whether a cancellation happens before the
 * tank is released or during the rental.
 *
 * The answer is "always before release", and these tests are what make that
 * an enforced rule rather than a happy accident: cancelling is refused from
 * every status where a tank could be out, and the activity log records which
 * side of release each cancellation fell on.
 */

beforeEach(function () {
    $this->admin = User::factory()->create(['role' => 'admin', 'name' => 'Ana Reyes']);
    config(['tanks.cancellation_reasons' => ['Customer unreachable', 'Other']]);
});

function cancellationCustomer(string $name = 'Mario Cruz'): Customer
{
    [$first, $last] = explode(' ', $name, 2);

    return Customer::create([
        'first_name' => $first,
        'last_name' => $last,
        'contact_number' => '+639171234567',
        'municipality' => 'Gapan',
        'status' => 'active',
        'total_rentals' => 0,
        'join_date' => now(),
    ]);
}

function requestAtStatus(string $status, ?Customer $customer = null): RentalRequest
{
    $customer ??= cancellationCustomer();

    return RentalRequest::create([
        'customer_id' => $customer->id,
        'tank_type' => 'Medical Oxygen',
        'quantity' => 1,
        'contact_number' => '+639171234567',
        'address' => '12 Tinio St',
        'purpose' => 'Home use',
        'status' => $status,
        'start_date' => now(),
        'end_date' => now()->addDays(7),
    ]);
}

it('cancels a pending request and records that it happened before release', function () {
    $rentalRequest = requestAtStatus('pending');

    $this->actingAs($this->admin)
        ->post("/rentals/{$rentalRequest->id}/cancel", ['reason' => 'Customer unreachable']);

    expect($rentalRequest->fresh()->status)->toBe('canceled');

    $activity = Activity::where('rental_request_id', $rentalRequest->id)
        ->where('action', 'rental_canceled')
        ->first();

    expect($activity)->not->toBeNull();
    expect($activity->description)->toContain('before release');
});

it('records who cancelled, the status it was cancelled from and why', function () {
    $rentalRequest = requestAtStatus('pending');

    $this->actingAs($this->admin)
        ->post("/rentals/{$rentalRequest->id}/cancel", ['reason' => 'Customer unreachable']);

    $activity = Activity::where('rental_request_id', $rentalRequest->id)->first();

    expect($activity->user_id)->toBe($this->admin->id);
    expect($activity->description)->toContain('Ana Reyes');
    expect($activity->description)->toContain('while it was pending');
    expect($activity->description)->toContain('Customer unreachable');
});

it('requires a reason', function () {
    $rentalRequest = requestAtStatus('pending');

    $this->actingAs($this->admin)
        ->post("/rentals/{$rentalRequest->id}/cancel", [])
        ->assertSessionHasErrors('reason');

    // The request must survive a rejected submission untouched.
    expect($rentalRequest->fresh()->status)->toBe('pending');
});

/**
 * This is the assertion that makes "always before release" true rather than
 * merely true today. 'approved' and 'preparing' are included because a tank is
 * reserved at approval; 'in_transit' and 'delivered' because it has physically
 * gone out.
 */
it('refuses to cancel once a request has left the pending queue', function (string $status) {
    $rentalRequest = requestAtStatus($status);

    $this->actingAs($this->admin)
        ->post("/rentals/{$rentalRequest->id}/cancel", ['reason' => 'Customer unreachable']);

    expect($rentalRequest->fresh()->status)->toBe($status);
    expect(Activity::where('rental_request_id', $rentalRequest->id)->count())->toBe(0);
})->with(['approved', 'preparing', 'in_transit', 'delivered', 'completed']);

it('classifies a released status as during rental, should the rule ever loosen', function () {
    // The controller never reaches this today, but the definition the log and
    // the labels share must answer correctly for both sides of release.
    expect(RentalRequest::cancellationStage('pending'))->toBe('before release');
    expect(RentalRequest::cancellationStage('approved'))->toBe('before release');
    expect(RentalRequest::cancellationStage('preparing'))->toBe('before release');
    expect(RentalRequest::cancellationStage('in_transit'))->toBe('during rental');
    expect(RentalRequest::cancellationStage('delivered'))->toBe('during rental');
});

it('does not let a customer reach the staff cancel route', function () {
    $rentalRequest = requestAtStatus('pending');
    $customerUser = User::factory()->create(['role' => 'customer']);

    $this->actingAs($customerUser)
        ->post("/rentals/{$rentalRequest->id}/cancel", ['reason' => 'Customer unreachable'])
        ->assertForbidden();

    expect($rentalRequest->fresh()->status)->toBe('pending');
});

it('does not let a customer cancel another customer\'s request', function () {
    $owner = cancellationCustomer('Mario Cruz');
    $rentalRequest = requestAtStatus('pending', $owner);

    // A signed-in customer who is not the owner of this request.
    $intruder = cancellationCustomer('Rosa Lim');
    $intruderUser = User::factory()->create(['role' => 'customer', 'name' => $intruder->name]);

    $this->actingAs($intruderUser)
        ->post("/user/rentals/{$rentalRequest->id}/cancel")
        ->assertForbidden();

    expect($rentalRequest->fresh()->status)->toBe('pending');
});

it('lets a customer cancel their own pending request and logs it', function () {
    $customer = cancellationCustomer('Mario Cruz');
    $rentalRequest = requestAtStatus('pending', $customer);
    $customerUser = User::factory()->create(['role' => 'customer', 'name' => $customer->name]);

    $this->actingAs($customerUser)->post("/user/rentals/{$rentalRequest->id}/cancel");

    expect($rentalRequest->fresh()->status)->toBe('canceled');

    $activity = Activity::where('rental_request_id', $rentalRequest->id)
        ->where('action', 'rental_canceled')
        ->first();

    expect($activity)->not->toBeNull();
    expect($activity->description)->toContain('before release');
});

it('refuses a customer cancelling their own request after approval', function () {
    $customer = cancellationCustomer('Mario Cruz');
    $rentalRequest = requestAtStatus('approved', $customer);
    $customerUser = User::factory()->create(['role' => 'customer', 'name' => $customer->name]);

    $this->actingAs($customerUser)->post("/user/rentals/{$rentalRequest->id}/cancel");

    expect($rentalRequest->fresh()->status)->toBe('approved');
});
