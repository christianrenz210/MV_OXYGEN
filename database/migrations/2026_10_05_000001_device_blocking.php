<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Admin → Security: block a device, not just an IP.
 *
 * Every browser carries a random device id (cookie mv_vid, mirrored in its
 * storage). A blocked device stays blocked on any IP; the IPs it turns up on
 * are blocked after it. blocked_ips can also hold a range (45.128.37.0/24),
 * and records whether a block was made by hand or automatically.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('blocked_devices')) {
            Schema::create('blocked_devices', function (Blueprint $table) {
                $table->id();
                $table->string('device_id', 64)->unique();
                $table->string('reason')->nullable();
                $table->string('source', 20)->default('manual');
                $table->foreignId('blocked_by')->nullable()->constrained('users')->nullOnDelete();
                $table->string('last_ip', 45)->nullable();
                $table->text('user_agent')->nullable();
                $table->timestamps();
            });
        }

        Schema::table('blocked_ips', function (Blueprint $table) {
            $table->string('ip', 50)->change();
            if (! Schema::hasColumn('blocked_ips', 'source')) {
                $table->string('source', 20)->default('manual')->after('reason');
            }
            if (! Schema::hasColumn('blocked_ips', 'device_id')) {
                $table->string('device_id', 64)->nullable()->index()->after('source');
            }
        });

        Schema::table('page_visits', function (Blueprint $table) {
            if (! Schema::hasColumn('page_visits', 'device_id')) {
                $table->string('device_id', 64)->nullable()->index()->after('session_id');
            }
        });
    }

    public function down(): void
    {
        Schema::table('page_visits', function (Blueprint $table) {
            $table->dropIndex(['device_id']);
            $table->dropColumn('device_id');
        });
        Schema::table('blocked_ips', function (Blueprint $table) {
            $table->dropIndex(['device_id']);
            $table->dropColumn(['source', 'device_id']);
        });
        Schema::dropIfExists('blocked_devices');
    }
};
