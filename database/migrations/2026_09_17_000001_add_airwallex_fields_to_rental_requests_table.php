<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('rental_requests', function (Blueprint $table) {
            // Airwallex payment intent backing this request's online payment.
            $table->string('payment_intent_id')->nullable()->after('reference_number');
            // Last status Airwallex reported, e.g. SUCCEEDED / REQUIRES_PAYMENT_METHOD.
            $table->string('payment_intent_status')->nullable()->after('payment_intent_id');
            // Set only when Airwallex confirms the money actually landed.
            $table->timestamp('paid_at')->nullable()->after('payment_intent_status');

            $table->index('payment_intent_id');
        });
    }

    public function down(): void
    {
        Schema::table('rental_requests', function (Blueprint $table) {
            $table->dropIndex(['payment_intent_id']);
            $table->dropColumn(['payment_intent_id', 'payment_intent_status', 'paid_at']);
        });
    }
};
