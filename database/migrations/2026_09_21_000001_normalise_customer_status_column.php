<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Make customers.status a plain string on every driver.
 *
 * It was created as enum('active','inactive'). A later migration tried to widen
 * it to include 'archived' using Postgres `DROP CONSTRAINT` syntax, which does
 * nothing on MySQL and is skipped outright on sqlite. MySQL ended up accepting
 * 'archived' anyway, but sqlite still rejects it — so the archive feature could
 * never be exercised by the test suite, and any sqlite environment would break
 * the moment someone archived a customer.
 *
 * A string column behaves the same on all three drivers. The allowed values are
 * already enforced where they matter, in CustomerController's validation rules.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('customers', function (Blueprint $table) {
            $table->string('status', 20)->default('active')->change();
        });
    }

    public function down(): void
    {
        // Anything archived would violate the narrower enum, so park those rows
        // back on 'inactive' before restoring it.
        \Illuminate\Support\Facades\DB::table('customers')
            ->where('status', 'archived')
            ->update(['status' => 'inactive']);

        Schema::table('customers', function (Blueprint $table) {
            $table->enum('status', ['active', 'inactive'])->default('active')->change();
        });
    }
};
