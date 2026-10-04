<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Admin → Security: "Philippines only" and "Block VPN and server IPs".
 *
 * security_settings holds the two switches (both off by default); ip_checks
 * remembers each IP's VPN lookup for 30 days; staff_devices are browsers that
 * have signed in to a staff account and are never refused by the switches;
 * page_visits records why a visit was refused.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('security_settings')) {
            Schema::create('security_settings', function (Blueprint $table) {
                $table->id();
                $table->string('key', 50)->unique();
                $table->string('value')->nullable();
                $table->foreignId('updated_by')->nullable()->constrained('users')->nullOnDelete();
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('ip_checks')) {
            Schema::create('ip_checks', function (Blueprint $table) {
                $table->id();
                $table->string('ip', 45)->unique();
                $table->string('country', 2)->nullable();
                $table->boolean('is_vpn')->default(false);
                $table->string('vpn_type', 40)->nullable();
                $table->string('provider')->nullable();
                $table->timestamp('checked_at')->index();
            });
        }

        if (! Schema::hasTable('staff_devices')) {
            Schema::create('staff_devices', function (Blueprint $table) {
                $table->id();
                $table->string('device_id', 64)->unique();
                $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
                $table->timestamp('last_seen_at')->nullable();
                $table->timestamps();
            });
        }

        Schema::table('page_visits', function (Blueprint $table) {
            if (! Schema::hasColumn('page_visits', 'refused_reason')) {
                $table->string('refused_reason', 20)->nullable()->after('status');
            }
        });
    }

    public function down(): void
    {
        Schema::table('page_visits', function (Blueprint $table) {
            $table->dropColumn('refused_reason');
        });
        Schema::dropIfExists('staff_devices');
        Schema::dropIfExists('ip_checks');
        Schema::dropIfExists('security_settings');
    }
};
