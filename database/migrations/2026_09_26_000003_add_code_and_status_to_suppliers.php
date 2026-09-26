<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Give suppliers an identifier of their own and a status that can say more
 * than yes/no.
 *
 * `is_active` is a boolean, so there was nowhere to record that a supplier had
 * been retired rather than merely switched off, and no room for the reason.
 * The panelists asked for Delete to become Archive, which needs both.
 *
 * `is_active` is deliberately kept. Several places still read it — notably
 * SupplierOrderController, which lists suppliers to order from — and the model
 * keeps it in step with `status`. Migrating those readers is a separate tidy-up.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('suppliers', function (Blueprint $table) {
            $table->string('supplier_code')->nullable()->unique()->after('id');
            $table->string('status')->default('active')->after('is_active');
            $table->string('status_reason')->nullable()->after('status');
        });

        // Existing rows: carry the boolean over, then derive each code from
        // the primary key, exactly as Supplier::codeFor() does for new rows.
        // Numbering them 1..n by creation order instead would give existing
        // suppliers codes on a different scheme from every later one.
        DB::table('suppliers')->where('is_active', false)->update(['status' => 'inactive']);

        foreach (DB::table('suppliers')->orderBy('id')->pluck('id') as $id) {
            DB::table('suppliers')->where('id', $id)->update([
                'supplier_code' => 'SUP-' . str_pad((string) $id, 4, '0', STR_PAD_LEFT),
            ]);
        }
    }

    public function down(): void
    {
        Schema::table('suppliers', function (Blueprint $table) {
            $table->dropColumn(['supplier_code', 'status', 'status_reason']);
        });
    }
};
