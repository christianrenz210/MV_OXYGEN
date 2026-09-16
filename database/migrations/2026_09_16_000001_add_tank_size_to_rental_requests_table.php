<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('rental_requests', function (Blueprint $table) {
            // Comma-separated to stay parallel with tank_type, which holds one
            // entry per tank selected on the request.
            $table->string('tank_size')->nullable()->after('tank_type');
        });
    }

    public function down(): void
    {
        Schema::table('rental_requests', function (Blueprint $table) {
            $table->dropColumn('tank_size');
        });
    }
};
