<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Section K — one task per trip a rider makes: a delivery (DEL-) or a
 * return pickup (RET-). A failed trip keeps its task; the retry is a new one.
 *
 * Requests already out for delivery or delivered by a rider get a matching
 * task, so the rider's history is not empty after the switch.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('delivery_tasks')) {
            Schema::create('delivery_tasks', function (Blueprint $table) {
                $table->id();
                $table->string('code')->unique();
                $table->string('type', 20);
                $table->foreignId('rental_request_id')->constrained()->cascadeOnDelete();
                $table->foreignId('rider_id')->nullable()->constrained('users')->nullOnDelete();
                $table->foreignId('assigned_by')->nullable()->constrained('users')->nullOnDelete();
                $table->string('status', 20)->default('assigned');
                $table->date('scheduled_date');
                $table->dateTime('started_at')->nullable();
                $table->dateTime('completed_at')->nullable();
                $table->dateTime('failed_at')->nullable();
                $table->string('failed_reason')->nullable();
                $table->text('failed_note')->nullable();
                $table->string('pod_signed_by')->nullable();
                $table->text('pod_notes')->nullable();
                $table->string('pod_photo')->nullable();
                $table->timestamps();

                $table->index(['rider_id', 'status']);
                $table->index(['rental_request_id', 'type']);
            });
        }

        $this->backfill();
    }

    public function down(): void
    {
        Schema::dropIfExists('delivery_tasks');
    }

    private function backfill(): void
    {
        $requests = DB::table('rental_requests')
            ->whereNotNull('rider_id')
            ->whereIn('status', ['in_transit', 'delivered', 'completed'])
            ->whereNotExists(fn ($q) => $q->select(DB::raw(1))->from('delivery_tasks')->whereColumn('delivery_tasks.rental_request_id', 'rental_requests.id'))
            ->orderBy('id')
            ->get();

        $seq = [];
        foreach ($requests as $r) {
            $year = Carbon::parse($r->created_at)->format('Y');
            $seq[$year] = ($seq[$year] ?? 0) + 1;
            $done = $r->status !== 'in_transit';

            DB::table('delivery_tasks')->insert([
                'code' => sprintf('DEL-%s-%04d', $year, $seq[$year]),
                'type' => 'delivery',
                'rental_request_id' => $r->id,
                'rider_id' => $r->rider_id,
                'status' => $done ? 'completed' : 'in_progress',
                'scheduled_date' => Carbon::parse($r->start_date ?? $r->created_at)->toDateString(),
                'started_at' => $r->updated_at,
                'completed_at' => $done ? ($r->pod_delivered_at ?? $r->updated_at) : null,
                'pod_signed_by' => $r->pod_signed_by,
                'pod_notes' => $r->pod_notes,
                'pod_photo' => $r->pod_photo,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }
    }
};
