<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Record how each supplier is actually paid.
 *
 * The suppliers table carried gcash_name, gcash_number and gcash_qr with
 * nothing saying whether GCash is used at all, so the form asked every
 * supplier for GCash details whether or not they take it. The panelists asked
 * for the payment fields to become conditional, which needs somewhere to
 * record the condition.
 *
 * Stored as a list rather than a boolean because purchase orders already
 * accept more than one method, and the panelists' own purchase-order notes ask
 * for Bank Transfer and Other later. A list takes those without a second
 * migration.
 *
 * Backfilled to reflect what is already on the row: a supplier with GCash
 * details recorded is one that takes GCash.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('suppliers', function (Blueprint $table) {
            $table->json('payment_methods')->nullable()->after('gcash_qr');
        });

        DB::table('suppliers')->update(['payment_methods' => json_encode(['cash'])]);

        DB::table('suppliers')
            ->where(function ($q) {
                $q->whereNotNull('gcash_number')->orWhereNotNull('gcash_name');
            })
            ->update(['payment_methods' => json_encode(['cash', 'gcash'])]);
    }

    public function down(): void
    {
        Schema::table('suppliers', function (Blueprint $table) {
            $table->dropColumn('payment_methods');
        });
    }
};
