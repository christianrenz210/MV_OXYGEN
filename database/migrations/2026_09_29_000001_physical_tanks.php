<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * One row per physical cylinder.
 *
 * `tanks` was an aggregate: each row a tank *type* with a `quantity`, so a
 * whole type shared one Tank ID, one status and one refill date — production
 * held a single Acetylene row standing for 71 cylinders. This splits it.
 *
 * The table is converted in place rather than rebuilt, because
 * inventory_quantity_logs and purchase_requests both carry foreign keys to
 * tanks.id; each existing row is reused as one cylinder so those stay valid.
 *
 * THE TRAP. `quantity` counted only what was on the shelf: approving a rental
 * and sending tanks to maintenance both subtracted from it. Expanding the
 * shelf figure alone would lose every cylinder out on hire or under repair —
 * the same mistake that hid rented cylinders from the dashboard. So each type
 * is rebuilt from three sources: the shelf, the active rentals, and the open
 * maintenance records.
 *
 * Self-contained on purpose: it uses the query builder, not the models, so it
 * keeps working after those models change.
 */
return new class extends Migration
{
    private const ACTIVE = ['approved', 'preparing', 'in_transit', 'delivered'];

    private const RESERVED = ['approved', 'preparing'];

    private const OPEN_MAINTENANCE = ['pending', 'in_maintenance'];

    private const PREFIXES = [
        'oxygen' => 'OXY',
        'argon' => 'ARG',
        'nitro' => 'NIT',
        'acetylene' => 'ACE',
        'flask' => 'FLS',
    ];

    /** Highest numeric suffix issued so far, per prefix. */
    private array $sequence = [];

    public function up(): void
    {
        // A copy of both tables as they were, so this can be undone by hand.
        if (! Schema::hasTable('tanks_backup_20260929')) {
            DB::statement('CREATE TABLE tanks_backup_20260929 AS SELECT * FROM tanks');
            DB::statement('CREATE TABLE maintenances_backup_20260929 AS SELECT * FROM maintenances');
            // The split re-points active rentals at their own cylinders, so
            // their old references have to be kept too — without these, a
            // rollback restores the tanks but leaves rentals pointing at IDs
            // that no longer exist.
            DB::statement('CREATE TABLE rental_request_refs_backup_20260929 AS SELECT id, assigned_tank_id FROM rental_requests');
            DB::statement('CREATE TABLE rental_refs_backup_20260929 AS SELECT id, tank_id FROM rentals');
        }

        Schema::create('tank_types', function (Blueprint $table) {
            $table->id();
            $table->string('name')->unique();
            $table->decimal('rental_rate', 12, 2)->default(0);
            $table->string('image')->nullable();
            $table->timestamps();
        });

        Schema::table('tanks', function (Blueprint $table) {
            $table->foreignId('tank_type_id')->nullable()->after('tank_id')
                ->constrained('tank_types');
            $table->timestamp('last_refilled_at')->nullable()->after('status');
        });

        Schema::create('tank_refills', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tank_id')->constrained('tanks');
            $table->timestamp('refilled_at');
            $table->foreignId('recorded_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('notes')->nullable();
            $table->timestamps();
        });

        Schema::create('rental_request_tanks', function (Blueprint $table) {
            $table->id();
            $table->foreignId('rental_request_id')->constrained('rental_requests')->cascadeOnDelete();
            $table->foreignId('tank_id')->constrained('tanks');
            $table->timestamps();
            $table->unique(['rental_request_id', 'tank_id']);
        });

        Schema::table('maintenances', function (Blueprint $table) {
            $table->foreignId('tank_id')->nullable()->after('id')->constrained('tanks');
            $table->string('issue')->nullable()->after('condition');
            $table->timestamp('started_at')->nullable();
            $table->timestamp('completed_at')->nullable();
        });

        $this->splitAggregates();

        Schema::table('tanks', function (Blueprint $table) {
            $table->dropColumn(['quantity', 'price', 'last_refilled', 'image']);
        });

        Schema::table('maintenances', function (Blueprint $table) {
            $table->dropColumn('quantity');
        });
    }

    private function splitAggregates(): void
    {
        $now = now();
        $old = DB::table('tanks')->orderBy('id')->get();

        foreach ($old as $row) {
            $this->noteSuffix($row->tank_id);
        }

        $activeRequests = DB::table('rental_requests')
            ->whereIn('status', self::ACTIVE)
            ->orderBy('id')
            ->get()
            ->groupBy(fn ($r) => trim(explode(',', (string) $r->tank_type)[0]));

        $openMaintenance = DB::table('maintenances')
            ->whereIn('status', self::OPEN_MAINTENANCE)
            ->orderBy('id')
            ->get()
            ->groupBy('tank_type');

        $typeNames = $old->pluck('tank_type')
            ->merge($activeRequests->keys())
            ->merge($openMaintenance->keys())
            ->filter()
            ->unique()
            ->values();

        foreach ($typeNames as $typeName) {
            $rows = $old->where('tank_type', $typeName)->values();

            $typeId = DB::table('tank_types')->insertGetId([
                'name' => $typeName,
                'rental_rate' => (float) ($rows->first()->price ?? 0),
                'image' => $rows->pluck('image')->filter()->first(),
                'created_at' => $now,
                'updated_at' => $now,
            ]);

            $refilledAt = $rows->pluck('last_refilled')->filter()->max();

            // Every cylinder this type should end up with, in the order the
            // existing row ids are handed out: shelf first, so an old ID such
            // as ACE-0001 lands on a cylinder that is genuinely on the shelf.
            $plan = [];

            for ($i = 0, $n = (int) $rows->sum('quantity'); $i < $n; $i++) {
                $plan[] = ['status' => 'available'];
            }

            foreach ($activeRequests->get($typeName, collect()) as $req) {
                $status = in_array($req->status, self::RESERVED, true) ? 'reserved' : 'rented';
                for ($i = 0, $n = max((int) $req->quantity, 1); $i < $n; $i++) {
                    $plan[] = ['status' => $status, 'request' => $req->id];
                }
            }

            foreach ($openMaintenance->get($typeName, collect()) as $m) {
                for ($i = 0, $n = max((int) $m->quantity, 1); $i < $n; $i++) {
                    $plan[] = ['status' => 'maintenance', 'maintenance' => $m->id, 'first' => $i === 0];
                }
            }

            $slots = $rows->pluck('id')->all();
            $assigned = [];

            foreach ($plan as $cylinder) {
                if ($slots) {
                    $id = array_shift($slots);
                    DB::table('tanks')->where('id', $id)->update([
                        'tank_type_id' => $typeId,
                        'status' => $cylinder['status'],
                        'last_refilled_at' => $refilledAt,
                        'updated_at' => $now,
                    ]);
                } else {
                    $id = DB::table('tanks')->insertGetId([
                        'tank_id' => $this->nextId($typeName),
                        'tank_type' => $typeName,
                        'tank_type_id' => $typeId,
                        'status' => $cylinder['status'],
                        'last_refilled_at' => $refilledAt,
                        // Columns dropped below; required until then.
                        'quantity' => 1,
                        'price' => 0,
                        'created_at' => $now,
                        'updated_at' => $now,
                    ]);
                }

                if ($refilledAt) {
                    DB::table('tank_refills')->insert([
                        'tank_id' => $id,
                        'refilled_at' => $refilledAt,
                        'notes' => 'Carried over from the aggregate record',
                        'created_at' => $now,
                        'updated_at' => $now,
                    ]);
                }

                if (isset($cylinder['request'])) {
                    $assigned[$cylinder['request']][] = $id;
                }

                if (isset($cylinder['maintenance'])) {
                    $this->attachMaintenance($cylinder['maintenance'], $id, $cylinder['first'], $now);
                }
            }

            // Old rows left over (a row whose quantity had reached zero) stand
            // for no cylinder. Retire rather than delete: rows elsewhere may
            // still point at them.
            foreach ($slots as $id) {
                DB::table('tanks')->where('id', $id)->update([
                    'tank_type_id' => $typeId,
                    'status' => 'retired',
                    'updated_at' => $now,
                ]);
            }

            foreach ($assigned as $requestId => $tankIds) {
                foreach ($tankIds as $tankId) {
                    DB::table('rental_request_tanks')->insert([
                        'rental_request_id' => $requestId,
                        'tank_id' => $tankId,
                        'created_at' => $now,
                        'updated_at' => $now,
                    ]);
                }

                // Point the request and its rental at a cylinder that is really
                // theirs, not the shared aggregate ID they were handed before.
                $first = DB::table('tanks')->where('id', $tankIds[0])->value('tank_id');
                DB::table('rental_requests')->where('id', $requestId)->update(['assigned_tank_id' => $first]);
                DB::table('rentals')->where('rental_request_id', $requestId)->update(['tank_id' => $first]);
            }
        }
    }

    /**
     * An open maintenance record covered `quantity` cylinders of a type; now
     * each cylinder gets a record of its own. The original keeps the first.
     */
    private function attachMaintenance(int $maintenanceId, int $tankId, bool $first, $now): void
    {
        if ($first) {
            DB::table('maintenances')->where('id', $maintenanceId)->update(['tank_id' => $tankId]);

            return;
        }

        $original = (array) DB::table('maintenances')->where('id', $maintenanceId)->first();
        unset($original['id']);
        $original['tank_id'] = $tankId;
        $original['created_at'] = $now;
        $original['updated_at'] = $now;

        DB::table('maintenances')->insert($original);
    }

    private function prefixFor(string $type): string
    {
        foreach (self::PREFIXES as $needle => $code) {
            if (stripos($type, $needle) !== false) {
                return $code;
            }
        }

        return 'TANK';
    }

    private function noteSuffix(?string $tankId): void
    {
        if ($tankId && preg_match('/^([A-Z]+)-(\d+)$/', $tankId, $m)) {
            $this->sequence[$m[1]] = max($this->sequence[$m[1]] ?? 0, (int) $m[2]);
        }
    }

    /** Sequential per prefix: ACE-0002, ACE-0003 … */
    private function nextId(string $type): string
    {
        $prefix = $this->prefixFor($type);
        $this->sequence[$prefix] = ($this->sequence[$prefix] ?? 0) + 1;

        return $prefix . '-' . str_pad((string) $this->sequence[$prefix], 4, '0', STR_PAD_LEFT);
    }

    /**
     * Restore both tables from the copies taken at the start of up().
     */
    public function down(): void
    {
        Schema::dropIfExists('rental_request_tanks');
        Schema::dropIfExists('tank_refills');

        Schema::table('maintenances', function (Blueprint $table) {
            $table->dropConstrainedForeignId('tank_id');
            $table->dropColumn(['issue', 'started_at', 'completed_at']);
            $table->integer('quantity')->default(1);
        });

        Schema::table('tanks', function (Blueprint $table) {
            $table->dropConstrainedForeignId('tank_type_id');
            $table->dropColumn('last_refilled_at');
            $table->integer('quantity')->default(0);
            $table->decimal('price', 12, 2)->default(0);
            $table->date('last_refilled')->nullable();
            $table->string('image')->nullable();
        });

        Schema::dropIfExists('tank_types');

        if (Schema::hasTable('tanks_backup_20260929')) {
            $backupIds = DB::table('tanks_backup_20260929')->pluck('id');
            DB::table('tanks')->whereNotIn('id', $backupIds)->delete();

            foreach (DB::table('tanks_backup_20260929')->get() as $row) {
                DB::table('tanks')->where('id', $row->id)->update((array) $row);
            }

            DB::table('maintenances')->delete();
            foreach (DB::table('maintenances_backup_20260929')->get() as $row) {
                DB::table('maintenances')->insert((array) $row);
            }

            foreach (DB::table('rental_request_refs_backup_20260929')->get() as $row) {
                DB::table('rental_requests')->where('id', $row->id)
                    ->update(['assigned_tank_id' => $row->assigned_tank_id]);
            }

            foreach (DB::table('rental_refs_backup_20260929')->get() as $row) {
                DB::table('rentals')->where('id', $row->id)->update(['tank_id' => $row->tank_id]);
            }

            foreach (['tanks', 'maintenances', 'rental_request_refs', 'rental_refs'] as $table) {
                Schema::dropIfExists("{$table}_backup_20260929");
            }
        }
    }
};
