<?php

use App\Models\Customer;
use App\Models\RentalRequest;
use App\Models\Tank;
use App\Models\TankType;
use App\Models\User;

/**
 * The Inventory labels: Out of Stock, Non-Moving, Fast Moving and Most Rented,
 * read from the cylinders that actually went out in the last 30 days.
 */

beforeEach(function () {
    $this->admin = User::factory()->create(['role' => 'admin']);
    $this->customer = Customer::create([
        'first_name' => 'Mario', 'last_name' => 'Cruz',
        'contact_number' => '+639171234567', 'municipality' => 'Gapan',
        'status' => 'active', 'total_rentals' => 0, 'join_date' => now(),
    ]);
});

function labelTanks(string $type, int $n, string $status = 'available'): \Illuminate\Support\Collection
{
    TankType::firstOrCreate(['name' => $type], ['rental_rate' => 500]);

    return collect(range(1, $n))->map(fn () => Tank::create([
        'tank_id' => 'LBL-' . uniqid(),
        'tank_type' => $type,
        'status' => $status,
    ]));
}

function labelRental(\Illuminate\Support\Collection $tanks, string $status = 'delivered', ?\DateTimeInterface $at = null, array $extra = []): RentalRequest
{
    $request = RentalRequest::create($extra + [
        'customer_id' => test()->customer->id,
        'tank_type' => $tanks->pluck('tank_type')->unique()->implode(', '),
        'quantity' => $tanks->count(),
        'contact_number' => '+639171234567',
        'address' => '12 Tinio St',
        'purpose' => 'Welding',
        'status' => $status,
        'start_date' => now(),
        'end_date' => now()->addDays(7),
    ]);
    $request->tanks()->sync($tanks->pluck('id'));

    if ($at) {
        RentalRequest::whereKey($request->id)->update(['created_at' => $at]);
    }

    return $request;
}

function inventoryType(string $name): array
{
    $types = test()->actingAs(test()->admin)->get('/inventory')->viewData('page')['props']['tankTypes'];

    return collect($types)->firstWhere('name', $name);
}

it('marks a type with nothing available as out of stock, not non-moving', function () {
    labelTanks('Label Gas', 2, 'rented');

    $type = inventoryType('Label Gas');

    expect($type['out_of_stock'])->toBeTrue()
        ->and($type['non_moving'])->toBeFalse();
});

it('marks a type in stock with no rentals in 30 days as non-moving', function () {
    $tanks = labelTanks('Label Gas', 3);
    labelRental($tanks->take(1), 'completed', now()->subDays(31));

    $type = inventoryType('Label Gas');

    expect($type['rented_recently'])->toBe(0)
        ->and($type['non_moving'])->toBeTrue()
        ->and($type['out_of_stock'])->toBeFalse()
        ->and($type['most_rented'])->toBeFalse();
});

it('does not count requests that never went out, or refills', function () {
    $tanks = labelTanks('Label Gas', 4);
    labelRental($tanks->slice(0, 1), 'pending');
    labelRental($tanks->slice(1, 1), 'rejected');
    labelRental($tanks->slice(2, 1), 'canceled');
    $rental = labelRental($tanks->slice(3, 1), 'delivered');

    // A refill is linked to the same cylinder and must not count it twice.
    $source = \App\Models\Rental::create([
        'rental_request_id' => $rental->id, 'customer_id' => test()->customer->id,
        'start_date' => now(), 'end_date' => now()->addDays(7), 'status' => 'active',
    ]);
    labelRental($tanks->slice(3, 1), 'delivered', null, ['request_type' => 'refill', 'source_rental_id' => $source->id]);

    expect(inventoryType('Label Gas')['rented_recently'])->toBe(1);
});

it('marks a type as fast moving from 10 cylinders rented in 30 days', function () {
    labelRental(labelTanks('Label Fast', 10));
    labelRental(labelTanks('Label Slow', 9));

    expect(inventoryType('Label Fast')['fast_moving'])->toBeTrue()
        ->and(inventoryType('Label Slow')['fast_moving'])->toBeFalse();
});

it('gives Most Rented to the top count, shared on a tie, and counts each type in a mixed request', function () {
    $mixed = labelTanks('Label One', 2)->concat(labelTanks('Label Two', 2));
    labelRental($mixed);
    labelRental(labelTanks('Label Three', 1));

    expect(inventoryType('Label One')['rented_recently'])->toBe(2)
        ->and(inventoryType('Label One')['most_rented'])->toBeTrue()
        ->and(inventoryType('Label Two')['most_rented'])->toBeTrue()
        ->and(inventoryType('Label Three')['most_rented'])->toBeFalse();
});
