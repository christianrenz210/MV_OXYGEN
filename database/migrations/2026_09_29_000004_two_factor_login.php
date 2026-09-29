<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Two-factor login with an on/off switch, like Facebook.
 *
 * - users.two_factor_enabled: the customer's switch. Defaults ON, so every
 *   existing customer keeps the email code they have always had. Admin is
 *   always on regardless; cashier, rider and supplier never use it.
 * - trusted_devices: "Don't ask again on this device for 30 days". Only a
 *   hash of the cookie's token is kept.
 * - login_code_requests: a code waiting to be typed on a new device, also
 *   shown on the account's other signed-in devices with a "Not me" button.
 *   The code is stored encrypted so those devices can display it.
 */
return new class extends Migration
{
    public function up(): void
    {
        // Guarded: MySQL cannot roll back a half-finished schema change, so a
        // run that failed after this step must be able to run again.
        if (! Schema::hasColumn('users', 'two_factor_enabled')) {
            Schema::table('users', function (Blueprint $table) {
                $table->boolean('two_factor_enabled')->default(true);
            });
        }

        Schema::create('trusted_devices', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('token_hash', 64);
            $table->string('ip_address', 45)->nullable();
            $table->text('user_agent')->nullable();
            $table->timestamp('last_used_at')->nullable();
            // dateTime: MariaDB refuses a NOT NULL timestamp with no default.
            $table->dateTime('expires_at');
            $table->timestamps();

            $table->index('user_id');
        });

        Schema::create('login_code_requests', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->text('code_encrypted');
            // The waiting device's session, so it is never shown its own code.
            $table->string('session_id');
            $table->string('ip_address', 45)->nullable();
            $table->text('user_agent')->nullable();
            $table->string('status')->default('pending');
            $table->dateTime('expires_at');
            $table->timestamps();

            $table->index(['user_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('login_code_requests');
        Schema::dropIfExists('trusted_devices');

        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn('two_factor_enabled');
        });
    }
};
