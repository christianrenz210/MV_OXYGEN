<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Supplier products were free text: a supplier typed whatever name they liked,
 * so the same cylinder could be stocked as "Med Oxygen Big", "medical oxygen
 * big" and "MED OX BIG" without the system noticing.
 *
 * This records which item from the shop's price board was actually picked.
 *
 * One column, not two: capacity is part of the item name on that board — an
 * "Argon Big" is the whole product, not an argon at some litre size — so there
 * is nothing separate to store. The cylinder artwork and the height it is
 * drawn at are both derived from this one value through config/tanks.php, so
 * a picture can never drift out of step with the product it belongs to.
 *
 * Nullable because rows created before this migration have no catalogue entry.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('supplier_products', function (Blueprint $table) {
            $table->string('product_type')->nullable()->after('product_name');
        });
    }

    public function down(): void
    {
        Schema::table('supplier_products', function (Blueprint $table) {
            $table->dropColumn('product_type');
        });
    }
};
