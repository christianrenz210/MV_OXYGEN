<?php

use App\Models\Supplier;
use App\Models\User;
use Inertia\Testing\AssertableInertia;

/**
 * Payment Information on the supplier form.
 *
 * The GCash fields sat in the form unconditionally, so every supplier was
 * asked for a GCash name, number and QR whether or not they take GCash, and
 * nothing on the record said which methods actually applied. The panelists
 * asked for them to move under Payment Information and become conditional.
 */

beforeEach(function () {
    $this->admin = User::factory()->create(['role' => 'admin']);
});

function supplierForm(array $overrides = []): array
{
    return array_merge([
        'name' => 'Gapan Gas Supply',
        'plant_name' => 'Main Plant',
        'address' => '12 Tinio St, Gapan',
        'contact_person' => 'Rosa Lim',
        'contact_number' => '+639171234567',
        'email' => 'orders@gapangas.test',
        'payment_methods' => ['cash'],
    ], $overrides);
}

it('records how a supplier is paid', function () {
    $this->actingAs($this->admin)->post('/suppliers', supplierForm());

    expect(Supplier::first()->payment_methods)->toBe(['cash']);
    expect(Supplier::first()->acceptsGcash())->toBeFalse();
});

it('demands at least one payment method', function () {
    $this->actingAs($this->admin)
        ->post('/suppliers', supplierForm(['payment_methods' => []]))
        ->assertSessionHasErrors('payment_methods');

    expect(Supplier::count())->toBe(0);
});

it('refuses a payment method the purchase orders cannot settle', function () {
    $this->actingAs($this->admin)
        ->post('/suppliers', supplierForm(['payment_methods' => ['bitcoin']]))
        ->assertSessionHasErrors('payment_methods.0');
});

it('requires the GCash details when GCash is one of the methods', function () {
    $this->actingAs($this->admin)
        ->post('/suppliers', supplierForm(['payment_methods' => ['cash', 'gcash']]))
        ->assertSessionHasErrors(['gcash_name', 'gcash_number']);
});

it('accepts a supplier paid by GCash with their details', function () {
    $this->actingAs($this->admin)->post('/suppliers', supplierForm([
        'payment_methods' => ['cash', 'gcash'],
        'gcash_name' => 'Rosa Lim',
        'gcash_number' => '+639171234567',
    ]));

    $supplier = Supplier::first();

    expect($supplier->acceptsGcash())->toBeTrue();
    expect($supplier->gcash_name)->toBe('Rosa Lim');
});

it('rejects GCash details from a supplier who does not take GCash', function () {
    // The form hides the fields, so a value arriving without GCash selected
    // did not come from the form.
    $this->actingAs($this->admin)
        ->post('/suppliers', supplierForm([
            'payment_methods' => ['cash'],
            'gcash_name' => 'Rosa Lim',
        ]))
        ->assertSessionHasErrors('gcash_name');
});

it('lets a supplier stop taking GCash', function () {
    $this->actingAs($this->admin)->post('/suppliers', supplierForm([
        'payment_methods' => ['cash', 'gcash'],
        'gcash_name' => 'Rosa Lim',
        'gcash_number' => '+639171234567',
    ]));

    $supplier = Supplier::first();

    $this->actingAs($this->admin)->put("/suppliers/{$supplier->id}", supplierForm([
        'payment_methods' => ['cash'],
    ]));

    expect($supplier->fresh()->acceptsGcash())->toBeFalse();
});

/**
 * The QR is a base64 data URI on the supplier row. The list renders no image,
 * so sending it would put a whole picture into every row of every page load.
 */
it('keeps the GCash QR out of the supplier list', function () {
    Supplier::create(supplierForm([
        'payment_methods' => ['cash', 'gcash'],
        'gcash_name' => 'Rosa Lim',
        'gcash_number' => '+639171234567',
        'gcash_qr' => 'data:image/png;base64,' . str_repeat('A', 5000),
    ]));

    $this->actingAs($this->admin)->get('/suppliers')
        ->assertInertia(fn (AssertableInertia $page) => $page
            // Absent entirely, not merely null: the column is never selected.
            ->missing('suppliers.0.gcash_qr')
            // The rest of the payment details still travel; only the image does not.
            ->where('suppliers.0.gcash_name', 'Rosa Lim')
        );
});

it('hands the form the methods purchase orders support', function () {
    $this->actingAs($this->admin)->get('/suppliers/create')
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('paymentMethods', ['cash' => 'Cash', 'gcash' => 'GCash'])
        );
});

/**
 * The fields must be behind the Payment Information heading and conditional,
 * which is the whole point of the row. Inertia returns a shell, so this reads
 * the component source.
 */
it('shows the GCash fields only when GCash is chosen', function () {
    $source = file_get_contents(resource_path('js/components/supplier-payment-fields.tsx'));

    expect(str_contains($source, 'Payment Information'))->toBeTrue('no Payment Information heading');
    expect(str_contains($source, '{acceptsGcash && ('))->toBeTrue('the GCash fields are unconditional');

    foreach (['pages/suppliers/create.tsx', 'pages/suppliers/edit.tsx'] as $form) {
        $form_source = file_get_contents(resource_path("js/{$form}"));
        expect(str_contains($form_source, 'SupplierGcashFields'))
            ->toBeFalse("{$form} still renders the GCash fields directly");
    }
});
