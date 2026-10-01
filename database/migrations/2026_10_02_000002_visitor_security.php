<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Admin → Security: each page a visitor (not signed in) opens, kept 30 days,
 * and the IP addresses the admin has blocked.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('page_visits')) {
            Schema::create('page_visits', function (Blueprint $t) {
                $t->id();
                $t->string('ip', 45);
                $t->string('session_id')->nullable();
                $t->string('method', 10);
                $t->string('path', 500);
                $t->smallInteger('status');
                $t->text('user_agent')->nullable();
                $t->string('referer', 500)->nullable();
                $t->boolean('is_bot')->default(false);
                $t->timestamp('created_at')->useCurrent();
                $t->index('created_at');
                $t->index(['ip', 'created_at']);
            });
        }

        if (! Schema::hasTable('blocked_ips')) {
            Schema::create('blocked_ips', function (Blueprint $t) {
                $t->id();
                $t->string('ip', 45)->unique();
                $t->string('reason')->nullable();
                $t->foreignId('blocked_by')->nullable()->constrained('users')->nullOnDelete();
                $t->timestamps();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('blocked_ips');
        Schema::dropIfExists('page_visits');
    }
};
