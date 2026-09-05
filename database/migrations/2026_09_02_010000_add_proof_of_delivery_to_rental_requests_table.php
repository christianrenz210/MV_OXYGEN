<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::table('rental_requests', function (Blueprint $table) {
            $table->string('pod_photo')->nullable()->after('location_updated_at');
            $table->string('pod_signed_by')->nullable()->after('pod_photo');
            $table->text('pod_notes')->nullable()->after('pod_signed_by');
            $table->timestamp('pod_delivered_at')->nullable()->after('pod_notes');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('rental_requests', function (Blueprint $table) {
            $table->dropColumn(['pod_photo', 'pod_signed_by', 'pod_notes', 'pod_delivered_at']);
        });
    }
};
