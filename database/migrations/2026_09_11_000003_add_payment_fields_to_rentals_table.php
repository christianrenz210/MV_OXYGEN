<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('rentals', function (Blueprint $table) {
            $table->enum('payment_type', ['partial', 'full'])->nullable()->after('deposit_type');
            $table->decimal('cash_amount', 10, 2)->nullable()->after('deposit_amount');
            $table->decimal('change_amount', 10, 2)->nullable()->after('cash_amount');
        });
    }

    public function down(): void
    {
        Schema::table('rentals', function (Blueprint $table) {
            $table->dropColumn(['payment_type', 'cash_amount', 'change_amount']);
        });
    }
};
