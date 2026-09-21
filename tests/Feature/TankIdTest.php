<?php

use App\Models\Tank;

it('does not reuse a tank id after an earlier tank is deleted', function () {
    $first = Tank::create(['tank_type' => 'Acetylene', 'quantity' => 1, 'price' => 100, 'status' => 'available']);
    $second = Tank::create(['tank_type' => 'Acetylene', 'quantity' => 1, 'price' => 100, 'status' => 'available']);

    // Deleting the first drops the row count, which a count-based generator
    // would then hand straight back out as the next id.
    $first->delete();

    $third = Tank::create(['tank_type' => 'Acetylene', 'quantity' => 1, 'price' => 100, 'status' => 'available']);

    expect($third->tank_id)->not->toBe($second->tank_id);
});

it('gives every tank a distinct id across many creations', function () {
    $ids = collect(range(1, 40))->map(
        fn () => Tank::create(['tank_type' => 'Oxygen', 'quantity' => 1, 'price' => 100, 'status' => 'available'])->tank_id,
    );

    expect($ids->unique())->toHaveCount(40);
});

it('keeps the type prefix and a numeric suffix', function () {
    $tank = Tank::create(['tank_type' => 'Argon Big', 'quantity' => 1, 'price' => 100, 'status' => 'available']);

    expect($tank->tank_id)->toStartWith('ARG-')
        // The Transaction::physical_tank_id accessor relies on this shape.
        ->and($tank->tank_id)->toMatch('/^[A-Z]{2,5}-\d{3,}$/');
});

it('respects a tank id that was supplied explicitly', function () {
    $tank = Tank::create([
        'tank_type' => 'Oxygen', 'quantity' => 1, 'price' => 100,
        'status' => 'available', 'tank_id' => 'OXY-9999',
    ]);

    expect($tank->tank_id)->toBe('OXY-9999');
});
