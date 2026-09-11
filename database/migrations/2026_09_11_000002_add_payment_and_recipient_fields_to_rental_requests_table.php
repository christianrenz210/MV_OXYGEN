<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('rental_requests', function (Blueprint $table) {
            $table->string('recipient_name')->nullable()->after('customer_id');
            $table->enum('payment_type', ['partial', 'full'])->nullable()->after('delivery_fee');
            $table->string('payment_method')->nullable()->after('payment_type');
            $table->decimal('amount_paid', 10, 2)->default(0)->after('payment_method');
            $table->decimal('cash_amount', 10, 2)->nullable()->after('amount_paid');
            $table->string('reference_number')->nullable()->after('cash_amount');
        });
    }

    public function down(): void
    {
        Schema::table('rental_requests', function (Blueprint $table) {
            $table->dropColumn(['recipient_name', 'payment_type', 'payment_method', 'amount_paid', 'cash_amount', 'reference_number']);
        });
    }
};
