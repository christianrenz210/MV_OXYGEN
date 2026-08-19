<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        if (DB::getDriverName() !== 'sqlite') {
            DB::statement('ALTER TABLE rental_requests DROP CONSTRAINT IF EXISTS rental_requests_status_check');
            DB::statement("ALTER TABLE rental_requests ADD CONSTRAINT rental_requests_status_check CHECK (status IN ('pending', 'approved', 'in_transit', 'delivered', 'rejected', 'completed', 'canceled'))");
        }
    }

    public function down(): void
    {
        if (DB::getDriverName() !== 'sqlite') {
            DB::statement('ALTER TABLE rental_requests DROP CONSTRAINT IF EXISTS rental_requests_status_check');
            DB::statement("ALTER TABLE rental_requests ADD CONSTRAINT rental_requests_status_check CHECK (status IN ('pending', 'approved', 'rejected', 'completed', 'canceled'))");
        }
    }
};
