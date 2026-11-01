<?php

namespace App\Services;

use App\Models\Maintenance;
use App\Models\RentalRequest;
use App\Models\Tank;
use App\Models\TankRefill;
use App\Models\TankType;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * The one place that moves cylinders between states.
 *
 * Stock used to be changed by hand in six controllers — `quantity -= 1` on
 * approval, at the till, on maintenance; `+=` on receiving — each with its own
 * idea of the rules. Two consequences: a returned rental never came back to
 * the shelf (markAsReturned touched no stock at all), and sending one cylinder
 * to maintenance flagged its entire type as unavailable. Every change of state
 * now goes through here, on specific cylinders.
 *
 *   available ──reserve──▶ reserved ──markRented──▶ rented
 *       ▲                      │                       │
 *       └──────────release─────┴───────────────────────┘
 *   available ──sendToMaintenance──▶ maintenance ──completeMaintenance──▶ available
 *   available ──retire──▶ retired   (never deleted)
 */
class TankInventory
{
    /**
     * How many of a type are on the shelf right now; with a size, only
     * cylinders of that size (a cylinder with no size set is not counted).
     */
    public function available(string $type, ?string $size = null): int
    {
        return Tank::where('tank_type', $type)
            ->where('status', Tank::STATUS_AVAILABLE)
            ->when($size !== null, fn ($q) => $q->where('size', $size))
            ->count();
    }

    /**
     * Cylinders on the shelf per type and size: [type => [size => n]].
     * Cylinders with no size set are left out.
     *
     * @return Collection<string, array<string, int>>
     */
    public function availableBySize(): Collection
    {
        return Tank::query()
            ->selectRaw('tank_type, size, COUNT(*) as n')
            ->where('status', Tank::STATUS_AVAILABLE)
            ->whereNotNull('size')
            ->groupBy('tank_type', 'size')
            ->get()
            ->groupBy('tank_type')
            ->map(fn ($rows) => $rows->mapWithKeys(fn ($r) => [$r->size => (int) $r->n])->all());
    }

    /**
     * Per-type counts for every status, keyed by type name.
     *
     * One grouped query, so a summary page does not pay a query per type.
     *
     * @return Collection<string, array<string, int>>
     */
    public function countsByType(): Collection
    {
        $rows = Tank::query()
            ->selectRaw('tank_type, status, COUNT(*) as n')
            ->groupBy('tank_type', 'status')
            ->get();

        return $rows->groupBy('tank_type')->map(function ($group) {
            $counts = array_fill_keys([
                Tank::STATUS_AVAILABLE, Tank::STATUS_RESERVED, Tank::STATUS_RENTED,
                Tank::STATUS_MAINTENANCE, Tank::STATUS_RETIRED,
            ], 0);

            foreach ($group as $row) {
                $counts[$row->status] = (int) $row->n;
            }

            return $counts;
        });
    }

    /**
     * One line per tank type with what is on the shelf, in the shape the
     * pages built for the old aggregate rows expect:
     * { id, tank_type, quantity, price, status, image, artwork_url }.
     *
     * `id` is the TankType's id and `quantity` is the available count. The
     * cashier, the landing page and the low-stock alert were written against
     * one row per type; giving them the same shape keeps them working without
     * being redesigned, which is Phase 2.
     *
     * @return Collection<int, array<string, mixed>>
     */
    public function stockLines(bool $onlyInStock = false): Collection
    {
        $counts = $this->countsByType();
        $bySize = $this->availableBySize();

        return TankType::orderBy('name')->get()
            ->map(fn (TankType $type) => [
                'id' => $type->id,
                'tank_type' => $type->name,
                'quantity' => (int) ($counts[$type->name][Tank::STATUS_AVAILABLE] ?? 0),
                // On the shelf per size, for Request a Rental's Size dropdown.
                'sizes' => (object) ($bySize[$type->name] ?? []),
                'price' => (float) $type->rental_rate,
                'rate_label' => $type->rate_label,
                'status' => Tank::STATUS_AVAILABLE,
                'image' => $type->image_url,
                'artwork_url' => $type->artwork_url,
            ])
            ->when($onlyInStock, fn ($c) => $c->filter(fn ($line) => $line['quantity'] > 0))
            ->values();
    }

    /**
     * Promise `$n` specific cylinders to an approved rental.
     *
     * Picks the ones that have sat full longest, so stock rotates rather than
     * the same few cylinders going out every time.
     *
     * @throws InsufficientTanks
     */
    public function reserve(RentalRequest $request, int $n): Collection
    {
        $type = $request->primary_tank_type;
        // A request made with a size gets cylinders of that size only.
        $size = $request->tank_size_key ?: null;

        return DB::transaction(function () use ($request, $type, $size, $n) {
            $tanks = $this->pick($type, $n, [], $size);

            Tank::whereIn('id', $tanks->pluck('id'))->update(['status' => Tank::STATUS_RESERVED]);
            $request->tanks()->syncWithoutDetaching($tanks->pluck('id'));

            // Several screens still read the single ID; give them the first.
            $request->update(['assigned_tank_id' => $tanks->first()->tank_id]);

            return $tanks->each->refresh();
        });
    }

    /**
     * Reserve cylinders line by line for a counter rental: a line may name
     * the cylinder the cashier picked, or leave it to the oldest-refilled
     * rule. Lines may be of different tank types.
     *
     * @param  array<int, array{type: string, tank_id?: int|null}>  $lines
     *
     * @throws InsufficientTanks|\DomainException
     */
    public function reserveLines(RentalRequest $request, array $lines): Collection
    {
        return DB::transaction(function () use ($request, $lines) {
            $chosen = collect();

            foreach ($lines as $line) {
                if (! empty($line['tank_id'])) {
                    $tank = Tank::whereKey($line['tank_id'])->lockForUpdate()->first();

                    if (! $tank || $tank->tank_type !== $line['type'] || $tank->status !== Tank::STATUS_AVAILABLE
                        || $chosen->contains('id', $tank->id)) {
                        throw new \DomainException(($tank->tank_id ?? 'That tank') . ' is no longer available. Pick another.');
                    }

                    $chosen->push($tank);

                    continue;
                }

                $chosen->push($this->pick($line['type'], 1, $chosen->pluck('id')->all())->first());
            }

            Tank::whereIn('id', $chosen->pluck('id'))->update(['status' => Tank::STATUS_RESERVED]);
            $request->tanks()->syncWithoutDetaching($chosen->pluck('id'));
            $request->update(['assigned_tank_id' => $chosen->first()->tank_id]);

            return $chosen->each->refresh();
        });
    }

    /** The reserved cylinders leave the premises. */
    public function markRented(RentalRequest $request): void
    {
        if ($request->source_rental_id) {
            return;
        }
        Tank::whereIn('id', $request->tanks()->pluck('tanks.id'))
            ->where('status', Tank::STATUS_RESERVED)
            ->update(['status' => Tank::STATUS_RENTED]);
    }

    /**
     * A delivery that failed: the cylinders came back with the rider and wait
     * for the retry, still held for this rental.
     */
    public function backToReserved(RentalRequest $request): void
    {
        if ($request->source_rental_id) {
            return;
        }
        Tank::whereIn('id', $request->tanks()->pluck('tanks.id'))
            ->where('status', Tank::STATUS_RENTED)
            ->update(['status' => Tank::STATUS_RESERVED]);
    }

    /**
     * Put a rental's cylinders back on the shelf.
     *
     * The link to the request is kept: it is the record of which cylinders
     * served that rental.
     */
    public function release(RentalRequest $request): int
    {
        if ($request->source_rental_id) {
            return 0;
        }
        return Tank::whereIn('id', $request->tanks()->pluck('tanks.id'))
            ->whereIn('status', [Tank::STATUS_RESERVED, Tank::STATUS_RENTED])
            ->update(['status' => Tank::STATUS_AVAILABLE]);
    }

    /**
     * Mark `$n` cylinders as gone out with no rental to link them to.
     *
     * The till's behaviour, kept as it was: it has always taken stock off
     * permanently. Choosing a specific cylinder at the counter is Phase 2.
     *
     * @throws InsufficientTanks
     */
    public function takeOut(string $type, int $n): Collection
    {
        return DB::transaction(function () use ($type, $n) {
            $tanks = $this->pick($type, $n);
            Tank::whereIn('id', $tanks->pluck('id'))->update(['status' => Tank::STATUS_RENTED]);

            return $tanks->each->refresh();
        });
    }

    /**
     * Register `$n` new cylinders of a type, full and on the shelf.
     *
     * Does not touch the type's rental rate. Receiving used to overwrite the
     * customer's rental price with whatever the supplier had charged for the
     * stock, which are different numbers.
     */
    public function receive(string $type, int $n, ?string $note = null, ?string $size = null): Collection
    {
        $tankType = TankType::named($type);

        return DB::transaction(function () use ($tankType, $n, $note, $size) {
            return collect(range(1, max($n, 0)))->map(function () use ($tankType, $note, $size) {
                $tank = Tank::create([
                    'tank_type' => $tankType->name,
                    'tank_type_id' => $tankType->id,
                    'size' => $size,
                    'status' => Tank::STATUS_AVAILABLE,
                ]);

                $this->recordRefill($tank, $note ?? 'Received full');

                return $tank->refresh();
            });
        });
    }

    public function recordRefill(Tank $tank, ?string $notes = null, ?int $userId = null): TankRefill
    {
        $refill = $tank->refills()->create([
            'refilled_at' => now(),
            'recorded_by' => $userId ?? auth()->id(),
            'notes' => $notes,
        ]);

        $tank->update(['last_refilled_at' => $refill->refilled_at]);

        return $refill;
    }

    /**
     * Take one named cylinder off the shelf for maintenance.
     *
     * Only this cylinder changes status; the rest of its type are untouched.
     */
    public function sendToMaintenance(Tank $tank, string $condition, string $issue): Maintenance
    {
        if ($tank->status !== Tank::STATUS_AVAILABLE) {
            throw new \DomainException("{$tank->tank_id} is {$tank->status}, not on the shelf.");
        }

        return DB::transaction(function () use ($tank, $condition, $issue) {
            $tank->update(['status' => Tank::STATUS_MAINTENANCE]);

            return Maintenance::create([
                'tank_id' => $tank->id,
                'tank_type' => $tank->tank_type,
                'condition' => $condition,
                'issue' => $issue,
                'status' => Maintenance::STATUS_IN_PROGRESS,
                'started_at' => now(),
            ]);
        });
    }

    /**
     * Finish a maintenance record and return that cylinder to the shelf.
     *
     * Refuses a second completion. The old version had no guard, so pressing
     * Complete twice added the quantity back twice.
     */
    public function completeMaintenance(Maintenance $maintenance): void
    {
        if (! $maintenance->isOpen()) {
            throw new \DomainException('That maintenance record is already complete.');
        }

        DB::transaction(function () use ($maintenance) {
            $maintenance->update([
                'status' => Maintenance::STATUS_DONE,
                'completed_at' => now(),
            ]);

            $maintenance->tank?->update(['status' => Tank::STATUS_AVAILABLE]);
        });
    }

    public function retire(Tank $tank): void
    {
        if (in_array($tank->status, [Tank::STATUS_RESERVED, Tank::STATUS_RENTED], true)) {
            throw new \DomainException("{$tank->tank_id} is out on a rental and cannot be retired.");
        }

        $tank->update(['status' => Tank::STATUS_RETIRED]);
    }

    /**
     * The `$n` available cylinders of a type that have waited longest since a
     * refill, locked so two approvals cannot grab the same one.
     *
     * @throws InsufficientTanks
     */
    private function pick(string $type, int $n, array $exclude = [], ?string $size = null): Collection
    {
        $n = max($n, 1);

        $tanks = Tank::where('tank_type', $type)
            ->where('status', Tank::STATUS_AVAILABLE)
            ->when($size !== null, fn ($q) => $q->where('size', $size))
            ->when($exclude, fn ($q) => $q->whereNotIn('id', $exclude))
            // Never-refilled cylinders last: they may be empty.
            ->orderByRaw('last_refilled_at IS NULL')
            ->orderBy('last_refilled_at')
            ->orderBy('id')
            ->limit($n)
            ->lockForUpdate()
            ->get();

        if ($tanks->count() < $n) {
            throw new InsufficientTanks($type, $n, $tanks->count());
        }

        return $tanks;
    }
}
