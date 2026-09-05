<?php

use App\Models\Activity;
use App\Models\Customer;
use App\Models\Rental;
use App\Models\RentalRequest;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

beforeEach(function () {
    $this->rider = User::factory()->create(['role' => 'rider']);
    $customer = Customer::create([
        'name' => 'Test Customer',
        'contact_number' => '09123456789',
        'address' => 'Test Address',
        'status' => 'active',
        'join_date' => now()->format('Y-m-d'),
    ]);
    $this->rentalRequest = RentalRequest::create([
        'customer_id' => $customer->id,
        'request_type' => 'rental',
        'tank_type' => 'Oxygen Tank 50L',
        'quantity' => 1,
        'start_date' => now()->format('Y-m-d'),
        'end_date' => now()->addDays(7)->format('Y-m-d'),
        'purpose' => 'test',
        'contact_number' => '09123456789',
        'address' => 'Test Address',
        'status' => 'in_transit',
        'rider_id' => $this->rider->id,
        'tracking_number' => 'MV-TEST123',
        'current_lat' => 14.5995,
        'current_lng' => 120.9842,
    ]);

    Rental::create([
        'rental_request_id' => $this->rentalRequest->id,
        'customer_id' => $customer->id,
        'start_date' => now()->format('Y-m-d'),
        'end_date' => now()->addDays(7)->format('Y-m-d'),
        'status' => 'pending',
        'deposit_amount' => 0,
        'deposit_status' => 'paid',
    ]);
});

it('captures proof of delivery when a rider delivers', function () {
    Storage::fake('public');

    $this->actingAs($this->rider)->post("/rider/deliveries/{$this->rentalRequest->id}/deliver", [
        'pod_signed_by' => 'Juan Dela Cruz',
        'pod_notes' => 'Left at the front door',
    ])->assertRedirect();

    $this->rentalRequest->refresh();

    expect($this->rentalRequest->status)->toBe('delivered');
    expect($this->rentalRequest->pod_signed_by)->toBe('Juan Dela Cruz');
    expect($this->rentalRequest->pod_notes)->toBe('Left at the front door');
    expect($this->rentalRequest->pod_delivered_at)->not->toBeNull();

    expect($this->rentalRequest->rental->status)->toBe('active');

    expect(Activity::where('rental_request_id', $this->rentalRequest->id)
        ->where('action', 'delivery_completed')->count())->toBe(1);
});

it('rejects non-image proof of delivery uploads', function () {
    Storage::fake('public');

    $this->actingAs($this->rider)->post("/rider/deliveries/{$this->rentalRequest->id}/deliver", [
        'pod_signed_by' => 'Juan Dela Cruz',
        'pod_photo' => UploadedFile::fake()->create('notes.txt', 100),
    ])->assertSessionHasErrors('pod_photo');

    expect($this->rentalRequest->fresh()->status)->toBe('in_transit');
});

it('requires pod_signed_by when delivering', function () {
    Storage::fake('public');

    $this->actingAs($this->rider)->post("/rider/deliveries/{$this->rentalRequest->id}/deliver", [
        'pod_signed_by' => '',
    ])->assertSessionHasErrors('pod_signed_by');

    expect($this->rentalRequest->fresh()->status)->toBe('in_transit');
});

it('blocks unauthorized riders from delivering', function () {
    Storage::fake('public');

    $otherRider = User::factory()->create(['role' => 'rider']);

    $this->actingAs($otherRider)
        ->post("/rider/deliveries/{$this->rentalRequest->id}/deliver", [
            'pod_signed_by' => 'Test',
        ])->assertStatus(403);
});
