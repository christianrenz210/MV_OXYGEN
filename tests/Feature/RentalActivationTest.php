<?php

use App\Models\Customer;
use App\Models\Notification;
use App\Models\Rental;
use App\Models\RentalRequest;
use App\Models\User;
use Inertia\Testing\AssertableInertia;

beforeEach(function () {
    $this->travelTo('2026-10-23 02:00:00');
    $this->customer = Customer::create(['name' => 'Diego Santos', 'contact_number' => '+639171234567',
        'address' => '12 Rizal St, Bago', 'status' => 'active', 'join_date' => now()]);
    $this->user = User::factory()->create(['role' => 'user', 'name' => 'Diego Santos', 'phone' => '+639171234567', 'customer_id' => $this->customer->id]);
    $this->admin = User::factory()->create(['role' => 'admin']);
    // Approval reserves cylinders from stock.
    $this->tanks = cylinders('Medical Oxygen Medium', 2, 'available', 999);
    $this->tanks->first()->type->update(['content_price' => 625.50, 'deposit_price' => 4800]);
    $this->order = RentalRequest::create(['customer_id' => $this->customer->id, 'tank_type' => 'Medical Oxygen Medium',
        'tank_size' => '20 L', 'quantity' => 2, 'status' => 'pending',
        'contact_number' => '+639171234567', 'address' => '12 Rizal St, Bago', 'fulfillment_method' => 'delivery',
        'start_date' => '2026-10-23', 'end_date' => '2026-11-23',
        'payment_type' => 'full', 'payment_method' => 'cash', 'amount_paid' => 2000]);
});

function activationRefill(int $rentalId, array $overrides = []): array
{
    return array_merge(['rental_id' => $rentalId, 'tank_id' => test()->order->tanks()->orderBy('tanks.id')->get()->last()->id,
        'request_type' => 'refill', 'fulfillment_method' => 'pickup', 'recipient_name' => 'Diego Santos',
        'contact_number' => '+639171234567', 'purpose' => 'Medical Use', 'payment_method' => 'cash',
        'amount_paid' => 625.50, 'terms_accepted' => true], $overrides);
}

it('keeps the rental and its tank apart: active from approval, tank status moving on its own', function (string $status, string $rental, ?string $delivery) {
    $this->order->update(['status' => $status]);

    expect($this->order->fresh()->rental_status)->toBe($rental)
        ->and($this->order->fresh()->delivery_status)->toBe($delivery);
})->with([
    'pending' => ['pending', 'pending', null],
    'approved' => ['approved', 'active', 'waiting'],
    'preparing' => ['preparing', 'active', 'preparing'],
    'out for delivery' => ['in_transit', 'active', 'out_for_delivery'],
    'delivered' => ['delivered', 'active', 'delivered'],
    'returned' => ['completed', 'ended', 'delivered'],
    'declined' => ['rejected', 'rejected', null],
    'cancelled' => ['canceled', 'canceled', null],
]);

it('makes the rental active on approval and tells the customer', function () {
    $this->actingAs($this->admin)->post("/rentals/{$this->order->id}/approve")->assertSessionHas('success');

    expect(Rental::sole()->status)->toBe('active')
        ->and($this->order->fresh()->rental_status)->toBe('active')
        ->and($this->order->fresh()->delivery_status)->toBe('waiting')
        ->and(Notification::where('user_id', $this->user->id)->where('title', 'Rental Approved')->value('message'))
        ->toContain('now active');

    $this->actingAs($this->user)->get('/user/rentals')->assertInertia(fn (AssertableInertia $page) => $page
        ->where('rentalRequests.0.rental_status', 'active')
        ->where('rentalRequests.0.delivery_status', 'waiting')
        ->where('rentalRequests.0.rental.id', Rental::sole()->id));
});

it('holds refills until the tank is delivered, on the page and on the server', function () {
    $this->actingAs($this->admin)->post("/rentals/{$this->order->id}/approve")->assertSessionHas('success');
    $rental = Rental::sole();

    foreach (['approved' => 'waiting', 'preparing' => 'preparing', 'in_transit' => 'out_for_delivery'] as $status => $delivery) {
        $this->order->update(['status' => $status]);

        $this->actingAs($this->user)->get('/user/refills')->assertInertia(fn (AssertableInertia $page) => $page
            ->has('activeTanks', 0)
            ->has('waitingRentals', 1)
            ->where('waitingRentals.0.rental_id', $rental->id)
            ->where('waitingRentals.0.delivery_status', $delivery));

        $this->actingAs($this->user)->post('/user/refills', activationRefill($rental->id))
            ->assertSessionHasErrors(['tank_id' => 'Refill available once your tank is delivered.']);
    }
    expect(RentalRequest::count())->toBe(1);

    // As the rider's delivery does: the tanks are out with the customer.
    $this->order->update(['status' => 'delivered', 'pod_delivered_at' => now()]);
    $this->order->tanks->each->update(['status' => 'rented']);

    $this->actingAs($this->user)->get("/user/refills?rental={$rental->id}")->assertInertia(fn (AssertableInertia $page) => $page
        ->has('activeTanks', 2)
        ->has('waitingRentals', 0)
        ->where('selectedRental', $rental->id));

    $this->actingAs($this->user)->post('/user/refills', activationRefill($rental->id))->assertSessionHasNoErrors();
    expect(RentalRequest::where('source_rental_id', $rental->id)->count())->toBe(1);
});
