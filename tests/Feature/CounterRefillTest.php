<?php

use App\Models\Activity;
use App\Models\CashierShift;
use App\Models\CounterRefill;
use App\Models\Sale;
use App\Models\Tank;
use App\Models\TankType;
use App\Models\User;
use Inertia\Testing\AssertableInertia;

/**
 * Walk-in Refill at the cashier: the customer's tanks refilled at the
 * counter, paid in full, no approval, Inventory untouched.
 */

beforeEach(function () {
    $this->travelTo(\Carbon\Carbon::parse('2026-11-01 02:00:00'));
    $this->cashier = User::factory()->create(['role' => 'cashier', 'name' => 'Ana Reyes']);
    $this->argonSmall = TankType::create(['name' => 'Argon Small', 'rental_rate' => 1100, 'content_price' => 1100, 'deposit_price' => 4000]);
    $this->argonBig = TankType::create(['name' => 'Argon Big', 'rental_rate' => 2200, 'content_price' => 2000, 'deposit_price' => 7000]);
    $this->acetylene = TankType::create(['name' => 'Acetylene', 'rental_rate' => 1700, 'content_price' => 1700, 'deposit_price' => 7000]);
    cylinders('Argon Small', 2);
});

function refillShift(): CashierShift
{
    return CashierShift::create([
        'code' => CashierShift::nextCode(), 'user_id' => test()->cashier->id,
        'started_at' => now(), 'opening_cash' => 1000,
    ]);
}

function postRefill(array $overrides = [])
{
    return test()->actingAs(test()->cashier)->post('/cashier/refill', array_merge([
        'customer_name' => 'Pedro Santos',
        'contact_number' => '+639171234567',
        'arrival' => 'walk_in',
        'lines' => [
            ['tank_type_id' => test()->argonSmall->id, 'quantity' => 2, 'fill_litres' => 10000],
            ['tank_type_id' => test()->acetylene->id, 'quantity' => 1],
        ],
        'payment_method' => 'cash',
        'amount_paid' => 3900,
        'cash_tendered' => 4000,
    ], $overrides));
}

it('records a walk-in refill paid in full, with no approval', function () {
    $shift = refillShift();

    postRefill()->assertSessionHasNoErrors()->assertSessionHas('success')->assertSessionHas('refillReceiptId');

    $refill = CounterRefill::sole();
    expect($refill->customer_name)->toBe('Pedro Santos')
        ->and($refill->arrival)->toBe('walk_in')
        ->and($refill->quantity)->toBe(3)
        ->and((float) $refill->total)->toBe(3900.0)
        ->and((float) $refill->change_amount)->toBe(100.0)
        ->and($refill->cashier_shift_id)->toBe($shift->id)
        ->and($refill->lines[0])->toMatchArray(['tank_type' => 'Argon Small', 'size' => 'Small', 'fill_litres' => 10000, 'quantity' => 2, 'unit_price' => 1100, 'subtotal' => 2200])
        ->and($refill->lines[1])->toMatchArray(['tank_type' => 'Acetylene', 'size' => null, 'fill_litres' => null, 'quantity' => 1, 'subtotal' => 1700]);

    // In the cashier's Sales History, and on the shift's cash count.
    $sale = Sale::sole();
    expect($sale->tracking_number)->toBe($refill->tracking_number)
        ->and((float) $sale->total_amount)->toBe(3900.0)
        ->and($sale->items[0]['tank_type'])->toBe('Refill: Argon Small (10,000 L)')
        ->and($shift->fresh()->cashTaken())->toBe(3900.0)
        ->and($shift->fresh()->expectedCash())->toBe(4900.0)
        ->and(Activity::where('action', 'counter_refill')->exists())->toBeTrue();
});

it('leaves Inventory alone', function () {
    refillShift();
    postRefill()->assertSessionHasNoErrors();

    expect(Tank::where('status', Tank::STATUS_AVAILABLE)->count())->toBe(2);
});

it('takes GCash with a verified reference, counted apart from the drawer', function () {
    $shift = refillShift();

    postRefill(['payment_method' => 'gcash', 'cash_tendered' => null, 'gcash_reference' => '1234567890123', 'confirmed' => true])->assertSessionHasNoErrors();

    expect(CounterRefill::sole()->gcash_reference)->toBe('1234567890123')
        ->and($shift->fresh()->gcashTaken())->toBe(3900.0)
        ->and($shift->fresh()->cashTaken())->toBe(0.0);

    // The same reference cannot pay a second time.
    postRefill(['payment_method' => 'gcash', 'cash_tendered' => null, 'gcash_reference' => '1234567890123', 'confirmed' => true])
        ->assertSessionHasErrors('gcash_reference');
});

it('refuses a refill that is not the full amount, short cash, or a wrong fill amount', function () {
    refillShift();

    postRefill(['amount_paid' => 3000])->assertSessionHasErrors('amount_paid');
    postRefill(['cash_tendered' => 3000])->assertSessionHasErrors('cash_tendered');
    postRefill(['lines' => [['tank_type_id' => $this->argonSmall->id, 'quantity' => 1, 'fill_litres' => 30000]], 'amount_paid' => 1100])
        ->assertSessionHasErrors('lines.0.fill_litres');
    postRefill(['lines' => [['tank_type_id' => $this->argonSmall->id, 'quantity' => 0]], 'amount_paid' => 0])->assertSessionHasErrors();

    expect(CounterRefill::count())->toBe(0);
});

it('needs an open shift', function () {
    postRefill()->assertSessionHas('error');

    expect(CounterRefill::count())->toBe(0);
});

it('is for cashiers only', function () {
    refillShift();
    $customer = User::factory()->create(['role' => 'user']);

    $this->actingAs($customer)->post('/cashier/refill', [])->assertForbidden();
});

it('offers the tank types with a refill price, sizes grouped by name', function () {
    TankType::create(['name' => 'Helium', 'rental_rate' => 500]); // no content price: not offered

    $this->actingAs($this->cashier)->get('/cashier')->assertInertia(fn (AssertableInertia $page) => $page
        ->component('cashier/index')
        ->has('refillTypes', 3)
        ->where('refillTypes.1.name', 'Argon Big')
        ->where('refillTypes.1.group', 'Argon')
        ->where('refillTypes.1.size', 'Big')
        ->where('refillTypes.1.price', 2000)
        ->where('refillTypes.1.fills', [10000, 20000, 30000])
        ->where('refillTypes.0.name', 'Acetylene')
        ->where('refillTypes.0.fills', []));
});

it('shows on the admin Refills page and in the Refills report', function () {
    refillShift();
    postRefill(['arrival' => 'collected'])->assertSessionHasNoErrors();
    $admin = User::factory()->create(['role' => 'admin']);

    $this->actingAs($admin)->get('/refills')->assertInertia(fn (AssertableInertia $page) => $page
        ->where('counterRefills.0.customer', 'Pedro Santos')
        ->where('counterRefills.0.arrival', 'Collected by rider')
        ->where('counterRefills.0.total', 3900));

    $report = app(\App\Services\OtherReports::class)->refills(
        \Carbon\CarbonImmutable::parse('2026-11-01'), \Carbon\CarbonImmutable::parse('2026-11-01'),
        [['label' => 'Nov 1', 'start' => \Carbon\CarbonImmutable::parse('2026-11-01'), 'end' => \Carbon\CarbonImmutable::parse('2026-11-01')]],
    );
    expect(collect($report['rows'])->pluck('tank_type')->sort()->values()->all())->toBe(['Acetylene', 'Argon Small'])
        ->and(collect($report['rows'])->pluck('method')->unique()->all())->toBe(['Collected by rider'])
        ->and($report['kpis'][3]['value'])->toBe(3900.0);
});
