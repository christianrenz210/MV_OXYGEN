<?php

use App\Models\Customer;
use App\Models\RentalRequest;
use App\Models\User;
use App\Support\TankSize;
use Inertia\Testing\AssertableInertia;

/**
 * Panel revision #8: the size is part of the tank type's name. Argon Small
 * and Argon Big show as one "Argon" card with a Size dropdown, and a sized
 * tank asks how much it is filled with.
 */

beforeEach(function () {
    $this->travelTo('2026-10-03 02:00:00');
    config([
        'tanks.minimum_deposit' => 1000,
        'tanks.rate_basis_days' => 7,
        'tanks.sizes' => [
            'small' => ['label' => 'Small', 'litres' => 10000, 'words' => ['small']],
            'standard' => ['label' => 'Standard', 'litres' => 20000, 'words' => ['standard', 'std', 'medium']],
            'big' => ['label' => 'Big', 'litres' => 30000, 'words' => ['big']],
        ],
    ]);

    $this->user = User::factory()->create(['role' => 'user', 'name' => 'Diego Santos', 'first_name' => 'Diego', 'phone' => '+639171234567']);
    Customer::create([
        'name' => 'Diego Santos', 'contact_number' => '+639171234567',
        'address' => '12 Rizal St, Bago, General Tinio, Nueva Ecija',
        'house_no' => '12', 'street' => 'Rizal St', 'barangay' => 'Bago',
        'status' => 'active', 'total_rentals' => 0, 'join_date' => now(),
    ]);
});

function sizedPayload(array $overrides = []): array
{
    return array_merge([
        'tank_type' => 'Argon Small', 'tank_fill' => 10000,
        'quantity' => 1, 'start_date' => '2026-10-03', 'end_date' => '2026-10-10',
        'fulfillment_method' => 'delivery', 'recipient_name' => 'Diego Santos',
        'contact_number' => '+639171234567', 'address_source' => 'saved', 'purpose' => 'Welding',
        'terms_accepted' => true, 'payment_type' => 'full', 'payment_method' => 'cash',
        'amount_paid' => 500, 'cash_amount' => 20000,
    ], $overrides);
}

it('reads the size off the tank type name without changing it', function (string $name, string $group, ?string $key, ?string $word) {
    expect(TankSize::ofType($name))->toBe(['group' => $group, 'key' => $key, 'word' => $word]);
})->with([
    ['Argon Small', 'Argon', 'small', 'Small'],
    ['Argon Big', 'Argon', 'big', 'Big'],
    ['Medical Oxygen Medium', 'Medical Oxygen', 'standard', 'Medium'],
    ['Flask Type Standard', 'Flask Type', 'standard', 'Standard'],
    ['Nitro Big (Nitrogen)', 'Nitro (Nitrogen)', 'big', 'Big'],
    ['MO2 (Medical Oxygen Big)', 'MO2 (Medical Oxygen)', 'big', 'Big'],
    ['Acetylene', 'Acetylene', null, null],
]);

it('offers each size its own capacity and the smaller sizes\' amounts', function () {
    expect(TankSize::fills('small'))->toBe([10000])
        ->and(TankSize::fills('standard'))->toBe([10000, 20000])
        ->and(TankSize::fills('big'))->toBe([10000, 20000, 30000])
        ->and(TankSize::fills(null))->toBe([]);
});

it('groups the sizes of a tank on Request a Rental, each with its own price and stock', function () {
    cylinders('Argon Small', 3, 'available', 1100);
    cylinders('Argon Big', 2, 'available', 2000);
    cylinders('Acetylene', 1, 'available', 1700);

    $this->actingAs($this->user)->get('/user/rentals/create')->assertInertia(fn (AssertableInertia $page) => $page
        ->component('user/rentals/create')
        ->where('tankTypes.0.type', 'Acetylene')
        ->where('tankTypes.0.group', 'Acetylene')
        ->where('tankTypes.0.size', null)
        ->where('tankTypes.0.fills', [])
        ->where('tankTypes.1.type', 'Argon Big')
        ->where('tankTypes.1.group', 'Argon')
        ->where('tankTypes.1.size', 'Big')
        ->where('tankTypes.1.quantity', 2)
        ->where('tankTypes.1.fills', [10000, 20000, 30000])
        ->where('tankTypes.2.group', 'Argon')
        ->where('tankTypes.2.quantity', 3));
});

it('saves the size from the name and the fill the customer picked', function () {
    cylinders('Argon Big', 2, 'available', 2000);

    $this->actingAs($this->user)->post('/user/rentals', sizedPayload(['tank_type' => 'Argon Big', 'tank_fill' => 20000]))->assertSessionHasNoErrors();

    $request = RentalRequest::latest('id')->first();
    expect($request->tank_size)->toBe('Big – 20,000 L')
        ->and($request->tank_size_key)->toBe('big')
        ->and($request->tank_fill_litres)->toBe(20000);
});

it('keeps the size word as the name spells it', function () {
    cylinders('Medical Oxygen Medium', 2, 'available', 500);

    $this->actingAs($this->user)->post('/user/rentals', sizedPayload(['tank_type' => 'Medical Oxygen Medium', 'tank_fill' => 10000]))->assertSessionHasNoErrors();

    expect(RentalRequest::latest('id')->first()->tank_size)->toBe('Medium – 10,000 L');
});

it('refuses a fill bigger than the size can take, or none at all', function () {
    cylinders('Argon Small', 2, 'available', 1100);

    $this->actingAs($this->user)->post('/user/rentals', sizedPayload(['tank_fill' => 20000]))->assertSessionHasErrors('tank_fill');
    $this->actingAs($this->user)->post('/user/rentals', sizedPayload(['tank_fill' => null]))->assertSessionHasErrors('tank_fill');

    expect(RentalRequest::count())->toBe(0);
});

it('needs no fill amount for a tank with no size', function () {
    cylinders('Acetylene', 1, 'available', 1700);

    $this->actingAs($this->user)->post('/user/rentals', sizedPayload(['tank_type' => 'Acetylene', 'tank_fill' => null]))->assertSessionHasNoErrors();

    expect(RentalRequest::latest('id')->first())
        ->tank_size->toBeNull()
        ->tank_fill_litres->toBeNull();
});

it('checks the quantity against the stock of the size picked', function () {
    cylinders('Argon Small', 1, 'available', 1100);
    cylinders('Argon Big', 5, 'available', 2000);

    $this->actingAs($this->user)
        ->post('/user/rentals', sizedPayload(['quantity' => 2]))
        ->assertSessionHasErrors(['quantity' => 'Only 1 of this tank are in stock.']);
});

it('shows Nitro Big and Nitro Small as one Nitro card, each at the owner\'s price', function () {
    cylinders('Nitro Big', 2, 'available', 123);
    cylinders('Nitro Small', 4, 'available', 123);
    cylinders('Industrial Oxygen', 1, 'available', 123);

    $this->actingAs($this->user)->get('/user/rentals/create')->assertInertia(fn (AssertableInertia $page) => $page
        // Industrial Oxygen has no size: its own card.
        ->where('tankTypes.0.group', 'Industrial Oxygen')
        ->where('tankTypes.0.price', 570)
        ->where('tankTypes.0.deposit', 7000)
        ->where('tankTypes.1.type', 'Nitro Big')
        ->where('tankTypes.1.group', 'Nitro')
        ->where('tankTypes.1.price', 900)
        ->where('tankTypes.1.deposit', 7000)
        ->where('tankTypes.2.type', 'Nitro Small')
        ->where('tankTypes.2.group', 'Nitro')
        ->where('tankTypes.2.price', 700)
        ->where('tankTypes.2.deposit', 4000));
});
