<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * A selfie taken when the cashier starts a shift, as proof of who timed in.
 *
 * Holds a StoredImage path ("media/{key}"), like the other uploads, because
 * Vercel's disk is read-only. Nullable: shifts opened before this have none.
 *
 * Production (Vercel skips migrations) — run by hand in Supabase:
 *   alter table cashier_shifts add column if not exists start_selfie varchar(255) null;
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('cashier_shifts', function (Blueprint $table) {
            $table->string('start_selfie')->nullable()->after('opening_cash');
        });
    }

    public function down(): void
    {
        Schema::table('cashier_shifts', function (Blueprint $table) {
            $table->dropColumn('start_selfie');
        });
    }
};
