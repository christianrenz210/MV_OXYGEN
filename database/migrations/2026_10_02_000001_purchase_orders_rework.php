<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Section H — Purchase Orders, panel items 1–85.
 *
 * - `status` becomes the fulfillment status (draft → awaiting_delivery →
 *   partially_received → fully_received → closed; cancelled). Payment keeps
 *   its own `payment_status`.
 * - Every delivery is a receipt (who, when, delivery receipt no.) with lines,
 *   so a received quantity is the sum of what was actually received and can
 *   never pass the ordered amount (the 18/6 bug).
 * - Payments carry a date, reference and optional proof image.
 * - Every step is logged.
 */
return new class extends Migration
{
    private const STATUS_MAP = [
        'pending' => 'awaiting_delivery',
        'order_placed' => 'awaiting_delivery',
        'shipped' => 'awaiting_delivery',
        'partial_received' => 'partially_received',
        'received' => 'fully_received',
    ];

    public function up(): void
    {
        // The old status was an enum plus a CHECK list (added on Postgres and
        // MySQL/MariaDB by 2026_05_02_170000); the new values need a plain column.
        // MySQL has no DROP CONSTRAINT IF EXISTS; it never had this check.
        if (in_array(DB::getDriverName(), ['pgsql', 'mariadb'], true)) {
            DB::statement('ALTER TABLE purchase_orders DROP CONSTRAINT IF EXISTS purchase_orders_status_check');
        }
        if (DB::getDriverName() === 'pgsql') {
            DB::statement("ALTER TABLE purchase_orders ALTER COLUMN status TYPE varchar(30), ALTER COLUMN status SET DEFAULT 'draft'");
        } else {
            Schema::table('purchase_orders', fn (Blueprint $t) => $t->string('status', 30)->default('draft')->change());
        }

        Schema::table('purchase_orders', function (Blueprint $t) {
            if (! Schema::hasColumn('purchase_orders', 'subtotal')) {
                $t->decimal('subtotal', 12, 2)->default(0);
                $t->decimal('additional_charges', 12, 2)->default(0);
                $t->dateTime('issued_at')->nullable();
                $t->dateTime('shipped_at')->nullable();
                $t->dateTime('closed_at')->nullable();
                $t->dateTime('cancelled_at')->nullable();
                $t->text('cancel_reason')->nullable();
            }
        });

        Schema::table('purchase_order_items', function (Blueprint $t) {
            if (! Schema::hasColumn('purchase_order_items', 'line_type')) {
                $t->string('line_type', 20)->default('new_cylinders');
            }
        });

        Schema::table('purchase_order_payments', function (Blueprint $t) {
            if (! Schema::hasColumn('purchase_order_payments', 'paid_at')) {
                $t->dateTime('paid_at')->nullable();
                $t->string('reference_number')->nullable();
                $t->longText('proof_image')->nullable();
                $t->foreignId('recorded_by')->nullable()->constrained('users')->nullOnDelete();
                $t->text('notes')->nullable();
            }
        });

        if (! Schema::hasTable('purchase_order_receipts')) {
            Schema::create('purchase_order_receipts', function (Blueprint $t) {
                $t->id();
                $t->foreignId('purchase_order_id')->constrained()->cascadeOnDelete();
                $t->string('delivery_receipt_no');
                $t->dateTime('received_at');
                $t->foreignId('received_by')->nullable()->constrained('users')->nullOnDelete();
                $t->text('notes')->nullable();
                $t->timestamps();
            });
        }

        if (! Schema::hasTable('purchase_order_receipt_lines')) {
            Schema::create('purchase_order_receipt_lines', function (Blueprint $t) {
                $t->id();
                $t->foreignId('purchase_order_receipt_id')->constrained()->cascadeOnDelete();
                $t->foreignId('purchase_order_item_id')->constrained()->cascadeOnDelete();
                $t->integer('quantity');
                $t->json('tank_ids')->nullable();
                $t->timestamps();
            });
        }

        if (! Schema::hasTable('purchase_order_logs')) {
            Schema::create('purchase_order_logs', function (Blueprint $t) {
                $t->id();
                $t->foreignId('purchase_order_id')->constrained()->cascadeOnDelete();
                $t->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
                $t->string('action', 40);
                $t->text('old_value')->nullable();
                $t->text('new_value')->nullable();
                $t->text('reason')->nullable();
                $t->timestamps();
                $t->index(['purchase_order_id', 'created_at']);
            });
        }

        $this->backfill();
    }

    public function down(): void
    {
        Schema::dropIfExists('purchase_order_logs');
        Schema::dropIfExists('purchase_order_receipt_lines');
        Schema::dropIfExists('purchase_order_receipts');
    }

    private function backfill(): void
    {
        foreach (self::STATUS_MAP as $old => $new) {
            DB::table('purchase_orders')->where('status', $old)->update(['status' => $new]);
        }

        DB::table('purchase_orders')->where('subtotal', 0)->update(['subtotal' => DB::raw('total_amount')]);
        DB::table('purchase_orders')->where('status', '!=', 'draft')->whereNull('issued_at')->update(['issued_at' => DB::raw('created_at')]);
        DB::table('purchase_order_payments')->whereNull('paid_at')->update(['paid_at' => DB::raw('created_at')]);
        DB::table('purchase_order_payments')->whereNull('reference_number')->whereNotNull('gcash_reference')
            ->update(['reference_number' => DB::raw('gcash_reference')]);

        // One receipt for whatever was received before receipts existed, capped
        // at the ordered quantity — this repairs the 18/6 rows.
        $pos = DB::table('purchase_orders')->whereIn('id', DB::table('purchase_order_items')->where('received_quantity', '>', 0)->select('purchase_order_id'))
            ->whereNotExists(fn ($q) => $q->selectRaw('1')->from('purchase_order_receipts')->whereColumn('purchase_order_receipts.purchase_order_id', 'purchase_orders.id'))
            ->get();

        foreach ($pos as $po) {
            $receiptId = DB::table('purchase_order_receipts')->insertGetId([
                'purchase_order_id' => $po->id,
                'delivery_receipt_no' => 'Recorded before receipts',
                'received_at' => $po->updated_at,
                'notes' => 'Quantities received before receiving was recorded per delivery.',
                'created_at' => now(), 'updated_at' => now(),
            ]);

            $ordered = 0;
            $received = 0;
            foreach (DB::table('purchase_order_items')->where('purchase_order_id', $po->id)->get() as $item) {
                $qty = min((int) $item->received_quantity, (int) $item->quantity);
                $ordered += (int) $item->quantity;
                $received += $qty;
                DB::table('purchase_order_items')->where('id', $item->id)->update(['received_quantity' => $qty]);
                if ($qty > 0) {
                    DB::table('purchase_order_receipt_lines')->insert([
                        'purchase_order_receipt_id' => $receiptId, 'purchase_order_item_id' => $item->id,
                        'quantity' => $qty, 'created_at' => now(), 'updated_at' => now(),
                    ]);
                }
            }

            if ($po->status !== 'cancelled') {
                $status = $received >= $ordered ? 'fully_received' : 'partially_received';
                DB::table('purchase_orders')->where('id', $po->id)->update(['status' => $status]);
            }
        }

        DB::table('purchase_orders')->where('status', 'fully_received')->where('payment_status', 'paid')
            ->update(['status' => 'closed', 'closed_at' => DB::raw('updated_at')]);
    }
};
