<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * The GCash receipt screenshot the customer uploaded with the order.
 *
 * Only the reference read off it (by OCR) was ever kept, so an admin checking
 * a GCash order had a number but nothing to compare it against. Holds a
 * StoredImage path ("media/{key}"), like the other uploads, because Vercel's
 * disk is read-only. Nullable: cash orders and older orders have none.
 *
 * Production (Vercel skips migrations) — run by hand in Supabase:
 *   alter table rental_requests add column if not exists payment_receipt varchar(255) null;
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('rental_requests', function (Blueprint $table) {
            $table->string('payment_receipt')->nullable()->after('reference_number');
        });
    }

    public function down(): void
    {
        Schema::table('rental_requests', function (Blueprint $table) {
            $table->dropColumn('payment_receipt');
        });
    }
};
