<?php

use App\Models\Activity;
use App\Models\Customer;
use App\Models\RentalRequest;
use App\Models\User;

beforeEach(function () {
    $this->admin = User::factory()->create(['role' => 'admin']);
});

it('counts every real rental status, not just approved', function () {
    $customer = Customer::create([
        'name' => 'Count Test', 'contact_number' => '+639171234567',
        'address' => 'x', 'status' => 'active', 'total_rentals' => 0, 'join_date' => now(),
    ]);

    foreach (['approved', 'preparing', 'in_transit', 'delivered', 'completed', 'pending', 'rejected'] as $status) {
        RentalRequest::create([
            'customer_id' => $customer->id, 'tank_type' => 'Acetylene', 'quantity' => 1,
            'contact_number' => '+639171234567', 'address' => 'test address', 'purpose' => 'test',
            'status' => $status, 'start_date' => now(), 'end_date' => now()->addDays(7),
        ]);
    }

    $props = $this->actingAs($this->admin)->get('/customer')->viewData('page')['props'];
    $row = collect($props['customers']['data'])->firstWhere('name', 'Count Test');

    // 5 real rentals; pending and rejected are not rentals.
    expect($row['total_rentals'])->toBe(5);
});

it('finds a customer by the email on their linked account', function () {
    $customer = Customer::create([
        'name' => 'Email Search', 'contact_number' => '+639171234567',
        'address' => 'x', 'status' => 'active', 'total_rentals' => 0, 'join_date' => now(),
    ]);
    User::factory()->create(['name' => 'Email Search', 'email' => 'findme@example.com', 'customer_id' => $customer->id]);

    $props = $this->actingAs($this->admin)->get('/customer?search=findme@example.com')->viewData('page')['props'];

    expect(collect($props['customers']['data'])->pluck('name'))->toContain('Email Search');
});

it('refuses to permanently delete a customer that has rental history', function () {
    $customer = Customer::create([
        'name' => 'Has History', 'contact_number' => '+639171234567',
        'address' => 'x', 'status' => 'archived', 'total_rentals' => 0, 'join_date' => now(),
    ]);
    RentalRequest::create([
        'customer_id' => $customer->id, 'tank_type' => 'Acetylene', 'quantity' => 1,
            'contact_number' => '+639171234567', 'address' => 'test address', 'purpose' => 'test',
        'status' => 'completed', 'start_date' => now(), 'end_date' => now()->addDays(7),
    ]);

    $this->actingAs($this->admin)->delete("/customer/{$customer->id}")->assertSessionHasErrors('error');

    expect(Customer::find($customer->id))->not->toBeNull();
});

it('records who archived a customer and why', function () {
    $customer = Customer::create([
        'name' => 'Audit Me', 'contact_number' => '+639171234567',
        'address' => 'x', 'status' => 'active', 'total_rentals' => 0, 'join_date' => now(),
    ]);

    $this->actingAs($this->admin)->post("/customer/{$customer->id}/archive", ['reason' => 'Duplicate Account']);

    $entry = Activity::where('customer_id', $customer->id)->where('action', 'customer_status_changed')->first();

    expect($entry)->not->toBeNull()
        ->and($entry->description)->toContain('from active to archived')
        ->and($entry->description)->toContain('Duplicate Account')
        ->and($entry->user_id)->toBe($this->admin->id);
});

it('opens the customer detail page instead of 500ing', function () {
    $customer = Customer::create([
        'name' => 'Detail Page', 'contact_number' => '+639171234567',
        'address' => 'x', 'status' => 'active', 'total_rentals' => 0, 'join_date' => now(),
    ]);

    $response = $this->actingAs($this->admin)->get("/customer/{$customer->id}");

    $response->assertOk();
    expect($response->viewData('page')['component'])->toBe('customer/show');
});

it('accepts archived from the edit dialog', function () {
    $customer = Customer::create([
        'name' => 'Archive Via Edit', 'contact_number' => '+639171234567',
        'address' => 'somewhere', 'status' => 'active', 'total_rentals' => 0, 'join_date' => now(),
    ]);

    $this->actingAs($this->admin)->put("/customer/{$customer->id}", [
        'name' => 'Archive Via Edit',
        'contact_number' => '+639171234567',
        'address' => 'somewhere',
        'status' => 'archived',
    ])->assertSessionHasNoErrors();

    expect(Customer::find($customer->id)->status)->toBe('archived');
});

/** Helper: a customer with one rental in the given state. */
function customerWithRental(string $name, string $status, ?string $endDate = null): Customer
{
    $customer = Customer::create([
        'name' => $name, 'contact_number' => '+639171234567',
        'address' => 'x', 'status' => 'active', 'total_rentals' => 0, 'join_date' => now(),
    ]);

    RentalRequest::create([
        'customer_id' => $customer->id, 'tank_type' => 'Acetylene', 'quantity' => 1,
        'contact_number' => '+639171234567', 'address' => 'a', 'purpose' => 'p',
        'status' => $status, 'start_date' => now()->subDays(10),
        'end_date' => $endDate ?? now()->addDays(7),
    ]);

    return $customer;
}

it('filters the directory by rental status', function () {
    customerWithRental('Has Active', 'approved');
    customerWithRental('Is Overdue', 'approved', now()->subDays(3)->toDateString());
    customerWithRental('All Done', 'completed');

    $names = fn (string $q) => collect(
        $this->actingAs($this->admin)->get("/customer?rental={$q}")->viewData('page')['props']['customers']['data']
    )->pluck('name');

    expect($names('active'))->toContain('Has Active')->toContain('Is Overdue')->not->toContain('All Done');
    expect($names('overdue'))->toContain('Is Overdue')->not->toContain('Has Active');
    expect($names('none'))->toContain('All Done')->not->toContain('Has Active');
});

it('applies the status filter on the first click', function () {
    Customer::create([
        'name' => 'Inactive One', 'contact_number' => '+639171234567',
        'address' => 'x', 'status' => 'inactive', 'total_rentals' => 0, 'join_date' => now(),
    ]);
    Customer::create([
        'name' => 'Active One', 'contact_number' => '+639171234567',
        'address' => 'x', 'status' => 'active', 'total_rentals' => 0, 'join_date' => now(),
    ]);

    $props = $this->actingAs($this->admin)->get('/customer?status=inactive')->viewData('page')['props'];

    expect(collect($props['customers']['data'])->pluck('name'))
        ->toContain('Inactive One')
        ->not->toContain('Active One');
});

it('reports the archived count and a directory-wide rental total', function () {
    Customer::create([
        'name' => 'Archived One', 'contact_number' => '+639171234567',
        'address' => 'x', 'status' => 'archived', 'total_rentals' => 0, 'join_date' => now(),
    ]);
    customerWithRental('With Rental', 'delivered');

    $stats = $this->actingAs($this->admin)->get('/customer')->viewData('page')['props']['stats'];

    expect($stats['archived'])->toBe(1)
        ->and($stats['total_rentals'])->toBe(1);
});
