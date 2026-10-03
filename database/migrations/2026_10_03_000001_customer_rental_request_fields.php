<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Section L — what the customer's Request a Rental form now records.
 *
 * Fulfillment Method was validated but never saved; the period, deposit and
 * total were never stored at all (the period was hard-coded to seven days).
 * Every column is nullable or defaulted, so older requests are untouched
 * and keep billing exactly as before.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('rental_requests', function (Blueprint $table) {
            if (! Schema::hasColumn('rental_requests', 'fulfillment_method')) {
                $table->string('fulfillment_method', 20)->nullable()->after('address');
            }
            if (! Schema::hasColumn('rental_requests', 'alternate_contact_number')) {
                $table->string('alternate_contact_number', 20)->nullable()->after('contact_number');
            }
            if (! Schema::hasColumn('rental_requests', 'landmark')) {
                $table->string('landmark')->nullable()->after('fulfillment_method');
            }
            if (! Schema::hasColumn('rental_requests', 'preferred_delivery_at')) {
                $table->dateTime('preferred_delivery_at')->nullable()->after('landmark');
            }
            if (! Schema::hasColumn('rental_requests', 'rental_charge')) {
                $table->decimal('rental_charge', 10, 2)->nullable()->after('delivery_fee');
            }
            if (! Schema::hasColumn('rental_requests', 'security_deposit')) {
                $table->decimal('security_deposit', 10, 2)->default(0)->after('rental_charge');
            }
            if (! Schema::hasColumn('rental_requests', 'estimated_total')) {
                $table->decimal('estimated_total', 10, 2)->nullable()->after('security_deposit');
            }
            if (! Schema::hasColumn('rental_requests', 'terms_accepted_at')) {
                $table->dateTime('terms_accepted_at')->nullable()->after('estimated_total');
            }
        });

        // Older requests: the form stored "Pickup at Store" as the address
        // when the customer chose pickup, which is the only trace left.
        DB::table('rental_requests')->whereNull('fulfillment_method')->update([
            'fulfillment_method' => DB::raw("CASE WHEN address IN ('Pickup at Store', 'Pickup') THEN 'pickup' ELSE 'delivery' END"),
        ]);
    }

    public function down(): void
    {
        Schema::table('rental_requests', function (Blueprint $table) {
            $table->dropColumn([
                'fulfillment_method', 'alternate_contact_number', 'landmark', 'preferred_delivery_at',
                'rental_charge', 'security_deposit', 'estimated_total', 'terms_accepted_at',
            ]);
        });
    }
};
