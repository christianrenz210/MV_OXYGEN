<?php

use App\Models\Customer;
use App\Models\RentalRequest;
use App\Models\Tank;
use App\Models\User;
use Inertia\Testing\AssertableInertia;

/**
 * The Tank Availability bar on the admin dashboard.
 *
 * It reported "Rented 0" while the KPI beside it said "Active Rentals 1".
 * Approving a request lowers the tank row's quantity but only flips that row
 * to 'rented_out' when the quantity reaches zero, so a fleet of twenty with
 * one on hire stayed 'available': the cylinder had already left the available
 * count and nothing counted it as rented, so it vanished from the chart and
 * the total understated the fleet.
 *
 * Rented is now counted from the rentals, which is the only place that knows
 * how many cylinders are out while tanks.quantity is an aggregate.
 */

beforeEach(function () {
    $this->admin = User::factory()->create(['role' => 'admin']);

    $this->customer = Customer::create([
        'first_name' => 'Mario', 'last_name' => 'Cruz',
        'contact_number' => '+639171234567', 'municipality' => 'Gapan',
        'status' => 'active', 'total_rentals' => 0, 'join_date' => now(),
    ]);
});

function tankFleet(int $quantity, string $status = 'available'): \Illuminate\Support\Collection
{
    return cylinders('Acetylene', $quantity, $status, 1700);
}

/**
 * A rental at the given status, with its cylinders.
 *
 * An active rental has cylinders out — reserved while it is still on site,
 * rented once it has left — linked to it, exactly as approving and
 * dispatching now leave them. A finished one has none out.
 */
function rentalAt(string $status, int $quantity = 1): RentalRequest
{
    $request = RentalRequest::create([
        'customer_id' => test()->customer->id,
        'tank_type' => 'Acetylene',
        'quantity' => $quantity,
        'contact_number' => '+639171234567',
        'address' => '12 Tinio St',
        'purpose' => 'Welding',
        'status' => $status,
        'start_date' => now(),
        'end_date' => now()->addDays(7),
    ]);

    if (in_array($status, RentalRequest::ACTIVE_STATUSES, true)) {
        $cylinderStatus = in_array($status, ['approved', 'preparing'], true) ? 'reserved' : 'rented';
        $request->tanks()->attach(cylinders('Acetylene', $quantity, $cylinderStatus, 1700)->pluck('id'));
    }

    return $request;
}

function tankKpis(): array
{
    $props = [];

    test()->actingAs(test()->admin)->get('/dashboard')
        ->assertInertia(function (AssertableInertia $page) use (&$props) {
            $props = $page->toArray()['props']['operationsKpis'];
        });

    return $props;
}

it('counts a cylinder on hire as rented', function () {
    // 19 left on the shelf because approving the rental already took one off.
    tankFleet(19);
    rentalAt('in_transit');

    $kpis = tankKpis();

    expect($kpis['availableTanks'])->toBe(19);
    expect($kpis['rentedTanks'])->toBe(1);
});

it('agrees with the Active Rentals figure beside it', function () {
    tankFleet(19);
    rentalAt('in_transit');

    $kpis = tankKpis();

    // The mismatch the user saw: 1 active rental, 0 rented.
    expect($kpis['rentedTanks'])->toBe($kpis['activeRentals']);
});

it('accounts for the whole fleet', function () {
    tankFleet(15);
    tankFleet(3, 'maintenance');
    rentalAt('delivered', 2);

    $kpis = tankKpis();

    // 15 on the shelf + 2 out + 3 under maintenance = 20 cylinders.
    expect($kpis['availableTanks'] + $kpis['rentedTanks'] + $kpis['maintenanceTanks'])->toBe(20);
});

it('counts cylinders rather than rental rows', function () {
    tankFleet(10);
    rentalAt('delivered', 3);

    // One rental for three cylinders is three cylinders out.
    expect(tankKpis()['rentedTanks'])->toBe(3);
});

it('counts a reserved tank as rented, not as still on the shelf', function (string $status) {
    tankFleet(19);
    rentalAt($status);

    // Quantity is decremented at approval, so everything from 'approved'
    // onward has already left the available count and must be counted out.
    expect(tankKpis()['rentedTanks'])->toBe(1);
})->with(['approved', 'preparing', 'in_transit', 'delivered']);

it('counts nothing as rented once a rental is finished', function (string $status) {
    tankFleet(20);
    rentalAt($status);

    expect(tankKpis()['rentedTanks'])->toBe(0);
})->with(['pending', 'completed', 'canceled', 'rejected']);
