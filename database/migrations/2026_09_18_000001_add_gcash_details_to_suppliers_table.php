<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * GCash details we pay a supplier with.
 *
 * The QR is kept as a data URI in the database rather than an uploaded file:
 * the app runs on a read-only filesystem where uploads do not survive between
 * requests, so a stored path would break as soon as it was written.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('suppliers', function (Blueprint $table) {
            // The account name as GCash prints it on a receipt — this is what
            // the receipt check matches against, not our internal supplier name.
            $table->string('gcash_name')->nullable()->after('contact_number');
            $table->string('gcash_number', 20)->nullable()->after('gcash_name');
            $table->text('gcash_qr')->nullable()->after('gcash_number');
        });
    }

    public function down(): void
    {
        Schema::table('suppliers', function (Blueprint $table) {
            $table->dropColumn(['gcash_name', 'gcash_number', 'gcash_qr']);
        });
    }
};
