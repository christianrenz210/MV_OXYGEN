<?php

use App\Models\Activity;
use App\Models\Customer;
use App\Models\Notification;
use App\Models\Rental;
use App\Models\RentalRequest;
use App\Models\User;

/**
 * Staff check the GCash receipt sent with an order before approving it.
 *
 * A pending GCash order waits for that check: confirming it lets the request
 * be approved; rejecting it (the amount or reference does not match, or the
 * receipt looks fake) cancels the request and warns the customer.
 */

beforeEach(function () {
    $this->admin = User::factory()->create(['role' => 'admin']);

    $this->customer = Customer::create([
        'name' => 'Rosa Reyes', 'contact_number' => '+639171234567',
        'address' => 'Bago, General Tinio', 'status' => 'active', 'total_rentals' => 0, 'join_date' => now(),
    ]);
    $this->customerUser = User::factory()->create([
        'name' => 'Rosa Reyes', 'role' => 'user', 'customer_id' => $this->customer->id,
    ]);

    cylinders('Acetylene', 3, 'available', 1100);
});

function gcashOrder(array $overrides = []): RentalRequest
{
    return RentalRequest::create(array_merge([
        'customer_id' => test()->customer->id, 'tank_type' => 'Acetylene', 'quantity' => 1,
        'contact_number' => '+639171234567', 'address' => 'Bago, General Tinio', 'purpose' => 'Welding',
        'status' => 'pending', 'start_date' => now(), 'end_date' => now()->addDays(7),
        'payment_method' => 'gcash', 'payment_type' => 'full', 'amount_paid' => 1100,
        'reference_number' => '1012345678901', 'payment_receipt' => 'media/' . str_repeat('a', 40),
    ], $overrides));
}

it('holds a GCash order back from approval until the payment is confirmed', function () {
    $order = gcashOrder();
    expect($order->payment_review)->toBe('awaiting');

    $this->actingAs($this->admin)->post("/rentals/{$order->id}/approve")->assertSessionHas('error');

    expect($order->fresh()->status)->toBe('pending')
        ->and(Rental::count())->toBe(0);
});

it('approves once staff confirm the payment', function () {
    $order = gcashOrder();

    $this->actingAs($this->admin)->post("/rentals/{$order->id}/payment/confirm")->assertSessionHas('success');

    $order->refresh();
    expect($order->payment_review)->toBe('confirmed')
        ->and($order->payment_verified_at)->not->toBeNull()
        ->and($order->payment_reviewed_by)->toBe($this->admin->id)
        ->and(Activity::where('action', 'payment_confirmed')->where('rental_request_id', $order->id)->exists())->toBeTrue()
        ->and(Notification::where('user_id', $this->customerUser->id)->where('title', 'Payment Confirmed')->exists())->toBeTrue();

    $this->actingAs($this->admin)->post("/rentals/{$order->id}/approve");

    expect($order->fresh()->status)->toBe('approved');
});

it('cancels the request and warns the customer when the payment is rejected', function () {
    $order = gcashOrder();

    $this->actingAs($this->admin)
        ->post("/rentals/{$order->id}/payment/reject", ['reason' => 'The amount on the receipt does not match the order'])
        ->assertSessionHas('success');

    $order->refresh();
    expect($order->status)->toBe('canceled')
        ->and($order->payment_review)->toBe('rejected')
        ->and($order->payment_rejected_reason)->toBe('The amount on the receipt does not match the order')
        ->and($order->payment_reviewed_by)->toBe($this->admin->id)
        ->and(Activity::where('action', 'payment_rejected')->where('rental_request_id', $order->id)->exists())->toBeTrue();

    $warning = Notification::where('user_id', $this->customerUser->id)->sole();
    expect($warning->type)->toBe('error')
        ->and($warning->message)->toContain('not accepted')
        ->and($warning->message)->toContain('fake or edited receipt')
        ->and($warning->link)->toBe("/user/rentals/{$order->id}");

    // A list page left open cannot approve it afterwards.
    $this->actingAs($this->admin)->post("/rentals/{$order->id}/approve")->assertSessionHas('error');
    expect($order->fresh()->status)->toBe('canceled')
        ->and(Rental::count())->toBe(0);
});

it('shows the customer why their request was cancelled', function () {
    $order = gcashOrder();
    $this->actingAs($this->admin)->post("/rentals/{$order->id}/payment/reject", ['reason' => 'The receipt looks edited or fake']);

    $props = $this->actingAs($this->customerUser)->get("/user/rentals/{$order->id}")->viewData('page')['props'];

    // The notice shows the reason beside the receipt that was refused, and
    // what the order said, so the customer can see the mismatch.
    expect($props['rentalRequest']['payment_review'])->toBe('rejected')
        ->and($props['rentalRequest']['payment_rejected_reason'])->toBe('The receipt looks edited or fake')
        ->and($props['rentalRequest']['status'])->toBe('canceled')
        ->and($props['rentalRequest']['payment_receipt'])->toBe($order->payment_receipt)
        ->and((float) $props['rentalRequest']['amount_paid'])->toBe(1100.0)
        ->and($props['rentalRequest']['reference_number'])->toBe('1012345678901');
});

it('needs a reason to reject a payment', function () {
    $order = gcashOrder();

    $this->actingAs($this->admin)->post("/rentals/{$order->id}/payment/reject", ['reason' => ''])->assertSessionHasErrors('reason');

    expect($order->fresh()->status)->toBe('pending');
});

it('reviews a payment only once, and only while the request is pending', function () {
    $order = gcashOrder();
    $this->actingAs($this->admin)->post("/rentals/{$order->id}/payment/confirm");

    // Already confirmed: rejecting now would cancel an order staff accepted.
    $this->actingAs($this->admin)->post("/rentals/{$order->id}/payment/reject", ['reason' => 'x'])->assertSessionHas('error');
    expect($order->fresh()->status)->toBe('pending');

    $approved = gcashOrder(['reference_number' => '1012345678902', 'status' => 'approved']);
    $this->actingAs($this->admin)->post("/rentals/{$approved->id}/payment/reject", ['reason' => 'x'])->assertSessionHas('error');
    expect($approved->fresh()->status)->toBe('approved');
});

it('leaves cash orders and GCash checkout payments out of the check', function () {
    $cash = gcashOrder(['payment_method' => 'cash', 'reference_number' => null, 'payment_receipt' => null, 'cash_amount' => 1100]);
    $checkout = gcashOrder(['reference_number' => 'int_abc', 'payment_receipt' => null, 'payment_intent_id' => 'int_abc', 'paid_at' => now()]);

    expect($cash->payment_review)->toBeNull()
        ->and($checkout->payment_review)->toBe('confirmed');

    $this->actingAs($this->admin)->post("/rentals/{$cash->id}/approve");
    expect($cash->fresh()->status)->toBe('approved');
});

it('asks nothing of rentals already past review', function () {
    // Approved before these checks existed, and rung up at the counter.
    $approved = gcashOrder(['status' => 'approved']);
    $counter = gcashOrder(['reference_number' => '1012345678903', 'status' => 'delivered', 'source' => 'counter', 'paid_at' => now()]);

    expect($approved->payment_review)->toBeNull()
        ->and($counter->payment_review)->toBeNull();

    $props = $this->actingAs($this->customerUser)->get("/user/rentals/{$approved->id}")->viewData('page')['props'];
    expect($props['rentalRequest']['payment_review'])->toBeNull();
});

it('keeps the payment check to staff', function () {
    $order = gcashOrder();

    $this->actingAs($this->customerUser)->post("/rentals/{$order->id}/payment/confirm")->assertForbidden();
    $this->actingAs($this->customerUser)->post("/rentals/{$order->id}/payment/reject", ['reason' => 'x'])->assertForbidden();

    expect($order->fresh()->payment_review)->toBe('awaiting');
});
