<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Walk-in refills taken at the cashier's counter.
 *
 * Kept apart from rental_requests on purpose: a counter refill has no rental
 * period, no approval and no delivery, and putting it among rental requests
 * would list it under Rentals and count it in the rental reports. Online
 * refill requests (/user/refills) are unchanged.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('counter_refills', function (Blueprint $table) {
            $table->id();
            $table->string('tracking_number', 32)->unique();
            $table->foreignId('customer_id')->nullable()->constrained('customers')->nullOnDelete();
            $table->string('customer_name');
            $table->string('contact_number', 20)->nullable();
            // walk_in: brought to the counter. collected: the customer called and a rider picked the tank up.
            $table->string('arrival', 20)->default('walk_in');
            // [{tank_type, size, fill_litres, quantity, unit_price, subtotal}]
            $table->json('lines');
            $table->unsignedInteger('quantity');
            $table->decimal('total', 12, 2);
            $table->string('payment_method', 10);
            $table->decimal('amount_paid', 12, 2);
            $table->decimal('cash_tendered', 12, 2)->nullable();
            $table->decimal('change_amount', 12, 2)->nullable();
            $table->string('gcash_reference')->nullable();
            $table->foreignId('cashier_shift_id')->nullable()->constrained('cashier_shifts')->nullOnDelete();
            $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->index('created_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('counter_refills');
    }
};
