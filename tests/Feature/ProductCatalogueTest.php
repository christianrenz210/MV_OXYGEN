<?php

use App\Models\Supplier;
use App\Models\SupplierProduct;
use App\Models\Tank;
use App\Models\User;

/**
 * The supplier catalogue is the shop's own price board. Capacity is part of an
 * item's name there — an "Argon Big" is the whole product, not an argon at
 * some litre size — so there is no separate size field to test.
 *
 * Artwork is never stored on a row; it is derived from the product type. These
 * tests are what guarantee a saved product cannot end up showing a cylinder
 * belonging to a different gas.
 */

function supplierUser(): array
{
    $user = User::factory()->create(['role' => 'supplier']);
    $supplier = Supplier::create([
        'user_id' => $user->id,
        'name' => 'Gapan Gas Supply',
        'contact_person' => 'Rosa Lim',
        'contact_number' => '+639171234567',
        'address' => '12 Tinio St',
        'status' => 'active',
    ]);

    return [$user, $supplier];
}

it('offers the price board, in board order', function () {
    expect(array_keys(config('tanks.catalogue')))->toBe([
        'Argon Small',
        'Argon Big',
        'Nitro Big',
        'Nitro Small',
        'Medical Oxygen Big',
        'Medical Oxygen Medium',
        'Flask Type Standard',
        'Flask Type Small',
        'Industrial Oxygen',
        'Acetylene',
    ]);
});

/**
 * The suppliers table carries one fixed-price column per board item, and
 * Supplier::getFixedPrice() maps the names to those columns. If the catalogue
 * ever spells an item differently the two silently stop lining up, so this
 * pins them together.
 */
it('spells every item the way the supplier price map does', function () {
    // Give the supplier a price on every column so a resolved name returns a
    // figure and an unrecognised one returns null. Spelling "Argon sm" instead
    // of "Argon Small" would silently break the link to the price column.
    $supplier = new Supplier([
        'argon_small_price' => 1100, 'argon_big_price' => 2200, 'nitro_price' => 800,
        'medical_oxygen_big_price' => 550, 'medical_oxygen_medium_price' => 500,
        'flask_type_standard_price' => 350, 'flask_type_small_price' => 300,
        'industrial_oxygen_price' => 550, 'acetylene_price' => 1700,
    ]);

    foreach (array_keys(config('tanks.catalogue')) as $name) {
        expect($supplier->getFixedPrice($name))
            ->not->toBeNull("the supplier price map has no column for '{$name}'");
    }
});

it('draws the right cylinder for each board item', function (string $type, ?string $expected) {
    expect((new SupplierProduct(['product_type' => $type]))->artwork_url)->toBe($expected);
})->with([
    ['Argon Small', '/images/tanks/argon-small.png'],
    ['Argon Big', '/images/tanks/argon-big.png'],
    ['Nitro Big', '/images/tanks/nitrogen-cylinder.png'],
    ['Nitro Small', '/images/tanks/nitrogen-cylinder.png'],
    // The same cylinder as industrial: only the grade of gas inside differs.
    ['Medical Oxygen Big', '/images/tanks/medical-oxygen-big.png'],
    ['Medical Oxygen Medium', '/images/tanks/medical-oxygen-medium.png'],
    ['Industrial Oxygen', '/images/tanks/industrial-oxygen.png'],
    ['Acetylene', '/images/tanks/acetylene-cylinder.png'],
    // No flask drawing supplied yet — a placeholder shows instead.
    ['Flask Type Standard', '/images/tanks/flask-type-standard.png'],
    ['Flask Type Small', '/images/tanks/flask-type-small.png'],
]);

it('ships every artwork the catalogue promises', function () {
    foreach (config('tanks.catalogue') as $name => $entry) {
        if (! $entry['artwork']) {
            continue;
        }
        $path = public_path("images/tanks/{$entry['artwork']}.png");
        expect(file_exists($path))->toBeTrue("missing artwork for {$name}: {$path}");
    }
});

it('draws the smaller variant shorter than its bigger twin', function (string $small, string $big) {
    $a = (new SupplierProduct(['product_type' => $small]))->size_scale;
    $b = (new SupplierProduct(['product_type' => $big]))->size_scale;

    expect($a)->toBeLessThan($b);
})->with([
    ['Argon Small', 'Argon Big'],
    ['Medical Oxygen Medium', 'Medical Oxygen Big'],
    ['Flask Type Small', 'Flask Type Standard'],
    ['Nitro Small', 'Nitro Big'],
]);

it('gives every catalogue item a usable scale', function () {
    foreach (config('tanks.catalogue') as $name => $entry) {
        expect($entry['scale'])->toBeGreaterThan(0.0, "{$name} has no scale");
        expect($entry['scale'])->toBeLessThanOrEqual(1.0, "{$name} is drawn oversized");
    }
});

it('draws an unrecognised product at full height rather than nothing', function () {
    expect((new SupplierProduct(['product_type' => 'Something Else']))->size_scale)->toBe(1.0);
});

it('stores the board item a supplier picked', function () {
    [$user] = supplierUser();

    $this->actingAs($user)->post('/supplier/products', [
        'product_name' => 'Argon Big',
        'product_type' => 'Argon Big',
        'price' => 2200,
        'stock_quantity' => 4,
        'unit' => 'pcs',
    ]);

    $product = SupplierProduct::first();

    expect($product->product_type)->toBe('Argon Big');
    expect($product->artwork_url)->toBe('/images/tanks/argon-big.png');
    expect($product->size_scale)->toBe(1.0);
});

it('refuses an item that is not on the board', function () {
    [$user] = supplierUser();

    $this->actingAs($user)->post('/supplier/products', [
        'product_name' => 'Helium Tank',
        'product_type' => 'Helium',
        'price' => 500,
        'stock_quantity' => 1,
        'unit' => 'pcs',
    ])->assertSessionHasErrors('product_type');

    expect(SupplierProduct::count())->toBe(0);
});

it('accepts a flask item and draws its photo', function () {
    [$user] = supplierUser();

    // A flask is a real board item; its photo arrived on 20 Oct 2026.
    $this->actingAs($user)->post('/supplier/products', [
        'product_name' => 'Flask Type Small',
        'product_type' => 'Flask Type Small',
        'price' => 300,
        'stock_quantity' => 6,
        'unit' => 'pcs',
    ]);

    $product = SupplierProduct::first();

    expect($product->product_type)->toBe('Flask Type Small');
    expect($product->artwork_url)->toBe('/images/tanks/flask-type-small.png');
});

it('keeps a name the supplier typed themselves', function () {
    [$user] = supplierUser();

    $this->actingAs($user)->post('/supplier/products', [
        'product_name' => 'Argon 2200 (house code 41)',
        'product_type' => 'Argon Big',
        'price' => 2200,
        'stock_quantity' => 4,
        'unit' => 'pcs',
    ]);

    expect(SupplierProduct::first()->product_name)->toBe('Argon 2200 (house code 41)');
});

/**
 * Every supplier product predates the catalogue, so all of them arrived with
 * a null product_type and no picture. These cover the two ways a row still
 * gets the right cylinder without anyone re-entering it.
 */

it('shows a cylinder for a product saved before the catalogue existed', function () {
    // product_type null, as every pre-existing row was.
    $product = new SupplierProduct(['product_name' => 'Argon Big']);

    expect($product->resolvedType())->toBe('Argon Big');
    expect($product->artwork_url)->toBe('/images/tanks/argon-big.png');
    expect($product->size_scale)->toBe(1.0);
});

it('matches a hand-typed name whatever its case and spacing', function (string $typed) {
    expect((new SupplierProduct(['product_name' => $typed]))->resolvedType())
        ->toBe('Medical Oxygen Medium');
})->with(['Medical Oxygen Medium', 'medical oxygen medium', 'MEDICAL  OXYGEN  MEDIUM', 'Medical-Oxygen-Medium']);

it('still draws the right gas when the name is misspelled', function () {
    // This exact typo is in the live data. It matches no catalogue item, so
    // it falls back to the gas word rather than showing an empty box.
    $product = new SupplierProduct(['product_name' => 'Medical Oxygen Meduim']);

    expect($product->resolvedType())->toBeNull();
    expect($product->artwork_url)->toBe('/images/tanks/medical-oxygen-medium.png');
    expect($product->size_scale)->toBe(1.0);
});

it('shows no cylinder for something that is not a gas at all', function () {
    expect((new SupplierProduct(['product_name' => 'Delivery Charge']))->artwork_url)->toBeNull();
});

it('prefers the recorded type over the typed name', function () {
    // A supplier renamed their product but picked Argon Big from the dropdown;
    // the recorded choice decides the picture, not the free text.
    $product = new SupplierProduct([
        'product_name' => 'House code 41',
        'product_type' => 'Argon Big',
    ]);

    expect($product->artwork_url)->toBe('/images/tanks/argon-big.png');
});

/**
 * Inventory holds free-text tank types from before the catalogue existed, so
 * artwork there is matched on the gas word rather than looked up exactly.
 */
it('matches artwork for legacy inventory tank types', function (string $type, ?string $expected) {
    expect((new Tank(['tank_type' => $type]))->artwork_url)->toBe($expected);
})->with([
    ['Argon Big', '/images/tanks/argon-big.png'],
    ['Argon Small', '/images/tanks/argon-small.png'],
    ['Medical Oxygen Medium', '/images/tanks/medical-oxygen-medium.png'],
    ['Industrial Oxygen', '/images/tanks/industrial-oxygen.png'],
    ['Nitro', '/images/tanks/nitrogen-cylinder.png'],
    ['Acetylene', '/images/tanks/acetylene-cylinder.png'],
    ['Flask Type Standard', '/images/tanks/flask-type-standard.png'],
]);
