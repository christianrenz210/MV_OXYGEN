<?php

use App\Models\SupplierProduct;
use Illuminate\Database\Migrations\Migration;

/**
 * Point the products that already existed at their catalogue entry.
 *
 * Every supplier product predates the catalogue, so all of them have a null
 * product_type and therefore no cylinder on screen. Their names were typed by
 * hand but nearly all of them match a board item once case and spacing are
 * ignored, so the link can be made without anyone re-entering them.
 *
 * A name that still does not match — a misspelling such as "Medical Oxygen
 * Meduim" — is deliberately left null rather than guessed at. The artwork
 * accessor falls back to matching the gas word, so those rows still show the
 * right cylinder; someone can tidy the name from the edit dialog, which now
 * offers the catalogue as a dropdown.
 */
return new class extends Migration
{
    public function up(): void
    {
        SupplierProduct::whereNull('product_type')->each(function (SupplierProduct $product) {
            if ($type = $product->resolvedType()) {
                // Timestamps left alone: this is a correction to existing data,
                // not the supplier editing their product.
                $product->timestamps = false;
                $product->update(['product_type' => $type]);
            }
        });
    }

    public function down(): void
    {
        // Nothing to undo safely: we cannot tell a backfilled value from one a
        // supplier picked themselves, and clearing both would lose real input.
    }
};
