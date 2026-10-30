<?php

use App\Models\Customer;
use App\Models\RentalRequest;
use App\Models\User;
use Inertia\Testing\AssertableInertia;

/**
 * Older accounts have no customer_id. Their requests were filed under the
 * customer of the same name, so My Rentals and Refills find that customer
 * and link it for good, even when the profile phone differs from the one
 * on the customer record. Anything ambiguous stays closed.
 */

beforeEach(function () {
    $this->user = User::factory()->create(['role' => 'user', 'name' => 'Christian Renz Ledesma', 'phone' => '+639923353460']);
    $this->customer = Customer::create([
        'name' => 'Christian Renz Ledesma', 'contact_number' => '991-445-8507',
        'address' => '048 Rizal St, Poblacion West, General Tinio, Nueva Ecija', 'status' => 'active', 'join_date' => now(),
    ]);
    $this->request = RentalRequest::create([
        'customer_id' => $this->customer->id, 'request_type' => 'rental', 'tank_type' => 'Medical Oxygen Medium', 'quantity' => 1,
        'start_date' => '2026-10-30', 'end_date' => '2026-11-06', 'contact_number' => '+639914458507',
        'address' => $this->customer->address, 'status' => 'in_transit',
    ]);
});

function myRentals()
{
    return test()->actingAs(test()->user)->get('/user/rentals');
}

it('finds an unlinked account its rentals by name and links it', function () {
    myRentals()->assertInertia(fn (AssertableInertia $page) => $page
        ->component('user/rentals/index')
        ->where('rentalRequests.0.id', $this->request->id));

    expect($this->user->fresh()->customer_id)->toBe($this->customer->id);
});

it('matches the phone whatever its format when two customers share the name', function () {
    $this->user->update(['phone' => '+639914458507']);
    Customer::create(['name' => 'Christian Renz Ledesma', 'contact_number' => '+639170000000', 'address' => 'Elsewhere', 'status' => 'active', 'join_date' => now()]);

    myRentals()->assertInertia(fn (AssertableInertia $page) => $page->where('rentalRequests.0.id', $this->request->id));
    expect($this->user->fresh()->customer_id)->toBe($this->customer->id);
});

it('stays closed when another account has the same name', function () {
    User::factory()->create(['role' => 'user', 'name' => 'Christian Renz Ledesma', 'phone' => '+639180000000']);

    myRentals()->assertInertia(fn (AssertableInertia $page) => $page->has('rentalRequests', 0));
    expect($this->user->fresh()->customer_id)->toBeNull();
});

it('stays closed when two customers share the name and neither phone matches', function () {
    Customer::create(['name' => 'Christian Renz Ledesma', 'contact_number' => '+639170000000', 'address' => 'Elsewhere', 'status' => 'active', 'join_date' => now()]);

    myRentals()->assertInertia(fn (AssertableInertia $page) => $page->has('rentalRequests', 0));
    expect($this->user->fresh()->customer_id)->toBeNull();
});

it('never takes a customer another account is linked to', function () {
    User::factory()->create(['role' => 'user', 'name' => 'C. Ledesma', 'customer_id' => $this->customer->id]);

    myRentals()->assertInertia(fn (AssertableInertia $page) => $page->has('rentalRequests', 0));
    expect($this->user->fresh()->customer_id)->toBeNull();
});

it('lets a linked account open its rental and track it', function () {
    myRentals();

    $this->actingAs($this->user)->get("/user/rentals/{$this->request->id}")->assertOk();
});
