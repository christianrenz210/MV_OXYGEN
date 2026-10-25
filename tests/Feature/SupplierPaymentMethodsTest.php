<?php

use App\Models\Supplier;
use App\Models\User;

/**
 * Supplier payment lives on the purchase order.
 *
 * The supplier form used to carry "Payment Information" (accepted methods,
 * GCash name, number and QR), and purchase order payments were limited to
 * those methods. How a supplier is paid is now decided on each purchase
 * order payment, Cash or GCash, so the supplier form no longer asks.
 */

beforeEach(function () {
    $this->admin = User::factory()->create(['role' => 'admin']);
});

it('adds and edits a supplier without any payment information', function () {
    $this->actingAs($this->admin)->post('/suppliers', [
        'name' => 'Gapan Gas Supply', 'plant_name' => 'Main Plant', 'address' => '12 Tinio St, Gapan',
        'contact_person' => 'Rosa Lim', 'contact_number' => '+639171234567', 'email' => 'orders@gapangas.test',
    ])->assertSessionHasNoErrors();

    $supplier = Supplier::sole();

    // Anything still posted for it is ignored, not stored.
    $this->actingAs($this->admin)->put("/suppliers/{$supplier->id}", [
        'name' => 'Gapan Gas Supply Co.', 'address' => '12 Tinio St, Gapan', 'contact_person' => 'Rosa Lim',
        'contact_number' => '+639171234567', 'email' => 'orders@gapangas.test',
        'payment_methods' => ['gcash'], 'gcash_number' => '+639179999999',
    ])->assertSessionHasNoErrors();

    expect($supplier->fresh()->name)->toBe('Gapan Gas Supply Co.')
        ->and($supplier->fresh()->getRawOriginal('gcash_number'))->toBeNull();
});

it('no longer shows Payment Information on the supplier form', function () {
    foreach (['js/pages/suppliers/create.tsx', 'js/pages/suppliers/edit.tsx'] as $page) {
        expect(file_get_contents(resource_path($page)))
            ->not->toContain('SupplierPaymentFields')
            ->not->toContain('payment_methods')
            ->not->toContain('gcash_');
    }
    expect(file_exists(resource_path('js/components/supplier-payment-fields.tsx')))->toBeFalse();
});
