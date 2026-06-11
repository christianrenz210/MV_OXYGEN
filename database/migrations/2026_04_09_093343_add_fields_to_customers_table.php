<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Columns already exist in create_customers_table migration
    }

    public function down(): void
    {
        // Columns are part of the original schema, nothing to drop
    }
};
