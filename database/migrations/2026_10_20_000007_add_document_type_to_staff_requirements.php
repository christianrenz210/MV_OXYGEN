<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Which kind of document was uploaded for a requirement that accepts
 * several — the Valid ID: PhilID, passport, driver's license…
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('staff_requirements', function (Blueprint $table) {
            $table->string('document_type', 100)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('staff_requirements', function (Blueprint $table) {
            $table->dropColumn('document_type');
        });
    }
};
