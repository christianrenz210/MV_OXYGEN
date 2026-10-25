<?php

use App\Models\User;

test('guests are redirected to the login page', function () {
    $this->get('/dashboard')->assertRedirect('/login');
});

test('staff can visit the admin dashboard', function () {
    $this->actingAs(User::factory()->create(['role' => 'admin']));

    $this->get('/dashboard')->assertOk();
});

test('customers are sent to their own dashboard', function () {
    $this->actingAs(User::factory()->create());

    $this->get('/dashboard')->assertRedirect('/user/dashboard');
});
test('rental revenue counts paid rentals still out, by day, week and month, as Reports does', function () {
    $this->travelTo('2026-10-25 04:00:00');
    $customer = \App\Models\Customer::create(['name' => 'Diego Santos', 'contact_number' => '+639171234567', 'address' => 'Bago', 'status' => 'active', 'join_date' => now()]);

    // Paid and out on delivery today, not returned: there is no Sale yet.
    $request = \App\Models\RentalRequest::create([
        'customer_id' => $customer->id, 'tank_type' => 'Medical Oxygen', 'quantity' => 1, 'contact_number' => '+639171234567',
        'address' => 'Bago', 'status' => 'delivered', 'start_date' => today(), 'end_date' => today()->addDays(7), 'amount_paid' => 1100,
    ]);
    \App\Models\Rental::create([
        'rental_request_id' => $request->id, 'customer_id' => $customer->id, 'start_date' => today(), 'end_date' => today()->addDays(7),
        'status' => 'active', 'total_amount' => 1100, 'deposit_amount' => 1100, 'deposit_status' => 'paid',
    ]);
    // A walk-in sale at the counter 20 days ago: outside the week, inside the 8 weeks.
    $admin = User::factory()->create(['role' => 'admin']);
    $sale = \App\Models\Sale::create([
        'user_id' => $admin->id, 'customer_name' => 'Walk-in', 'payment_method' => 'cash', 'payment_type' => 'full', 'total_amount' => 500, 'amount_paid' => 500,
        'payment_status' => 'fully_paid', 'items' => json_encode([['tank_type' => 'Argon Small', 'quantity' => 1, 'price' => 500]]),
    ]);
    $sale->forceFill(['created_at' => now()->subDays(20)])->save();

    $series = $this->actingAs($admin)->get('/dashboard')->viewData('page')['props']['revenueSeries'];
    $total = fn (string $period) => array_sum(array_column($series[$period], 'amount'));

    expect($series['daily'])->toHaveCount(7)
        ->and($series['weekly'])->toHaveCount(8)
        ->and($series['monthly'])->toHaveCount(12)
        ->and($total('daily'))->toEqual(1100)
        ->and(end($series['daily'])['amount'])->toEqual(1100)
        ->and($total('weekly'))->toEqual(1600)
        ->and($total('monthly'))->toEqual(1600);
});

test('the analytics period switch reloads only its own props, in place', function () {
    $admin = User::factory()->create(['role' => 'admin']);
    $version = $this->actingAs($admin)->get('/dashboard')->viewData('page')['version'];

    $response = $this->actingAs($admin)->get('/dashboard?period=weekly', [
        'X-Inertia' => 'true',
        'X-Inertia-Version' => $version,
        'X-Inertia-Partial-Component' => 'dashboard',
        'X-Inertia-Partial-Data' => 'rentalStats,statsPeriod,salesChartData,transactionsChartData,rentalRequestsChartData',
    ]);

    $props = $response->assertOk()->json('props');
    expect($props['statsPeriod'])->toBe('weekly')
        ->and($props['salesChartData'])->toHaveCount(7)
        ->and($props)->not->toHaveKey('revenueSeries')
        ->and($props)->not->toHaveKey('upcomingReturns');

    expect(file_get_contents(resource_path('js/pages/dashboard.tsx')))
        ->toContain("only: ['rentalStats', 'statsPeriod', 'salesChartData', 'transactionsChartData', 'rentalRequestsChartData']")
        ->toContain('preserveScroll: true');
});
