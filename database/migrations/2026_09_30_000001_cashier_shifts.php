<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Cashier shifts, and counter rentals as real rentals.
 *
 * The till kept its shift only in the browser session — no ID, no opening
 * cash, nothing to count against at the end. A shift is now a row: who,
 * when, the opening cash, and at the end the expected cash, the counted cash
 * and the difference.
 *
 * A counter checkout now creates an ordinary rental request marked
 * source = counter, so it has Tank IDs and a due date and comes back through
 * "Mark as Returned". Payments taken at the till carry the shift, which is
 * what the end-of-shift cash count adds up.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('cashier_shifts', function (Blueprint $table) {
            $table->id();
            $table->string('code')->unique();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->dateTime('started_at');
            $table->decimal('opening_cash', 12, 2)->default(0);
            $table->dateTime('ended_at')->nullable();
            $table->decimal('expected_cash', 12, 2)->nullable();
            $table->decimal('counted_cash', 12, 2)->nullable();
            $table->decimal('difference', 12, 2)->nullable();
            $table->text('notes')->nullable();
            $table->timestamps();

            $table->index(['user_id', 'ended_at']);
        });

        Schema::table('rental_requests', function (Blueprint $table) {
            $table->string('source')->default('online');
            $table->foreignId('cashier_shift_id')->nullable()->constrained('cashier_shifts')->nullOnDelete();
        });

        Schema::table('deposits', function (Blueprint $table) {
            $table->foreignId('cashier_shift_id')->nullable()->constrained('cashier_shifts')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('deposits', function (Blueprint $table) {
            $table->dropConstrainedForeignId('cashier_shift_id');
        });

        Schema::table('rental_requests', function (Blueprint $table) {
            $table->dropConstrainedForeignId('cashier_shift_id');
            $table->dropColumn('source');
        });

        Schema::dropIfExists('cashier_shifts');
    }
};
