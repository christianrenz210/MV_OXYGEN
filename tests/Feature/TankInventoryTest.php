<?php

use App\Models\Customer;
use App\Models\Maintenance;
use App\Models\RentalRequest;
use App\Models\Tank;
use App\Models\TankType;
use App\Models\User;
use App\Services\InsufficientTanks;
use App\Services\TankInventory;

/**
 * The service every change of cylinder state goes through.
 *
 * Before it, six controllers changed stock by hand with `quantity -= n`, and
 * got it wrong in different ways: a return never put the cylinder back, and
 * one cylinder going to maintenance took its whole type off sale.
 */

beforeEach(function () {
    $this->inventory = app(TankInventory::class);

    $this->customer = Customer::create([
        'first_name' => 'Mario', 'last_name' => 'Cruz',
        'contact_number' => '+639171234567', 'municipality' => 'Gapan',
        'status' => 'active', 'total_rentals' => 0, 'join_date' => now(),
    ]);
});

function inventoryRequest(int $quantity = 1, string $status = 'pending'): RentalRequest
{
    return RentalRequest::create([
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
}

it('counts what is on the shelf from the cylinders themselves', function () {
    cylinders('Acetylene', 5);
    cylinders('Acetylene', 2, 'rented');
    cylinders('Acetylene', 1, 'maintenance');

    expect($this->inventory->available('Acetylene'))->toBe(5);
    expect($this->inventory->countsByType()['Acetylene'])->toMatchArray([
        'available' => 5, 'reserved' => 0, 'rented' => 2, 'maintenance' => 1, 'retired' => 0,
    ]);
});

it('reserves as many distinct cylinders as were asked for', function () {
    cylinders('Acetylene', 5);
    $request = inventoryRequest(2);

    $tanks = $this->inventory->reserve($request, 2);

    // Before: every Acetylene rental was handed the same Tank ID.
    expect($tanks->pluck('tank_id')->unique())->toHaveCount(2);
    expect($request->tanks()->count())->toBe(2);
    expect(Tank::where('status', 'reserved')->count())->toBe(2);
    expect($request->fresh()->assigned_tank_id)->toBe($tanks->first()->tank_id);
});

it('refuses to reserve more than is on the shelf and changes nothing', function () {
    cylinders('Acetylene', 1);
    $request = inventoryRequest(2);

    expect(fn () => $this->inventory->reserve($request, 2))->toThrow(InsufficientTanks::class);
    expect($this->inventory->available('Acetylene'))->toBe(1);
    expect($request->tanks()->count())->toBe(0);
});

it('sends out the cylinders that have waited longest since a refill', function () {
    [$newer, $older, $never] = cylinders('Acetylene', 3)->all();
    $newer->update(['last_refilled_at' => now()->subDay()]);
    $older->update(['last_refilled_at' => now()->subDays(20)]);

    $picked = $this->inventory->reserve(inventoryRequest(1), 1);

    // Oldest refill first; one never refilled may be empty, so it goes last.
    expect($picked->first()->id)->toBe($older->id);
});

it('puts a returned rental back on the shelf', function () {
    cylinders('Acetylene', 3);
    $request = inventoryRequest(2);

    $this->inventory->reserve($request, 2);
    $this->inventory->markRented($request);
    expect(Tank::where('status', 'rented')->count())->toBe(2);

    $this->inventory->release($request);

    // Returns used to touch no stock at all.
    expect($this->inventory->available('Acetylene'))->toBe(3);
    // The link stays as the record of which cylinders served the rental.
    expect($request->tanks()->count())->toBe(2);
});

it('records a refill against one cylinder only', function () {
    [$a, $b] = cylinders('Acetylene', 2)->all();
    $user = User::factory()->create(['role' => 'admin']);

    $this->inventory->recordRefill($a, 'Refilled at plant', $user->id);

    expect($a->fresh()->last_refilled_at)->not->toBeNull();
    expect($b->fresh()->last_refilled_at)->toBeNull();
    expect($a->refills()->first()->recorded_by)->toBe($user->id);
});

it('sends one cylinder to maintenance without touching the rest of its type', function () {
    [$a] = cylinders('Acetylene', 4)->all();

    $record = $this->inventory->sendToMaintenance($a, 'Fair', 'Leaking valve');

    expect($a->fresh()->status)->toBe('maintenance');
    expect($this->inventory->available('Acetylene'))->toBe(3);
    expect($record->condition)->toBe('Fair');
    expect($record->issue)->toBe('Leaking valve');
    expect($record->tank_id)->toBe($a->id);
});

it('returns that same cylinder when maintenance is completed, once', function () {
    [$a] = cylinders('Acetylene', 2)->all();
    $record = $this->inventory->sendToMaintenance($a, 'Poor', 'Hydrostatic test due');

    $this->inventory->completeMaintenance($record);

    expect($a->fresh()->status)->toBe('available');
    expect($record->fresh()->status)->toBe(Maintenance::STATUS_DONE);

    // Completing twice used to add the quantity back twice.
    expect(fn () => $this->inventory->completeMaintenance($record->fresh()))->toThrow(DomainException::class);
    expect($this->inventory->available('Acetylene'))->toBe(2);
});

it('will not send a cylinder that is out on a rental', function () {
    [$a] = cylinders('Acetylene', 1, 'rented')->all();

    expect(fn () => $this->inventory->sendToMaintenance($a, 'Good', 'Routine inspection'))->toThrow(DomainException::class);
});

it('retires a cylinder instead of deleting it, but not one on hire', function () {
    [$shelf] = cylinders('Acetylene', 1)->all();
    [$out] = cylinders('Acetylene', 1, 'rented')->all();

    $this->inventory->retire($shelf);
    expect($shelf->fresh()->status)->toBe('retired');

    expect(fn () => $this->inventory->retire($out))->toThrow(DomainException::class);
});

it('registers received cylinders with new IDs and leaves the rental rate alone', function () {
    cylinders('Acetylene', 2, 'available', 1100);

    $new = $this->inventory->receive('Acetylene', 3);

    expect($new->pluck('tank_id')->unique())->toHaveCount(3);
    expect($new->every(fn ($t) => $t->last_refilled_at !== null))->toBeTrue();
    // Receiving used to overwrite the rental price with the supplier's cost.
    expect((float) TankType::where('name', 'Acetylene')->value('rental_rate'))->toBe(1100.0);
});

it('numbers cylinders in sequence per prefix, unique across types that share one', function () {
    $big = cylinders('Argon Big', 3);
    $small = cylinders('Argon Small', 2);
    $ace = cylinders('Acetylene', 2);

    expect($big->pluck('tank_id')->all())->toBe(['ARG-0001', 'ARG-0002', 'ARG-0003']);
    expect($small->pluck('tank_id')->all())->toBe(['ARG-0004', 'ARG-0005']);
    expect($ace->pluck('tank_id')->all())->toBe(['ACE-0001', 'ACE-0002']);
});

it('keeps the shape the older pages read', function () {
    cylinders('Acetylene', 4, 'available', 1100);
    cylinders('Acetylene', 1, 'rented', 1100);
    cylinders('Argon Big', 0, 'available', 2200);

    $lines = app(TankInventory::class)->stockLines();

    expect($lines->firstWhere('tank_type', 'Acetylene'))->toMatchArray([
        'quantity' => 4, 'price' => 1100.0, 'rate_label' => '₱1,100 per 7-day rental',
    ]);
    expect(app(TankInventory::class)->stockLines(onlyInStock: true)->pluck('tank_type')->all())->toBe(['Acetylene']);
});
