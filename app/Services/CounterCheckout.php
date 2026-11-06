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
    /** How long the rental runs, so its due date can be set; these are the choices. */
    public const DURATIONS = [7, 14, 21, 28];

    public function __construct(private TankInventory $inventory)
    {
    }

    /**
     * @param  array{customer_id: int, lines: array<int, array{tank_type_id: int, tank_id?: int|null}>, start_date: string,
     *               days: int, payment_method: string, payment_type: string, amount_paid: float, deposit_amount?: float|null,
     *               cash_tendered?: float|null, gcash_reference?: string|null}  $data
     */
    public function checkout(CashierShift $shift, User $cashier, array $data): RentalRequest
    {
        $customer = Customer::findOrFail($data['customer_id']);
        $start = CarbonImmutable::parse($data['start_date'])->startOfDay();
        $days = (int) $data['days'];
        $end = $start->addDays($days);

        $types = TankType::whereIn('id', collect($data['lines'])->pluck('tank_type_id'))->get()->keyBy('id');
        $lines = collect($data['lines'])->map(fn ($l) => [
            'type' => $types[$l['tank_type_id']]->name,
            'tank_id' => $l['tank_id'] ?? null,
        ]);

        $quote = $this->quote($lines->pluck('type')->all(), $start, $end, $data['payment_type'],
            isset($data['deposit_amount']) ? (float) $data['deposit_amount'] : null);
        $due = $quote['amount_due'];
        $paid = round((float) $data['amount_paid'], 2);
        $this->checkPayment($data, $due, $paid);
        $byDeposit = $data['payment_type'] === DepositPlan::TYPE;

        return DB::transaction(function () use ($shift, $cashier, $data, $customer, $start, $end, $lines, $quote, $paid, $byDeposit) {
            $request = RentalRequest::create([
                'customer_id' => $customer->id,
                'recipient_name' => $customer->name,
                'tank_type' => $lines->pluck('type')->unique()->implode(', '),
                'quantity' => $lines->count(),
                'start_date' => $start->toDateString(),
                'end_date' => $end->toDateString(),
                'purpose' => 'Counter rental',
                'contact_number' => $customer->contact_number ?: '—',
                'address' => $customer->address ?: 'Picked up at the counter',
                'fulfillment_method' => 'pickup',
                // Released at the counter: the customer walks out with it, and
                // by Deposit the 30-day deduction clock starts now.
                'status' => 'delivered',
                'pod_delivered_at' => now(),
                'payment_method' => $data['payment_method'],
                'payment_type' => $data['payment_type'],
                'amount_paid' => $paid,
                // The same quote as Request a Rental (RentalQuote), with no delivery fee.
                'rental_charge' => $quote['rental_charge'],
                'security_deposit' => $quote['security_deposit'],
                'delivery_fee' => 0,
                'estimated_total' => $quote['estimated_total'],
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
                'end_date' => $end->toDateString(),
                'status' => 'active',
                'pickup_date' => now(),
                'total_amount' => $quote['estimated_total'],
                'payment_type' => $data['payment_type'],
                'deposit_amount' => $paid,
                'deposit_payment_method' => $data['payment_method'],
                'deposit_payment_date' => now(),
                'deposit_status' => $paid >= $quote['estimated_total'] ? 'paid' : 'partial_paid',
                'deposit_reference_number' => $data['gcash_reference'] ?? null,
                'cash_amount' => $data['payment_method'] === 'cash' ? ($data['cash_tendered'] ?? $paid) : null,
                'change_amount' => $data['payment_method'] === 'cash' ? max((float) ($data['cash_tendered'] ?? $paid) - $paid, 0) : null,
            ] + ($byDeposit ? ['deposit_type' => 'Deposit'] : []));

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
                    . " (₱" . number_format($paid, 2) . " of ₱" . number_format($quote['estimated_total'], 2)
                    . ($byDeposit ? ', by Deposit' : '') . ", {$data['payment_method']})",
                'type' => 'success',
            ]);

            return $request->fresh(['tanks', 'rental', 'customer']);
        });
    }

    /**
     * The checkout priced exactly as Request a Rental prices it (RentalQuote),
     * one tank type at a time, picked up so there is no delivery fee: Full
     * Payment pays content, deposit and VAT now; by Deposit only the tank
     * deposit is paid now and the content charge stays as the balance.
     *
     * @param  list<string>  $types  one entry per cylinder
     * @return array{rental_charge: float, security_deposit: float, vat: float, estimated_total: float, amount_due: float, balance: float}
     */
    public function quote(array $types, CarbonImmutable $start, CarbonImmutable $end, string $paymentType, ?float $depositAmount = null): array
    {
        $sum = ['rental_charge' => 0.0, 'security_deposit' => 0.0, 'vat' => 0.0, 'estimated_total' => 0.0, 'amount_due' => 0.0, 'balance' => 0.0];

        foreach (collect($types)->countBy() as $type => $quantity) {
            if ($paymentType === DepositPlan::TYPE && ! RentalQuote::priceTerms((string) $type)) {
                $this->checkDepositAmount($depositAmount);
            }

            $line = app(RentalQuote::class)->for((string) $type, $quantity, $start->toDateString(), $end->toDateString(), 'pickup', null,
                $paymentType, $depositAmount);

            foreach ($sum as $key => $value) {
                $sum[$key] = round($value + $line[$key], 2);
            }
        }

        return $sum;
    }

    private function checkDepositAmount(?float $amount): void
    {
        if ($amount === null || $amount < DepositPlan::minimum() || $amount > DepositPlan::maximum()) {
            throw ValidationException::withMessages(['deposit_amount' => 'Enter a deposit from ₱' . number_format(DepositPlan::minimum())
                . ' to ₱' . number_format(DepositPlan::maximum()) . '.']);
        }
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

        if (abs($paid - $due) > 0.009) {
            throw ValidationException::withMessages(['amount_paid' => ($data['payment_type'] === DepositPlan::TYPE
                ? 'By Deposit, the amount to pay now is the tank deposit: ₱'
                : 'A full payment is the whole amount due: ₱') . number_format($due, 2) . '.']);
        }

        if ($data['payment_method'] === 'cash' && isset($data['cash_tendered']) && (float) $data['cash_tendered'] < $paid) {
            throw ValidationException::withMessages(['cash_tendered' => 'Cash received is less than the amount paid.']);
        }
    }
}
