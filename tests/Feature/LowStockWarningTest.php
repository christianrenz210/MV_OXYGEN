<?php

use App\Models\Tank;
use App\Models\User;

it('shares the low stock tanks with admin pages', function () {
    config(['tanks.low_stock_threshold' => 10]);

    Tank::create(['tank_type' => 'Argon Small', 'quantity' => 2, 'price' => 100, 'status' => 'available']);
    Tank::create(['tank_type' => 'Acetylene', 'quantity' => 50, 'price' => 100, 'status' => 'available']);

    $admin = User::factory()->create(['role' => 'admin']);

    $props = $this->actingAs($admin)->get('/dashboard')->viewData('page')['props'];

    expect($props['lowStock']['threshold'])->toBe(10)
        ->and($props['lowStock']['count'])->toBe(1)
        ->and(collect($props['lowStock']['tanks'])->pluck('tank_type'))
            ->toContain('Argon Small')
            ->not->toContain('Acetylene');
});

it('reports nothing when every tank is well stocked', function () {
    config(['tanks.low_stock_threshold' => 10]);

    Tank::create(['tank_type' => 'Acetylene', 'quantity' => 80, 'price' => 100, 'status' => 'available']);

    $admin = User::factory()->create(['role' => 'admin']);
    $props = $this->actingAs($admin)->get('/dashboard')->viewData('page')['props'];

    // The header renders nothing at zero, so the warning stays an exception.
    expect($props['lowStock']['count'])->toBe(0);
});

it('does not expose stock levels to customers', function () {
    config(['tanks.low_stock_threshold' => 10]);

    Tank::create(['tank_type' => 'Argon Small', 'quantity' => 1, 'price' => 100, 'status' => 'available']);

    $customer = User::factory()->create(['role' => 'customer']);
    $props = $this->actingAs($customer)->get('/user/dashboard')->viewData('page')['props'];

    expect($props['lowStock']['count'])->toBe(0)
        ->and($props['lowStock']['tanks'])->toBeEmpty();
});

it('sums quantity per tank type rather than per row', function () {
    config(['tanks.low_stock_threshold' => 10]);

    // Two rows of the same type, 6 cylinders in total — above the threshold
    // together, below it individually.
    Tank::create(['tank_type' => 'Nitro', 'quantity' => 6, 'price' => 100, 'status' => 'available']);
    Tank::create(['tank_type' => 'Nitro', 'quantity' => 6, 'price' => 100, 'status' => 'available']);

    $admin = User::factory()->create(['role' => 'admin']);
    $props = $this->actingAs($admin)->get('/dashboard')->viewData('page')['props'];

    expect($props['lowStock']['count'])->toBe(0);
});

it('gives cashiers the low stock data the header and modal both read', function () {
    config(['tanks.low_stock_threshold' => 10]);

    Tank::create(['tank_type' => 'Oxygen Small', 'quantity' => 3, 'price' => 100, 'status' => 'available']);
    Tank::create(['tank_type' => 'Oxygen Large', 'quantity' => 40, 'price' => 100, 'status' => 'available']);

    $cashier = User::factory()->create(['role' => 'cashier']);

    $props = $this->actingAs($cashier)->get('/dashboard')->viewData('page')['props'];

    // The modal is driven by the same shared prop as the header icon, so one
    // source of truth covers both.
    expect($props['lowStock']['count'])->toBe(1)
        ->and(collect($props['lowStock']['tanks'])->pluck('tank_type'))
        ->toContain('Oxygen Small')
        ->not->toContain('Oxygen Large');
});

it('reports out-of-stock types, which the modal flags differently', function () {
    config(['tanks.low_stock_threshold' => 10]);

    Tank::create(['tank_type' => 'Empty Type', 'quantity' => 0, 'price' => 100, 'status' => 'available']);

    $admin = User::factory()->create(['role' => 'admin']);
    $props = $this->actingAs($admin)->get('/dashboard')->viewData('page')['props'];

    $row = collect($props['lowStock']['tanks'])->firstWhere('tank_type', 'Empty Type');

    expect($row)->not->toBeNull()
        ->and($row['quantity'])->toBe(0);
});
