<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        if (DB::getDriverName() === 'mysql') {
            DB::statement("ALTER TABLE rental_requests MODIFY status ENUM('pending', 'approved', 'preparing', 'in_transit', 'delivered', 'rejected', 'completed', 'canceled') NOT NULL DEFAULT 'pending'");
        }
    }

    public function down(): void
    {
        if (DB::getDriverName() === 'mysql') {
            DB::statement("UPDATE rental_requests SET status = 'approved' WHERE status = 'preparing'");
            DB::statement("ALTER TABLE rental_requests MODIFY status ENUM('pending', 'approved', 'in_transit', 'delivered', 'rejected', 'completed', 'canceled') NOT NULL DEFAULT 'pending'");
        }
    }
};
