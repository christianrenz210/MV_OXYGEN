<?php

namespace App\Services;

use App\Models\Activity;
use App\Models\CashierShift;
use App\Models\Customer;
use App\Models\Deposit;
use App\Models\Rental;
use App\Models\RentalRequest;
use App\Models\TankType;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * A rental released at the counter.
 *
 * The till used to sell tanks: stock went out for good, with no due date, no
 * Tank ID and no way back. A counter checkout is now an ordinary rental —
 * the same request and rental records as an online one, marked source
 * "counter" — so it shows in Rentals and Reports, can go overdue, and is
 * returned with "Mark as Returned". The payment is recorded on the shift,
 * which is what the end-of-shift cash count adds up.
 */
class CounterCheckout
{
    /** Rentals are priced per rate period (7 days); these are the choices. */
    public const DURATIONS = [7, 14, 21, 28];

    public function __construct(private TankInventory $inventory)
    {
    }

    /**
     * @param  array{customer_id: int, lines: array<int, array{tank_type_id: int, tank_id?: int|null}>, start_date: string,
     *               days: int, payment_method: string, payment_type: string, amount_paid: float,
     *               cash_tendered?: float|null, gcash_reference?: string|null}  $data
     */
    public function checkout(CashierShift $shift, User $cashier, array $data): RentalRequest
    {
        $customer = Customer::findOrFail($data['customer_id']);
        $start = CarbonImmutable::parse($data['start_date'])->startOfDay();
        $days = (int) $data['days'];
        $periods = $days / (int) config('tanks.rate_basis_days', 7);

        $types = TankType::whereIn('id', collect($data['lines'])->pluck('tank_type_id'))->get()->keyBy('id');
        $lines = collect($data['lines'])->map(fn ($l) => [
            'type' => $types[$l['tank_type_id']]->name,
            'rate' => (float) $types[$l['tank_type_id']]->rental_rate,
            'tank_id' => $l['tank_id'] ?? null,
        ]);

        // The rental for the period, plus 12% VAT on top (Vat).
        $subtotal = round($lines->sum(fn ($l) => $l['rate'] * $periods), 2);
        $due = round($subtotal + Vat::of($subtotal), 2);
        $paid = round((float) $data['amount_paid'], 2);
        $this->checkPayment($data, $due, $paid);

        return DB::transaction(function () use ($shift, $cashier, $data, $customer, $start, $days, $lines, $subtotal, $due, $paid) {
            $request = RentalRequest::create([
                'customer_id' => $customer->id,
                'recipient_name' => $customer->name,
                'tank_type' => $lines->pluck('type')->unique()->implode(', '),
                'quantity' => $lines->count(),
                'start_date' => $start->toDateString(),
                'end_date' => $start->addDays($days)->toDateString(),
                'purpose' => 'Counter rental',
                'contact_number' => $customer->contact_number ?: '—',
                'address' => $customer->address ?: 'Picked up at the counter',
                // Released at the counter: the customer walks out with it.
                'status' => 'delivered',
                'payment_method' => $data['payment_method'],
                'payment_type' => $data['payment_type'],
                'amount_paid' => $paid,
                // Kept like an online request's quote, so its VAT can be read back (vat_amount).
                'rental_charge' => $subtotal,
                'security_deposit' => 0,
                'delivery_fee' => 0,
                'estimated_total' => $due,
                'reference_number' => $data['gcash_reference'] ?? null,
                'paid_at' => now(),
                'tracking_number' => 'MV-' . strtoupper(Str::random(8)),
                'source' => 'counter',
                'cashier_shift_id' => $shift->id,
            ]);

            $this->inventory->reserveLines($request, $lines->map(fn ($l) => ['type' => $l['type'], 'tank_id' => $l['tank_id']])->all());
            $this->inventory->markRented($request);

            $rental = Rental::create([
                'rental_request_id' => $request->id,
                'customer_id' => $customer->id,
                'tank_id' => $request->fresh()->assigned_tank_id,
                'start_date' => $start->toDateString(),
                'end_date' => $start->addDays($days)->toDateString(),
                'status' => 'active',
                'pickup_date' => now(),
                'total_amount' => $due,
                'payment_type' => $data['payment_type'],
                'deposit_amount' => $paid,
                'deposit_payment_method' => $data['payment_method'],
                'deposit_payment_date' => now(),
                'deposit_status' => $paid >= $due ? 'paid' : 'partial_paid',
                'deposit_reference_number' => $data['gcash_reference'] ?? null,
                'cash_amount' => $data['payment_method'] === 'cash' ? ($data['cash_tendered'] ?? $paid) : null,
                'change_amount' => $data['payment_method'] === 'cash' ? max((float) ($data['cash_tendered'] ?? $paid) - $paid, 0) : null,
            ]);

            // The payment, on the shift that took it. Payment time is the
            // server's clock, never typed in.
            Deposit::create([
                'rental_id' => $rental->id,
                'customer_id' => $customer->id,
                'amount' => $paid,
                'payment_method' => $data['payment_method'],
                'reference_number' => $data['gcash_reference'] ?? null,
                'status' => 'paid',
                'payment_date' => now()->toDateString(),
                'notes' => 'Counter checkout, shift ' . $shift->code,
                'cashier_shift_id' => $shift->id,
            ]);

            $customer->increment('total_rentals');

            Activity::create([
                'user_id' => $cashier->id,
                'customer_id' => $customer->id,
                'rental_request_id' => $request->id,
                'action' => 'counter_rental',
                'description' => "{$cashier->name} released {$lines->count()} tank(s) to {$customer->name} at the counter"
                    . " (₱" . number_format($paid, 2) . " of ₱" . number_format($due, 2) . ", {$data['payment_method']})",
                'type' => 'success',
            ]);

            return $request->fresh(['tanks', 'rental', 'customer']);
        });
    }

    /**
     * Full: paid must equal the amount due. Partial: more than nothing and
     * less than the amount due. Cash must cover what is being paid.
     */
    private function checkPayment(array $data, float $due, float $paid): void
    {
        if ($due <= 0) {
            throw ValidationException::withMessages(['lines' => 'Add at least one tank with a rental rate.']);
        }

        if ($paid <= 0) {
            throw ValidationException::withMessages(['amount_paid' => 'Enter the amount paid.']);
        }

        if ($data['payment_type'] === 'full' && abs($paid - $due) > 0.009) {
            throw ValidationException::withMessages(['amount_paid' => 'A full payment is the whole amount due: ₱' . number_format($due, 2) . '.']);
        }

        if ($data['payment_method'] === 'cash' && isset($data['cash_tendered']) && (float) $data['cash_tendered'] < $paid) {
            throw ValidationException::withMessages(['cash_tendered' => 'Cash received is less than the amount paid.']);
        }
    }
}
