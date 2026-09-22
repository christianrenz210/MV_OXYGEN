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
        'first_name' => 'Archive', 'last_name' => 'Via Edit',
        'contact_number' => '+639171234567',
        'municipality' => 'General Tinio',
        'status' => 'archived',
        'status_reason' => 'Customer Request',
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

it('composes the full name from the four name fields', function () {
    $customer = Customer::create([
        'first_name' => 'Juan', 'middle_name' => 'Santos', 'last_name' => 'Dela Cruz',
        'suffix' => 'Jr.', 'contact_number' => '+639171234567', 'municipality' => 'Gapan',
        'status' => 'active', 'total_rentals' => 0, 'join_date' => now(),
    ]);

    // customers.name is what users are matched on, so it has to stay composed.
    expect($customer->name)->toBe('Juan Santos Dela Cruz Jr.');
});

it('composes the address from the structured fields', function () {
    $customer = Customer::create([
        'first_name' => 'Ana', 'last_name' => 'Reyes',
        'house_no' => 'Blk 4 Lot 12', 'street' => 'Rizal St.', 'barangay' => 'Concepcion',
        'municipality' => 'General Tinio', 'province' => 'Nueva Ecija',
        'contact_number' => '+639171234567', 'status' => 'active',
        'total_rentals' => 0, 'join_date' => now(),
    ]);

    expect($customer->address)->toBe('Blk 4 Lot 12 Rizal St., Concepcion, General Tinio, Nueva Ecija');
});

it('creates a walk-in record without an email or password', function () {
    $this->actingAs($this->admin)->post('/customer', [
        'account_source' => 'walk_in',
        'first_name' => 'Walk', 'last_name' => 'Inn',
        'contact_number' => '+639171234567',
        'municipality' => 'Gapan',
        'status' => 'active',
    ])->assertSessionHasNoErrors();

    $customer = Customer::where('name', 'Walk Inn')->first();

    expect($customer)->not->toBeNull()
        ->and($customer->account_source)->toBe('walk_in')
        // A walk-in has no login of its own.
        ->and(User::where('name', 'Walk Inn')->exists())->toBeFalse();
});

it('still demands an email and password for an online account', function () {
    $this->actingAs($this->admin)->post('/customer', [
        'account_source' => 'online',
        'first_name' => 'Online', 'last_name' => 'Only',
        'contact_number' => '+639171234567',
        'municipality' => 'Gapan',
        'status' => 'active',
    ])->assertSessionHasErrors(['email', 'password']);
});

it('refuses a status change that carries no reason', function () {
    $customer = Customer::create([
        'first_name' => 'No', 'last_name' => 'Reason', 'contact_number' => '+639171234567',
        'municipality' => 'Gapan', 'status' => 'active', 'total_rentals' => 0, 'join_date' => now(),
    ]);

    $this->actingAs($this->admin)->put("/customer/{$customer->id}", [
        'first_name' => 'No', 'last_name' => 'Reason',
        'contact_number' => '+639171234567',
        'municipality' => 'Gapan',
        'status' => 'inactive',
    ])->assertSessionHasErrors('status_reason');

    expect(Customer::find($customer->id)->status)->toBe('active');
});

it('lets an edit through untouched when the status is not changing', function () {
    $customer = Customer::create([
        'first_name' => 'Same', 'last_name' => 'Status', 'contact_number' => '+639171234567',
        'municipality' => 'Gapan', 'status' => 'active', 'total_rentals' => 0, 'join_date' => now(),
    ]);

    $this->actingAs($this->admin)->put("/customer/{$customer->id}", [
        'first_name' => 'Same', 'last_name' => 'Status',
        'contact_number' => '+639177654321',
        'municipality' => 'Gapan',
        'status' => 'active',
    ])->assertSessionHasNoErrors();

    expect(Customer::find($customer->id)->contact_number)->toBe('+639177654321');
});

it('refuses to archive without a reason', function () {
    $customer = Customer::create([
        'first_name' => 'Archive', 'last_name' => 'Noreason', 'contact_number' => '+639171234567',
        'municipality' => 'Gapan', 'status' => 'active', 'total_rentals' => 0, 'join_date' => now(),
    ]);

    $this->actingAs($this->admin)
        ->post("/customer/{$customer->id}/archive", [])
        ->assertSessionHasErrors('reason');

    expect(Customer::find($customer->id)->status)->toBe('active');
});

it('stores the reason an account was taken out of service and clears it on restore', function () {
    $customer = Customer::create([
        'first_name' => 'Reason', 'last_name' => 'Stored', 'contact_number' => '+639171234567',
        'municipality' => 'Gapan', 'status' => 'active', 'total_rentals' => 0, 'join_date' => now(),
    ]);

    $this->actingAs($this->admin)->post("/customer/{$customer->id}/archive", ['reason' => 'Policy Violation']);
    expect(Customer::find($customer->id)->status_reason)->toBe('Policy Violation');

    $this->actingAs($this->admin)->post("/customer/{$customer->id}/restore");
    expect(Customer::find($customer->id)->status_reason)->toBeNull();
});

it('filters the directory by account source', function () {
    Customer::create([
        'first_name' => 'Web', 'last_name' => 'Signup', 'account_source' => 'online',
        'contact_number' => '+639171234567', 'municipality' => 'Gapan',
        'status' => 'active', 'total_rentals' => 0, 'join_date' => now(),
    ]);
    Customer::create([
        'first_name' => 'Counter', 'last_name' => 'Record', 'account_source' => 'walk_in',
        'contact_number' => '+639171234567', 'municipality' => 'Gapan',
        'status' => 'active', 'total_rentals' => 0, 'join_date' => now(),
    ]);

    $props = $this->actingAs($this->admin)->get('/customer?source=walk_in')->viewData('page')['props'];
    $names = collect($props['customers']['data'])->pluck('name');

    expect($names)->toContain('Counter Record')->not->toContain('Web Signup');
});

it('blocks a rename that collides with another customer', function () {
    Customer::create([
        'first_name' => 'Taken', 'last_name' => 'Name', 'contact_number' => '+639171234567',
        'municipality' => 'Gapan', 'status' => 'active', 'total_rentals' => 0, 'join_date' => now(),
    ]);
    $other = Customer::create([
        'first_name' => 'Other', 'last_name' => 'Person', 'contact_number' => '+639171234567',
        'municipality' => 'Gapan', 'status' => 'active', 'total_rentals' => 0, 'join_date' => now(),
    ]);

    $this->actingAs($this->admin)->put("/customer/{$other->id}", [
        'first_name' => 'Taken', 'last_name' => 'Name',
        'contact_number' => '+639171234567',
        'municipality' => 'Gapan',
        'status' => 'active',
    ])->assertSessionHasErrors('last_name');
});
