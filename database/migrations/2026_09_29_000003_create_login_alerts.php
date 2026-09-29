<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * "Was this you?" — a customer account signed in on a second device.
 *
 * A row is written when a customer finishes signing in while the account is
 * still active in another session. The other devices show it and the owner
 * answers: confirmed, or denied — which signs every other device out and
 * holds the account until the password is changed
 * (users.password_change_required_at).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('login_alerts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            // The new device's session, so that device is never asked about itself.
            $table->string('session_id');
            $table->string('ip_address', 45)->nullable();
            $table->text('user_agent')->nullable();
            $table->string('status')->default('pending');
            $table->timestamp('responded_at')->nullable();
            $table->timestamps();

            $table->index(['user_id', 'status']);
        });

        Schema::table('users', function (Blueprint $table) {
            $table->timestamp('password_change_required_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn('password_change_required_at');
        });

        Schema::dropIfExists('login_alerts');
    }
};
