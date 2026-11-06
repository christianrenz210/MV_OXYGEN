<?php

use App\Models\Customer;
use App\Models\RentalRequest;
use App\Models\Tank;
use App\Models\TankType;
use App\Models\User;

/**
 * Reports read the same Fast Moving / Non-Moving rule as Inventory: on the
 * Inventory slide, in its CSV, and on the printed page.
 */

beforeEach(function () {
    $this->admin = User::factory()->create(['role' => 'admin']);

    TankType::create(['name' => 'Report Fast', 'rental_rate' => 500]);
    TankType::create(['name' => 'Report Still', 'rental_rate' => 500]);
    Tank::create(['tank_id' => 'RPT-STILL', 'tank_type' => 'Report Still', 'status' => 'available']);

    $tanks = collect(range(1, 10))->map(fn ($i) => Tank::create(['tank_id' => "RPT-{$i}", 'tank_type' => 'Report Fast', 'status' => 'rented']));

    $customer = Customer::create([
        'first_name' => 'Mario', 'last_name' => 'Cruz', 'contact_number' => '+639171234567',
        'municipality' => 'Gapan', 'status' => 'active', 'total_rentals' => 0, 'join_date' => now(),
    ]);
    RentalRequest::create([
        'customer_id' => $customer->id, 'tank_type' => 'Report Fast', 'quantity' => 10, 'contact_number' => '+639171234567',
        'address' => '12 Tinio St', 'purpose' => 'Welding', 'status' => 'delivered', 'start_date' => now(), 'end_date' => now()->addDays(7),
    ])->tanks()->sync($tanks->pluck('id'));
});

it('puts the movement labels on the Inventory report', function () {
    $slide = $this->actingAs($this->admin)->get('/reports?tab=other&slide=inventory')
        ->viewData('page')['props']['otherReports']['slides']['inventory'];
    $rows = collect($slide['rows'])->keyBy('tank_type');

    expect($slide['movementDays'])->toBe(30)
        ->and($rows['Report Fast']['rented_recently'])->toBe(10)
        ->and($rows['Report Fast']['fast_moving'])->toBeTrue()
        ->and($rows['Report Fast']['most_rented'])->toBeTrue()
        ->and($rows['Report Still']['non_moving'])->toBeTrue();
});

it('exports the movement in the CSV', function () {
    $csv = $this->actingAs($this->admin)->get('/reports/other.csv?slide=inventory')->streamedContent();

    expect($csv)->toContain('Rented (30 days)')
        ->toContain('Fast Moving')
        ->toContain('Non-Moving');
});

it('prints the movement and the store details on the Inventory report', function () {
    $this->actingAs($this->admin)->get('/reports/print?tab=other&slide=inventory')
        ->assertOk()
        ->assertSee('Stock Movement (last 30 days)')
        ->assertSee('Fast Moving')
        ->assertSee('Non-Moving')
        ->assertSee('Most Rented')
        ->assertSee('0075 Rizal St., Concepcion, General Tinio, Nueva Ecija');
});
