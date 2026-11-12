<?php

use App\Models\Customer;
use App\Models\RentalRequest;
use App\Models\User;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    $this->travelTo('2026-11-12 02:00:00');
    config(['tanks.vat.rate' => 0.12, 'address.delivery_fees' => ['Bago' => 75]]);
    $this->customer = Customer::create([
        'name' => 'Diego Santos', 'contact_number' => '+639171234567',
        'address' => '12 Rizal St, Bago, General Tinio, Nueva Ecija',
        'house_no' => '12', 'street' => 'Rizal St', 'barangay' => 'Bago',
        'status' => 'active', 'join_date' => now(),
    ]);
    $this->user = User::factory()->create([
        'role' => 'user', 'name' => 'Diego Santos', 'phone' => '+639171234567', 'customer_id' => $this->customer->id,
    ]);
    cylinders('Medical Oxygen Medium', 5);
});

function submitReceiptOrder(array $overrides = [])
{
    return test()->actingAs(test()->user)->from('/user/rentals/create')->post('/user/rentals', array_merge([
        'tank_type' => 'Medical Oxygen Medium', 'tank_fill' => 10000, 'quantity' => 1,
        'start_date' => '2026-11-12', 'end_date' => '2026-11-19',
        'fulfillment_method' => 'delivery', 'recipient_name' => 'Diego Santos', 'contact_number' => '+639171234567',
        'address_source' => 'saved', 'purpose' => 'Medical Use', 'terms_accepted' => true,
        'payment_type' => 'full', 'payment_method' => 'cash', 'amount_paid' => 0,
    ], $overrides));
}

it('redirects a submitted order to its receipt on tracking and keeps the receipt on later visits', function (string $fulfillment) {
    $response = submitReceiptOrder([
        'fulfillment_method' => $fulfillment,
        'preferred_delivery_at' => '2026-11-13T09:00',
        'estimated_total' => 1,
    ])->assertSessionHasNoErrors();
    $order = RentalRequest::sole();
    $response->assertRedirect("/user/rentals/{$order->id}/track")
        ->assertSessionHas('new_request_id', $order->id);

    $this->get("/user/rentals/{$order->id}/track")->assertInertia(fn (Assert $page) => $page
        ->component('user/rentals/track')
        ->where('flash.new_request_id', $order->id)
        ->where('rental.receipt.title', 'Request Receipt')
        ->where('rental.receipt.tracking', $order->tracking_number)
        ->where('rental.receipt.request_status', 'Pending review')
        ->where('rental.receipt.paid', 0)
        ->where('rental.receipt.payment_status', 'Cash due on '.$fulfillment)
        ->where('rental.receipt.payment_due', fn ($value) => (float) $value === (float) $order->amount_paid)
        ->where('rental.receipt.total', fn ($value) => (float) $value === (float) $order->estimated_total));

    $this->get("/user/rentals/{$order->id}/track")->assertInertia(fn (Assert $page) => $page
        ->where('flash.new_request_id', null)
        ->where('rental.receipt.number', $order->receipt()['number']));
    $this->get("/user/rentals/{$order->id}")->assertInertia(fn (Assert $page) => $page
        ->where('receipt.tracking', $order->tracking_number));
    expect($order->rental)->toBeNull()
        ->and($order->receipt()['issued_at'])->toBe('Nov 12, 2026 10:00 AM')
        ->and(round(array_sum(array_column($order->receipt()['lines'], 1)), 2))->toBe((float) $order->estimated_total);
})->with(['delivery', 'pickup']);

it('shows submitted GCash separately from confirmed payment', function () {
    submitReceiptOrder(['payment_method' => 'gcash', 'reference_number' => '8046087137254'])->assertSessionHasNoErrors();
    $order = RentalRequest::sole();
    expect($order->receipt())->toMatchArray([
        'paid' => 0.0, 'payment_due' => 0.0, 'payment_pending' => (float) $order->amount_paid,
        'payment_status' => 'GCash awaiting verification', 'reference' => '8046087137254',
    ]);
    $issuedAt = $order->receipt()['issued_at'];
    $this->travel(1)->day();
    $order->forceFill(['payment_verified_at' => now()])->save();
    expect($order->fresh()->receipt())->toMatchArray([
        'paid' => (float) $order->amount_paid, 'payment_pending' => 0.0,
        'payment_status' => 'Payment confirmed', 'issued_at' => $issuedAt,
    ]);
});

it('keeps cash due until delivery and preserves deposit pricing', function () {
    submitReceiptOrder(['payment_type' => 'deposit', 'deposit_amount' => 5000])->assertSessionHasNoErrors();
    $order = RentalRequest::sole();
    $order->update(['status' => 'approved']);
    expect($order->fresh()->receipt())->toMatchArray([
        'title' => 'Rental Receipt', 'paid' => 0.0, 'balance' => 0.0,
        'payment_due' => (float) $order->amount_paid, 'payment_status' => 'Cash due on delivery',
    ]);
    expect(round(array_sum(array_column($order->receipt()['lines'], 1)), 2))->toBe((float) $order->estimated_total);

    $order->update(['status' => 'delivered', 'pod_delivered_at' => now()]);
    expect($order->fresh()->receipt())->toMatchArray([
        'paid' => (float) $order->amount_paid, 'payment_due' => 0.0, 'balance' => 0.0, 'payment_status' => 'Payment confirmed',
    ]);
});

it('retains a cancelled request receipt without claiming that unverified money was paid', function () {
    submitReceiptOrder(['payment_method' => 'gcash', 'reference_number' => '8046087137254'])->assertSessionHasNoErrors();
    $order = RentalRequest::sole();
    $order->update(['status' => 'canceled']);
    expect($order->fresh()->receipt())->toMatchArray([
        'title' => 'Request Receipt', 'request_status' => 'Cancelled', 'paid' => 0.0,
        'payment_due' => 0.0, 'payment_pending' => 0.0, 'payment_status' => 'No payment confirmed',
    ]);
    $order->forceFill(['payment_rejected_at' => now()])->save();
    expect($order->fresh()->receipt()['payment_status'])->toBe('Payment rejected');
});

it('restricts receipt tracking to the linked customer even when names differ or match another account', function () {
    submitReceiptOrder()->assertSessionHasNoErrors();
    $order = RentalRequest::sole();
    $this->user->update(['name' => 'Diego Updated']);
    $this->actingAs($this->user)->get("/user/rentals/{$order->id}/track")->assertOk();

    $other = User::factory()->create(['role' => 'user', 'name' => 'Diego Santos', 'phone' => '+639181234567']);
    $this->actingAs($other)->get("/user/rentals/{$order->id}/track")->assertForbidden();

    $this->get("/track/{$order->tracking_number}?json=1")->assertOk()->assertJsonMissingPath('order.receipt');
    $this->getJson('/track/lookup?q='.$order->tracking_number)->assertOk()->assertJsonMissingPath('order.receipt');
});

it('does not open a receipt when submission validation fails', function () {
    submitReceiptOrder(['terms_accepted' => false])->assertSessionHasErrors('terms_accepted')->assertSessionMissing('new_request_id');
    expect(RentalRequest::count())->toBe(0);
});
