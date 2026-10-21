<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Google's profile-picture URLs are not always short: a custom photo can
 * come back over 1,000 characters, which varchar(500) refused, failing
 * "Complete your account" with a 500.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->text('google_avatar')->nullable()->change();
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('google_avatar', 500)->nullable()->change();
        });
    }
};
