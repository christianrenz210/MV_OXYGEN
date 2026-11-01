<?php

use App\Models\Customer;
use App\Models\Maintenance;
use App\Models\RentalRequest;
use App\Models\Tank;
use App\Models\TankType;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia;

/**
 * Section G — Inventory, Phase 1: one record per physical cylinder.
 *
 * The tanks table held one row per type with a quantity beside it: production
 * had ACE-0001 standing for 71 cylinders. Every Acetylene rental was handed
 * that same ID, status described all 71 at once, and "Last Refilled" was one
 * date for the lot. Each cylinder is now its own row.
 */

beforeEach(function () {
    $this->admin = User::factory()->create(['role' => 'admin']);

    $this->customer = Customer::create([
        'first_name' => 'Mario', 'last_name' => 'Cruz',
        'contact_number' => '+639171234567', 'municipality' => 'Gapan',
        'status' => 'active', 'total_rentals' => 0, 'join_date' => now(),
    ]);
});

function physicalRequest(int $quantity, string $status = 'pending'): RentalRequest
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

// ------------------------------------------------------------- migration ---

it('splits an aggregate row without losing the cylinders out on hire', function () {
    $migration = require database_path('migrations/2026_09_29_000001_physical_tanks.php');
    $migration->down();

    // The old shape: 12 on the shelf. Approving had already subtracted the two
    // on the rental below, so expanding "12" alone would lose them.
    DB::table('tanks')->insert([
        'tank_id' => 'ACE-0001', 'tank_type' => 'Acetylene', 'quantity' => 12,
        'price' => 1100, 'status' => 'available', 'last_refilled' => '2026-09-11',
        'created_at' => now(), 'updated_at' => now(),
    ]);
    $request = physicalRequest(2, 'in_transit');
    $request->update(['assigned_tank_id' => 'ACE-0001']);
    DB::table('maintenances')->insert([
        'tank_type' => 'Acetylene', 'quantity' => 1, 'condition' => 'Leaking',
        'status' => 'in_maintenance', 'created_at' => now(), 'updated_at' => now(),
    ]);

    $migration->up();

    // 12 on the shelf + 2 on hire + 1 under maintenance.
    expect(Tank::count())->toBe(15);
    expect(Tank::where('status', 'available')->count())->toBe(12);
    expect(Tank::where('status', 'rented')->count())->toBe(2);
    expect(Tank::where('status', 'maintenance')->count())->toBe(1);
    expect(Tank::pluck('tank_id')->unique())->toHaveCount(15);

    // The old ID still resolves, to a cylinder that is on the shelf.
    expect(Tank::where('tank_id', 'ACE-0001')->value('status'))->toBe('available');

    // The rental names its own two cylinders, not the shared aggregate ID.
    $request->refresh();
    expect($request->tanks()->count())->toBe(2);
    expect($request->tanks()->pluck('tanks.status')->unique()->all())->toBe(['rented']);
    expect($request->assigned_tank_id)->not->toBe('ACE-0001');

    // The rate and the refill date carry over.
    expect((float) TankType::where('name', 'Acetylene')->value('rental_rate'))->toBe(1100.0);
    expect(Tank::whereNull('last_refilled_at')->count())->toBe(0);
    expect(Maintenance::whereNotNull('tank_id')->count())->toBe(1);
});

it('can be rolled back to the aggregate rows it started from', function () {
    $migration = require database_path('migrations/2026_09_29_000001_physical_tanks.php');
    $migration->down();

    DB::table('tanks')->insert([
        'tank_id' => 'ACE-0001', 'tank_type' => 'Acetylene', 'quantity' => 12,
        'price' => 1100, 'status' => 'available', 'created_at' => now(), 'updated_at' => now(),
    ]);

    $migration->up();
    expect(Tank::count())->toBe(12);

    $migration->down();
    expect(DB::table('tanks')->count())->toBe(1);
    expect((int) DB::table('tanks')->value('quantity'))->toBe(12);

    // Leave the schema as the rest of the suite expects it.
    $migration->up();
});

// ------------------------------------------------------------ the page -----

it('lists tank types with counts derived from their cylinders', function () {
    cylinders('Acetylene', 3, 'available', 1100);
    cylinders('Acetylene', 2, 'rented', 1100);
    cylinders('Acetylene', 1, 'maintenance', 1100);

    $this->actingAs($this->admin)->get('/inventory')->assertInertia(fn (AssertableInertia $page) => $page
        ->component('inventory/index')
        ->where('tankTypes.0.name', 'Acetylene')
        ->where('tankTypes.0.rate_label', '₱1,100 per 7-day rental')
        ->where('tankTypes.0.counts.available', 3)
        ->where('tankTypes.0.counts.rented', 2)
        ->where('tankTypes.0.counts.maintenance', 1)
        ->has('tankTypes.0.tanks', 6)
        ->where('conditions', Maintenance::CONDITIONS)
    );
});

it('adds a tank type, then registers its cylinders with their own IDs', function () {
    $this->actingAs($this->admin)
        ->post('/inventory/types', ['name' => 'Industrial Oxygen', 'rental_rate' => 900])
        ->assertSessionHas('success');

    $type = TankType::where('name', 'Industrial Oxygen')->firstOrFail();
    expect($type->tanks()->count())->toBe(0);

    $this->actingAs($this->admin)
        ->post('/inventory/units', ['tank_type_id' => $type->id, 'count' => 3, 'size' => 'small'])
        ->assertSessionHas('success');

    // Every oxygen type shares the OXY prefix, so the sequence is shared too.
    expect($type->tanks()->orderBy('tank_id')->pluck('tank_id')->all())->toBe(['OXY-0001', 'OXY-0002', 'OXY-0003']);
    expect($type->tanks()->where('status', 'available')->count())->toBe(3);
});

it('adds stock of a new product named on the spot, without Add Tank Type first', function () {
    $this->actingAs($this->admin)
        ->post('/inventory/units', ['name' => 'Carbon Dioxide', 'rental_rate' => 950, 'count' => 2, 'size' => 'small'])
        ->assertSessionHas('success');

    $type = TankType::where('name', 'Carbon Dioxide')->sole();
    expect((float) $type->rental_rate)->toBe(950.0);
    expect($type->tanks()->where('status', 'available')->count())->toBe(2);

    // A name already in Inventory is picked from the list, not added twice.
    $this->actingAs($this->admin)
        ->post('/inventory/units', ['name' => 'Carbon Dioxide', 'rental_rate' => 950, 'count' => 1, 'size' => 'small'])
        ->assertSessionHasErrors('name');
    // A new product needs its price.
    $this->actingAs($this->admin)
        ->post('/inventory/units', ['name' => 'Hydrogen', 'count' => 1, 'size' => 'small'])
        ->assertSessionHasErrors('rental_rate');
    expect(TankType::where('name', 'Hydrogen')->exists())->toBeFalse();
});

it('edits the tank type only — no quantity, status or last refilled', function () {
    [$tank] = cylinders('Acetylene', 2, 'available', 1100)->all();
    $type = TankType::where('name', 'Acetylene')->first();

    $this->actingAs($this->admin)->put("/inventory/types/{$type->id}", [
        'name' => 'Acetylene', 'rental_rate' => 1200,
        'quantity' => 99, 'status' => 'maintenance', 'last_refilled' => '2020-01-01',
    ])->assertSessionHas('success');

    expect((float) $type->fresh()->rental_rate)->toBe(1200.0);
    expect(Tank::count())->toBe(2);
    expect($tank->fresh()->status)->toBe('available');
    expect($tank->fresh()->last_refilled_at)->toBeNull();
});

it('no longer has the routes that edited aggregate rows', function () {
    [$tank] = cylinders('Acetylene', 1)->all();

    $this->actingAs($this->admin)->post('/inventory', ['tanks' => []])->assertStatus(405);
    $this->actingAs($this->admin)->put("/inventory/{$tank->id}", ['quantity' => 50])->assertNotFound();
});

it('renaming a type carries over to its cylinders', function () {
    cylinders('Nitro', 2);
    $type = TankType::where('name', 'Nitro')->first();

    $this->actingAs($this->admin)->put("/inventory/types/{$type->id}", ['name' => 'Nitrogen', 'rental_rate' => 100]);

    expect(Tank::where('tank_type', 'Nitrogen')->count())->toBe(2);
});

it('records a refill on one cylinder', function () {
    [$a, $b] = cylinders('Acetylene', 2)->all();

    $this->actingAs($this->admin)->post("/inventory/tanks/{$a->id}/refill")->assertSessionHas('success');

    expect($a->fresh()->last_refilled_at)->not->toBeNull();
    expect($b->fresh()->last_refilled_at)->toBeNull();
    expect($a->refills()->count())->toBe(1);
});

it('sends named cylinders to maintenance with condition and issue kept apart', function () {
    [$a, $b, $c] = cylinders('Acetylene', 3)->all();

    $this->actingAs($this->admin)->post('/inventory/maintenance', [
        'tank_ids' => [$a->id, $b->id],
        'condition' => 'Poor',
        'issue' => 'Leaking valve',
    ])->assertSessionHas('success');

    expect($a->fresh()->status)->toBe('maintenance');
    expect($b->fresh()->status)->toBe('maintenance');
    expect($c->fresh()->status)->toBe('available');

    $records = Maintenance::orderBy('id')->get();
    expect($records)->toHaveCount(2);
    expect($records->pluck('condition')->unique()->all())->toBe(['Poor']);
    expect($records->pluck('issue')->unique()->all())->toBe(['Leaking valve']);

    // Completing one brings back exactly that cylinder.
    $this->actingAs($this->admin)->post("/inventory/maintenance/{$records[0]->id}/complete")->assertSessionHas('success');
    expect(Tank::find($records[0]->tank_id)->status)->toBe('available');
    expect(Tank::find($records[1]->tank_id)->status)->toBe('maintenance');

    // A second Complete is refused.
    $this->actingAs($this->admin)->post("/inventory/maintenance/{$records[0]->id}/complete")->assertSessionHas('error');
});

it('refuses to send a cylinder that is not on the shelf', function () {
    [$out] = cylinders('Acetylene', 1, 'rented')->all();

    $this->actingAs($this->admin)->post('/inventory/maintenance', [
        'tank_ids' => [$out->id], 'condition' => 'Good', 'issue' => 'Routine inspection',
    ])->assertSessionHas('error');

    expect($out->fresh()->status)->toBe('rented');
    expect(Maintenance::count())->toBe(0);
});

it('rejects a condition outside the list', function () {
    [$a] = cylinders('Acetylene', 1)->all();

    $this->actingAs($this->admin)->post('/inventory/maintenance', [
        'tank_ids' => [$a->id], 'condition' => 'Leaking valve', 'issue' => 'Leaking valve',
    ])->assertSessionHasErrors('condition');
});

it('keeps inventory actions to staff', function () {
    [$a] = cylinders('Acetylene', 1)->all();
    $customer = User::factory()->create(['role' => 'user']);

    $this->actingAs($customer)->post("/inventory/tanks/{$a->id}/retire")->assertForbidden();
    $this->actingAs($customer)->post('/inventory/types', ['name' => 'X', 'rental_rate' => 1])->assertForbidden();

    expect($a->fresh()->status)->toBe('available');
});

// ------------------------------------------------------------ rentals ------

it('approving a rental for two reserves two different cylinders and bills both', function () {
    cylinders('Acetylene', 5, 'available', 1100);
    $request = physicalRequest(2);

    $this->actingAs($this->admin)->post("/rentals/{$request->id}/approve");

    $request->refresh();
    expect($request->status)->toBe('approved');
    expect($request->tanks()->pluck('tanks.tank_id')->unique())->toHaveCount(2);
    expect(Tank::where('status', 'reserved')->count())->toBe(2);
    expect(Tank::where('status', 'available')->count())->toBe(3);
});

it('refuses to approve when too few cylinders are on the shelf', function () {
    cylinders('Acetylene', 1, 'available', 1100);
    $request = physicalRequest(2);

    $this->actingAs($this->admin)->post("/rentals/{$request->id}/approve")->assertSessionHas('error');

    expect($request->fresh()->status)->toBe('pending');
    expect(Tank::where('status', 'available')->count())->toBe(1);
});

it('a returned rental puts its cylinders back on the shelf', function () {
    cylinders('Acetylene', 3, 'available', 1100);
    $request = physicalRequest(2);
    $this->actingAs($this->admin)->post("/rentals/{$request->id}/approve");
    $request->update(['status' => 'delivered']);
    app(\App\Services\TankInventory::class)->markRented($request);

    $this->actingAs($this->admin)->post("/rentals/{$request->id}/return");

    expect(Tank::where('status', 'available')->count())->toBe(3);
});

it('starts a type first brought in by stock at its board price, not ₱0', function () {
    app(\App\Services\TankInventory::class)->receive('Medical Oxygen Big', 2);
    app(\App\Services\TankInventory::class)->receive('Helium Party', 1);

    expect((float) \App\Models\TankType::where('name', 'Medical Oxygen Big')->value('rental_rate'))->toBe(550.0)
        // Not on the board: no price to start from, so Inventory asks for one.
        ->and((float) \App\Models\TankType::where('name', 'Helium Party')->value('rental_rate'))->toBe(0.0);

    // An existing type keeps the rate it has.
    \App\Models\TankType::where('name', 'Medical Oxygen Big')->update(['rental_rate' => 600]);
    app(\App\Services\TankInventory::class)->receive('Medical Oxygen Big', 1);
    expect((float) \App\Models\TankType::where('name', 'Medical Oxygen Big')->value('rental_rate'))->toBe(600.0);
});
