<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Staff check the GCash receipt sent with an order before approving it:
 * confirmed when the amount and reference match, rejected (which cancels the
 * request and warns the customer) when they do not.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('rental_requests', function (Blueprint $table) {
            $table->timestamp('payment_verified_at')->nullable();
            $table->timestamp('payment_rejected_at')->nullable();
            $table->string('payment_rejected_reason', 500)->nullable();
            $table->foreignId('payment_reviewed_by')->nullable()->constrained('users')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('rental_requests', function (Blueprint $table) {
            $table->dropConstrainedForeignId('payment_reviewed_by');
            $table->dropColumn(['payment_verified_at', 'payment_rejected_at', 'payment_rejected_reason']);
        });
    }
};
