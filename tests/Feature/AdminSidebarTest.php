<?php

use App\Models\Customer;
use App\Models\RentalRequest;
use App\Models\User;

/**
 * The admin sidebar shows, beside Rentals, how many rental requests wait for
 * review: the same count as the dashboard's "Pending Rental Requests".
 */

it('gives the admin sidebar the number of requests waiting for review', function () {
    $customer = Customer::create([
        'name' => 'Badge Test', 'contact_number' => '+639171234567',
        'address' => 'x', 'status' => 'active', 'total_rentals' => 0, 'join_date' => now(),
    ]);

    foreach (['pending', 'pending', 'approved', 'rejected', 'completed'] as $status) {
        RentalRequest::create([
            'customer_id' => $customer->id, 'tank_type' => 'Acetylene', 'quantity' => 1,
            'contact_number' => '+639171234567', 'address' => 'test address', 'purpose' => 'test',
            'status' => $status, 'start_date' => now(), 'end_date' => now()->addDays(7),
        ]);
    }

    $admin = User::factory()->create(['role' => 'admin']);
    $props = $this->actingAs($admin)->get('/dashboard')->viewData('page')['props'];

    expect($props['navCounts'])->toBe(['pendingRentals' => 2])
        ->and($props['operationsKpis']['pendingRequests'])->toBe(2);
});

it('counts nothing for a customer', function () {
    $user = User::factory()->create(['role' => 'user']);
    $props = $this->actingAs($user)->get('/user/dashboard')->viewData('page')['props'];

    expect($props['navCounts'])->toBeNull();
});
