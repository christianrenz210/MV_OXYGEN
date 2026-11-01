<?php

namespace App\Services;

use App\Models\Activity;
use App\Models\CashierShift;
use App\Models\CounterRefill;
use App\Models\Sale;
use App\Models\TankType;
use App\Models\User;
use App\Support\TankSize;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * A walk-in refill at the counter.
 *
 * The customer brings an empty cylinder (or calls and a rider collects it);
 * the cashier picks the tank type, its size and fill amount, and how many,
 * takes the whole amount, and it is done — no approval, no delivery. The
 * refill cost is the tank type's content price, the same figure an online
 * refill request charges, with no deposit and no VAT (refills are not taxed
 * yet, config tanks.vat). No cylinder leaves the shelf, so Inventory is not
 * touched.
 *
 * It is kept on the shift (the cash count adds it) and as a Sale, so it shows
 * in the cashier's Sales History.
 */
class CounterRefillCheckout
{
    /**
     * Tank types that can be refilled at the counter: those with a content
     * price, shaped for the cashier page and grouped like Request a Rental
     * (Argon Small and Argon Big under "Argon").
     *
     * @return Collection<int, array<string, mixed>>
     */
    public static function options(): Collection
    {
        return TankType::orderBy('name')->get()
            ->filter(fn (TankType $t) => (float) $t->content_price > 0)
            ->map(function (TankType $t) {
                $size = TankSize::ofType($t->name);

                return [
                    'id' => $t->id,
                    'name' => $t->name,
                    'group' => $size['group'],
                    'size' => $size['word'],
                    'fills' => TankSize::fills($size['key']),
                    'price' => round((float) $t->content_price, 2),
                    'image' => $t->image_url,
                    'artwork_url' => $t->artwork_url,
                ];
            })
            ->values();
    }

    /**
     * @param  array{customer_name: string, contact_number?: ?string, customer_id?: ?int, arrival: string,
     *               lines: array<int, array{tank_type_id: int, quantity: int, fill_litres?: ?int}>,
     *               payment_method: string, amount_paid: float, cash_tendered?: ?float, gcash_reference?: ?string}  $data
     */
    public function checkout(CashierShift $shift, User $cashier, array $data): CounterRefill
    {
        $types = TankType::whereIn('id', collect($data['lines'])->pluck('tank_type_id'))->get()->keyBy('id');

        $lines = collect($data['lines'])->values()->map(function ($l, $i) use ($types) {
            $type = $types[$l['tank_type_id']];
            $price = round((float) $type->content_price, 2);
            if ($price <= 0) {
                throw ValidationException::withMessages(["lines.{$i}.tank_type_id" => "{$type->name} has no refill price yet. Set its content price first."]);
            }

            $size = TankSize::ofType($type->name);
            $fill = $size['key'] ? (int) ($l['fill_litres'] ?? 0) : null;
            if ($size['key'] && ! in_array($fill, TankSize::fills($size['key']), true)) {
                throw ValidationException::withMessages(["lines.{$i}.fill_litres" => "Choose a fill amount for {$type->name}."]);
            }

            $qty = (int) $l['quantity'];

            return [
                'tank_type' => $type->name,
                'size' => $size['word'],
                'fill_litres' => $fill,
                'quantity' => $qty,
                'unit_price' => $price,
                'subtotal' => round($price * $qty, 2),
            ];
        });

        $total = round($lines->sum('subtotal'), 2);
        $paid = round((float) $data['amount_paid'], 2);

        if (abs($paid - $total) > 0.009) {
            throw ValidationException::withMessages(['amount_paid' => 'A refill is paid in full: ₱' . number_format($total, 2) . '.']);
        }

        $cash = $data['payment_method'] === 'cash';
        $tendered = $cash ? round((float) ($data['cash_tendered'] ?? $paid), 2) : null;
        if ($cash && $tendered < $paid) {
            throw ValidationException::withMessages(['cash_tendered' => 'Cash received is less than the amount due.']);
        }

        return DB::transaction(function () use ($shift, $cashier, $data, $lines, $total, $paid, $cash, $tendered) {
            $refill = CounterRefill::create([
                'tracking_number' => 'MV-' . strtoupper(Str::random(8)),
                'customer_id' => $data['customer_id'] ?? null,
                'customer_name' => trim($data['customer_name']),
                'contact_number' => $data['contact_number'] ?? null,
                'arrival' => $data['arrival'],
                'lines' => $lines->all(),
                'quantity' => $lines->sum('quantity'),
                'total' => $total,
                'payment_method' => $data['payment_method'],
                'amount_paid' => $paid,
                'cash_tendered' => $tendered,
                'change_amount' => $cash ? round($tendered - $paid, 2) : null,
                'gcash_reference' => $cash ? null : ($data['gcash_reference'] ?? null),
                'cashier_shift_id' => $shift->id,
                'user_id' => $cashier->id,
            ]);

            // Sales History lists Sale rows.
            Sale::create([
                'tracking_number' => $refill->tracking_number,
                'customer_name' => $refill->customer_name,
                'customer_phone' => $refill->contact_number,
                'payment_method' => $refill->payment_method,
                'payment_type' => 'full',
                'total_amount' => $total,
                'amount_paid' => $paid,
                'cash_amount' => $refill->cash_tendered,
                'change_amount' => $refill->change_amount,
                'payment_status' => 'fully_paid',
                'gcash_reference' => $refill->gcash_reference,
                'items' => $lines->map(fn ($l) => [
                    'tank_type' => 'Refill: ' . $l['tank_type'] . ($l['fill_litres'] ? ' (' . TankSize::litres($l['fill_litres']) . ')' : ''),
                    'tank_size' => $l['size'],
                    'quantity' => $l['quantity'],
                    'price' => $l['unit_price'],
                ])->all(),
                'status' => 'completed',
                'user_id' => $cashier->id,
                'payment_time' => now()->timezone('Asia/Manila')->format('H:i:s'),
            ]);

            Activity::create([
                'user_id' => $cashier->id,
                'customer_id' => $refill->customer_id,
                'action' => 'counter_refill',
                'description' => "{$cashier->name} refilled {$refill->quantity} tank(s) for {$refill->customer_name} at the counter"
                    . ' (' . $refill->arrivalLabel() . ', ₱' . number_format($total, 2) . ", {$refill->payment_method})",
                'type' => 'success',
            ]);

            return $refill;
        });
    }
}
