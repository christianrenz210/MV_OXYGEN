<?php

use App\Services\RentalQuote;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tank_types', function (Blueprint $table) {
            $table->decimal('content_price', 10, 2)->nullable();
            $table->decimal('deposit_price', 10, 2)->nullable();
        });

        // Import the existing price list once. Requests subsequently read only DB prices.
        foreach (DB::table('tank_types')->get() as $type) {
            $terms = RentalQuote::priceTerms($type->name);
            DB::table('tank_types')->where('id', $type->id)->update([
                'content_price' => $terms['contract'] ?? $type->rental_rate,
                'deposit_price' => $terms['deposit'] ?? config('tanks.minimum_deposit'),
            ]);
        }

        Schema::table('rental_requests', function (Blueprint $table) {
            $table->foreignId('source_rental_id')->nullable()->constrained('rentals')->restrictOnDelete();
        });

        if (DB::getDriverName() === 'mysql') {
            DB::statement("ALTER TABLE rental_requests MODIFY request_type ENUM('rental', 'refill') NOT NULL DEFAULT 'rental'");
        }
    }

    public function down(): void
    {
        // Keep refill in the enum: rolling back must not rewrite historical requests.
        Schema::table('rental_requests', fn (Blueprint $table) => $table->dropConstrainedForeignId('source_rental_id'));
        Schema::table('tank_types', fn (Blueprint $table) => $table->dropColumn(['content_price', 'deposit_price']));
    }
};
