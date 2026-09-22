<?php

use App\Models\Customer;
use App\Models\Rental;
use App\Models\RentalRequest;
use App\Models\Sale;
use App\Models\User;

beforeEach(function () {
    $this->admin = User::factory()->create(['role' => 'admin']);
});

/** A delivered rental, ready to be marked returned. */
function deliveredRental(float $total, float $paid): RentalRequest
{
    $customer = Customer::create([
        'first_name' => 'Ledger', 'last_name' => 'Test',
        'contact_number' => '+639171234567', 'municipality' => 'Gapan',
        'status' => 'active', 'total_rentals' => 0, 'join_date' => now(),
    ]);

    $rentalRequest = RentalRequest::create([
        'customer_id' => $customer->id, 'tank_type' => 'Acetylene', 'quantity' => 2,
        'contact_number' => '+639171234567', 'address' => 'a', 'purpose' => 'p',
        'status' => 'delivered', 'start_date' => now()->subDays(7), 'end_date' => now(),
    ]);

    Rental::create([
        'rental_request_id' => $rentalRequest->id,
        'customer_id' => $customer->id,
        'tank_type' => 'Acetylene',
        'quantity' => 2,
        'start_date' => now()->subDays(7),
        'end_date' => now(),
        'status' => 'approved',
        'total_amount' => $total,
        'deposit_amount' => $paid,
        'deposit_status' => $paid >= $total ? 'paid' : 'partial_paid',
    ]);

    return $rentalRequest->fresh();
}

it('records a sale when a rental is returned', function () {
    $rentalRequest = deliveredRental(2200, 2200);

    // Before the fix only the walk-in till wrote to sales, so an online
    // rental never appeared in revenue at all.
    expect(Sale::count())->toBe(0);

    $this->actingAs($this->admin)->post("/rentals/{$rentalRequest->id}/return");

    $sale = Sale::first();

    expect($sale)->not->toBeNull()
        ->and((float) $sale->total_amount)->toBe(2200.0)
        ->and((float) $sale->amount_paid)->toBe(2200.0)
        ->and($sale->payment_status)->toBe('fully_paid')
        ->and($sale->status)->toBe('completed');
});

it('ties the sale to the rental by reference', function () {
    $rentalRequest = deliveredRental(1100, 1100);

    $this->actingAs($this->admin)->post("/rentals/{$rentalRequest->id}/return");

    $expected = 'RNT-' . str_pad((string) $rentalRequest->id, 4, '0', STR_PAD_LEFT);

    expect(Sale::first()->tracking_number)->toBe($expected);
});

it('books what was collected, not what was billed', function () {
    $rentalRequest = deliveredRental(2000, 500);

    $this->actingAs($this->admin)->post("/rentals/{$rentalRequest->id}/return");

    $sale = Sale::first();

    // An unpaid balance must not inflate revenue.
    expect((float) $sale->amount_paid)->toBe(500.0)
        ->and((float) $sale->total_amount)->toBe(2000.0)
        ->and($sale->payment_status)->toBe('partially_paid');
});

it('does not book the same rental twice', function () {
    $rentalRequest = deliveredRental(1100, 1100);

    $this->actingAs($this->admin)->post("/rentals/{$rentalRequest->id}/return");
    $this->actingAs($this->admin)->post("/rentals/{$rentalRequest->id}/return");

    expect(Sale::count())->toBe(1);
});

it('still returns the tank when there is nothing to recognise', function () {
    $rentalRequest = deliveredRental(0, 0);

    $this->actingAs($this->admin)->post("/rentals/{$rentalRequest->id}/return");

    expect($rentalRequest->fresh()->status)->toBe('completed')
        ->and(Sale::count())->toBe(0);
});
