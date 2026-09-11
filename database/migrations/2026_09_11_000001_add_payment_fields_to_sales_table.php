<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('sales', function (Blueprint $table) {
            $table->enum('payment_type', ['partial', 'full'])->default('full')->after('payment_method');
            $table->decimal('amount_paid', 10, 2)->default(0)->after('total_amount');
            $table->decimal('cash_amount', 10, 2)->nullable()->after('amount_paid');
            $table->decimal('change_amount', 10, 2)->nullable()->after('cash_amount');
            $table->enum('payment_status', ['unpaid', 'partially_paid', 'fully_paid'])->default('fully_paid')->after('status');
        });

        // Backfill existing sales as fully paid (they predate partial-payment support).
        DB::table('sales')->update([
            'amount_paid' => DB::raw('total_amount'),
            'payment_status' => 'fully_paid',
            'payment_type' => 'full',
        ]);
    }

    public function down(): void
    {
        Schema::table('sales', function (Blueprint $table) {
            $table->dropColumn(['payment_type', 'amount_paid', 'cash_amount', 'change_amount', 'payment_status']);
        });
    }
};
