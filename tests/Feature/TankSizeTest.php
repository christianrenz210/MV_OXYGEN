<?php

use App\Models\Customer;
use App\Models\RentalRequest;
use App\Models\Tank;
use App\Models\User;
use App\Support\TankSize;
use Inertia\Testing\AssertableInertia;

/**
 * Panel revision #8: tank sizes in Inventory, with stock per size, and the
 * Size → Fill Amount choice on Request a Rental.
 */

beforeEach(function () {
    $this->travelTo('2026-10-03 02:00:00');
    config([
        'tanks.minimum_deposit' => 1000,
        'tanks.rate_basis_days' => 7,
        'tanks.sizes' => [
            'small' => ['label' => 'Small', 'litres' => 10000],
            'standard' => ['label' => 'Standard', 'litres' => 20000],
            'big' => ['label' => 'Big', 'litres' => 30000],
        ],
    ]);

    $this->admin = User::factory()->create(['role' => 'admin']);
    $this->user = User::factory()->create(['role' => 'user', 'name' => 'Diego Santos', 'first_name' => 'Diego', 'phone' => '+639171234567']);
    $this->customer = Customer::create([
        'name' => 'Diego Santos', 'contact_number' => '+639171234567',
        'address' => '12 Rizal St, Bago, General Tinio, Nueva Ecija',
        'house_no' => '12', 'street' => 'Rizal St', 'barangay' => 'Bago',
        'status' => 'active', 'total_rentals' => 0, 'join_date' => now(),
    ]);
});

function sizedPayload(array $overrides = []): array
{
    return array_merge([
        'tank_type' => 'Medical Oxygen Medium', 'tank_size' => 'standard', 'tank_fill' => 20000,
        'quantity' => 1, 'start_date' => '2026-10-03', 'end_date' => '2026-10-10',
        'fulfillment_method' => 'delivery', 'recipient_name' => 'Diego Santos',
        'contact_number' => '+639171234567', 'address_source' => 'saved', 'purpose' => 'Medical Use',
        'terms_accepted' => true, 'payment_type' => 'full', 'payment_method' => 'cash',
        'amount_paid' => 500, 'cash_amount' => 20000,
    ], $overrides);
}

it('offers each size its own capacity and the smaller sizes\' amounts', function () {
    expect(TankSize::fills('small'))->toBe([10000])
        ->and(TankSize::fills('standard'))->toBe([10000, 20000])
        ->and(TankSize::fills('big'))->toBe([10000, 20000, 30000])
        ->and(TankSize::fills('huge'))->toBe([])
        ->and(TankSize::describe('standard', 10000))->toBe('Standard – 10,000 L');
});

it('saves the size and fill the customer picked', function () {
    cylinders('Medical Oxygen Medium', 2, 'available', 1100, 'standard');

    $this->actingAs($this->user)->post('/user/rentals', sizedPayload(['tank_fill' => 10000]))->assertSessionHasNoErrors();

    $request = RentalRequest::latest('id')->first();
    expect($request->tank_size)->toBe('Standard – 10,000 L')
        ->and($request->tank_size_key)->toBe('standard')
        ->and($request->tank_fill_litres)->toBe(10000);
});

it('refuses a fill bigger than the size can take', function () {
    cylinders('Medical Oxygen Medium', 2, 'available', 1100, 'small');

    $this->actingAs($this->user)
        ->post('/user/rentals', sizedPayload(['tank_size' => 'small', 'tank_fill' => 20000]))
        ->assertSessionHasErrors('tank_fill');

    expect(RentalRequest::count())->toBe(0);
});

it('refuses a size that does not exist', function () {
    cylinders('Medical Oxygen Medium', 2, 'available', 1100, 'standard');

    $this->actingAs($this->user)
        ->post('/user/rentals', sizedPayload(['tank_size' => '20,000 mL (20 L)']))
        ->assertSessionHasErrors('tank_size');
});

it('checks the quantity against the stock of that size only', function () {
    cylinders('Medical Oxygen Medium', 1, 'available', 1100, 'small');
    cylinders('Medical Oxygen Medium', 5, 'available', 1100, 'standard');
    cylinders('Medical Oxygen Medium', 4, 'available', 1100, null); // no size set yet

    $this->actingAs($this->user)
        ->post('/user/rentals', sizedPayload(['tank_size' => 'small', 'tank_fill' => 10000, 'quantity' => 2]))
        ->assertSessionHasErrors(['quantity' => 'Only 1 Small tank is in stock.']);

    $this->actingAs($this->user)
        ->post('/user/rentals', sizedPayload(['tank_size' => 'big', 'tank_fill' => 30000]))
        ->assertSessionHasErrors(['quantity' => 'Only 0 Big tanks are in stock.']);
});

it('shows the form each type\'s stock per size', function () {
    cylinders('Medical Oxygen Medium', 2, 'available', 1100, 'small');
    cylinders('Medical Oxygen Medium', 3, 'available', 1100, 'standard');
    cylinders('Medical Oxygen Medium', 1, 'rented', 1100, 'standard');

    $this->actingAs($this->user)->get('/user/rentals/create')->assertInertia(fn (AssertableInertia $page) => $page
        ->component('user/rentals/create')
        ->where('tankSizes.0.key', 'small')
        ->where('tankSizes.1.fills', [10000, 20000])
        ->where('tankTypes.0.sizes.small', 2)
        ->where('tankTypes.0.sizes.standard', 3)
        ->missing('tankTypes.0.sizes.big'));
});

it('reserves cylinders of the requested size on approval', function () {
    $small = cylinders('Medical Oxygen Medium', 3, 'available', 1100, 'small');
    $standard = cylinders('Medical Oxygen Medium', 2, 'available', 1100, 'standard');

    $request = RentalRequest::create([
        'customer_id' => $this->customer->id, 'tank_type' => 'Medical Oxygen Medium',
        'tank_size' => 'Standard – 10,000 L', 'tank_size_key' => 'standard', 'tank_fill_litres' => 10000,
        'quantity' => 2, 'contact_number' => '+639171234567', 'address' => 'x', 'status' => 'pending',
        'start_date' => '2026-10-03', 'end_date' => '2026-10-10',
    ]);

    $this->actingAs($this->admin)->post("/rentals/{$request->id}/approve");

    expect($request->fresh()->status)->toBe('approved')
        ->and($request->tanks()->pluck('tanks.id')->sort()->values()->all())->toBe($standard->pluck('id')->sort()->values()->all())
        ->and(Tank::whereIn('id', $small->pluck('id'))->where('status', 'available')->count())->toBe(3);
});

it('registers cylinders with a size and counts the shelf per size', function () {
    $type = \App\Models\TankType::create(['name' => 'Argon', 'rental_rate' => 900]);

    $this->actingAs($this->admin)
        ->post('/inventory/units', ['tank_type_id' => $type->id, 'count' => 2])
        ->assertSessionHasErrors('size');

    $this->actingAs($this->admin)
        ->post('/inventory/units', ['tank_type_id' => $type->id, 'count' => 2, 'size' => 'big'])
        ->assertSessionHas('success');
    cylinders('Argon', 1, 'available', 900, null);

    expect(Tank::where('size', 'big')->count())->toBe(2);

    $this->actingAs($this->admin)->get('/inventory')->assertInertia(fn (AssertableInertia $page) => $page
        ->where('tankTypes.0.available_by_size.big', 2)
        ->where('tankTypes.0.unsized', 1)
        ->where('tankSizes.2.key', 'big'));
});

it('sets the size of cylinders on the shelf, but not of ones out on a rental', function () {
    $shelf = cylinders('Argon', 2, 'available', 900, null);
    $out = cylinders('Argon', 1, 'rented', 900, 'small');

    $this->actingAs($this->admin)
        ->post('/inventory/tanks/size', ['tank_ids' => $shelf->pluck('id')->all(), 'size' => 'standard'])
        ->assertSessionHas('success');
    expect(Tank::whereIn('id', $shelf->pluck('id'))->pluck('size')->unique()->all())->toBe(['standard']);

    $this->actingAs($this->admin)
        ->post('/inventory/tanks/size', ['tank_ids' => $out->pluck('id')->all(), 'size' => 'big'])
        ->assertSessionHas('error');
    expect($out->first()->fresh()->size)->toBe('small');

    $customer = User::factory()->create(['role' => 'user']);
    $this->actingAs($customer)
        ->post('/inventory/tanks/size', ['tank_ids' => $shelf->pluck('id')->all(), 'size' => 'small'])
        ->assertForbidden();
});
