<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Tank sizes (panel revision #8).
 *
 * tanks.size: each cylinder is small, standard or big (config('tanks.sizes')).
 * Existing cylinders start with no size: staff set it on the Inventory page.
 * Until then they are not counted for any size, so a request cannot be
 * promised a cylinder of the wrong size.
 *
 * rental_requests.tank_size_key / tank_fill_litres: the size and the fill the
 * customer picked. tank_size keeps the readable text ("Standard – 10,000 L")
 * every page already shows.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tanks', function (Blueprint $table) {
            $table->string('size', 20)->nullable()->after('tank_type_id');
            $table->index(['tank_type', 'size', 'status']);
        });

        Schema::table('rental_requests', function (Blueprint $table) {
            $table->string('tank_size_key', 20)->nullable()->after('tank_size');
            $table->unsignedInteger('tank_fill_litres')->nullable()->after('tank_size_key');
        });
    }

    public function down(): void
    {
        Schema::table('rental_requests', function (Blueprint $table) {
            $table->dropColumn(['tank_size_key', 'tank_fill_litres']);
        });

        Schema::table('tanks', function (Blueprint $table) {
            $table->dropIndex(['tank_type', 'size', 'status']);
            $table->dropColumn('size');
        });
    }
};
