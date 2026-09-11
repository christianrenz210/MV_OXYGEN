<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::table('rental_requests')->where('request_type', 'refill')->update(['request_type' => 'rental']);
        DB::table('transactions')->where('transaction_type', 'Refill')->update(['transaction_type' => 'Returned']);

        if (DB::getDriverName() === 'mysql') {
            DB::statement("ALTER TABLE rental_requests MODIFY request_type ENUM('rental') NOT NULL DEFAULT 'rental'");
            DB::statement("ALTER TABLE transactions MODIFY transaction_type ENUM('Rent', 'Returned') NOT NULL");
        }
    }

    public function down(): void
    {
        if (DB::getDriverName() === 'mysql') {
            DB::statement("ALTER TABLE rental_requests MODIFY request_type ENUM('rental', 'refill') NOT NULL DEFAULT 'rental'");
            DB::statement("ALTER TABLE transactions MODIFY transaction_type ENUM('Rent', 'Returned', 'Refill') NOT NULL");
        }
    }
};
