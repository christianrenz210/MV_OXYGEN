<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Tank size and fill amount on a rental request (panel revision #8).
 *
 * The size comes from the tank type's name (Argon Small / Argon Big,
 * App\Support\TankSize); the fill amount is what the customer picked for it.
 * tank_size keeps the readable text ("Small – 10,000 L") every page shows.
 */
return new class extends Migration
{
    public function up(): void
    {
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
    }
};
