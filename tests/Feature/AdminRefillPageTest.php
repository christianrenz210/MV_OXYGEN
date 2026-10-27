<?php

use App\Models\Customer;
use App\Models\Rental;
use App\Models\RentalRequest;
use App\Models\User;
use Inertia\Testing\AssertableInertia;

beforeEach(function () {
    $this->customer = Customer::create(['name' => 'Diego Santos', 'contact_number' => '+639171234567',
        'address' => '12 Rizal St, Bago', 'status' => 'active', 'join_date' => now()]);
    $this->tank = cylinders('Medical Oxygen Medium', 1, 'rented', 999)->first();
    $original = RentalRequest::create(['customer_id' => $this->customer->id, 'tank_type' => 'Medical Oxygen Medium',
        'quantity' => 1, 'status' => 'delivered', 'assigned_tank_id' => $this->tank->tank_id, 'tracking_number' => 'MV-ORIGINAL01',
        'contact_number' => '+639171234567', 'address' => '12 Rizal St, Bago', 'fulfillment_method' => 'delivery',
        'start_date' => '2026-10-20', 'end_date' => '2026-10-30']);
    $rental = Rental::create(['customer_id' => $this->customer->id, 'rental_request_id' => $original->id,
        'tank_id' => $this->tank->tank_id, 'status' => 'active', 'start_date' => '2026-10-20', 'end_date' => '2026-10-30']);
    $this->refill = RentalRequest::create(['customer_id' => $this->customer->id, 'source_rental_id' => $rental->id,
        'request_type' => 'refill', 'tank_type' => 'Medical Oxygen Medium', 'quantity' => 1, 'status' => 'pending',
        'assigned_tank_id' => $this->tank->tank_id, 'tracking_number' => 'MV-REFILL0001', 'fulfillment_method' => 'pickup',
        'address' => 'Pickup at Store', 'contact_number' => '+639171234567', 'rental_charge' => 625.50, 'security_deposit' => 0,
        'estimated_total' => 625.50, 'amount_paid' => 625.50, 'payment_type' => 'full', 'payment_method' => 'cash', 'cash_amount' => 700]);
    $this->admin = User::factory()->create(['role' => 'admin']);
});

it('lists only customer refill requests for staff', function () {
    $this->actingAs($this->admin)->get('/refills')->assertInertia(fn (AssertableInertia $page) => $page
        ->component('refills/index')->has('refills', 1)
        ->where('refills.0.tracking_number', 'MV-REFILL0001')
        ->where('refills.0.customer', 'Diego Santos')
        ->where('refills.0.source_tracking_number', 'MV-ORIGINAL01')
        ->where('refills.0.total', 625.5));
});

it('shows one refill with its tank, rental and what to collect', function () {
    $this->actingAs($this->admin)->get("/refills/{$this->refill->id}")->assertInertia(fn (AssertableInertia $page) => $page
        ->component('refills/show')
        ->where('refill.id', $this->refill->id)
        ->where('tank.tank_id', $this->tank->tank_id)
        ->where('sourceRental.tracking_number', 'MV-ORIGINAL01')
        ->where('collection.collect', 625.5)
        ->where('collection.change', 74.5));
});

it('does not open a normal rental as a refill', function () {
    $rental = RentalRequest::where('tracking_number', 'MV-ORIGINAL01')->first();
    $this->actingAs($this->admin)->get("/refills/{$rental->id}")->assertNotFound();
});

it('keeps customers out', function () {
    $user = User::factory()->create(['role' => 'user', 'customer_id' => $this->customer->id]);
    $this->actingAs($user)->get('/refills')->assertForbidden();
});
