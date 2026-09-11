<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::table('purchase_orders')->where('payment_method', 'cash_on_delivery')->update(['payment_method' => 'cash']);

        if (DB::getDriverName() === 'mysql') {
            DB::statement("ALTER TABLE purchase_orders MODIFY payment_method ENUM('cash', 'gcash') NOT NULL DEFAULT 'cash'");
        }
    }

    public function down(): void
    {
        if (DB::getDriverName() === 'mysql') {
            DB::statement("ALTER TABLE purchase_orders MODIFY payment_method ENUM('cash', 'gcash', 'cash_on_delivery') NOT NULL DEFAULT 'cash_on_delivery'");
        }
    }
};
