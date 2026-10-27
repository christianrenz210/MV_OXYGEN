<?php

namespace App\Services;

use App\Models\RentalRequest;
use Carbon\CarbonImmutable;

/**
 * The Deposit way of paying (config tanks.deposit_plan).
 *
 * The customer pays the refundable deposit and the delivery fee up front and
 * owes the content charge as a balance, paid later. Every full 30 days the
 * tank is out, ₱100 is taken from the deposit; what is left is refunded on
 * return. The clock starts when the tank is delivered or
 * released at the store (pod_delivered_at) and stops when it comes back.
 */
class DepositPlan
{
    public const TYPE = 'deposit';

    public static function minimum(): float
    {
        return (float) config('tanks.deposit_plan.minimum', 3000);
    }

    public static function maximum(): float
    {
        return (float) config('tanks.deposit_plan.maximum', 7000);
    }

    public static function deduction(): float
    {
        return (float) config('tanks.deposit_plan.deduction', 100);
    }

    public static function everyDays(): int
    {
        return max((int) config('tanks.deposit_plan.every_days', 30), 1);
    }

    /** The limits and rate, for the request form. */
    public static function terms(): array
    {
        return [
            'minimum' => self::minimum(),
            'maximum' => self::maximum(),
            'deduction' => self::deduction(),
            'every_days' => self::everyDays(),
        ];
    }

    public static function applies(RentalRequest $request): bool
    {
        return $request->payment_type === self::TYPE;
    }

    /**
     * Where the deposit stands on a date (today, or the return date once the
     * tank is back).
     *
     * @return array{deposit: float, days_out: int, periods: int, deducted: float, balance: float,
     *               started_at: ?string, next_deduction_at: ?string, returned: bool, used_up: bool}
     */
    public static function status(RentalRequest $request, ?CarbonImmutable $asOf = null): array
    {
        $deposit = round((float) $request->security_deposit, 2);
        $started = $request->pod_delivered_at ? CarbonImmutable::parse($request->pod_delivered_at)->startOfDay() : null;
        $returnedAt = $request->rental?->return_date;
        $returned = $request->status === 'completed' && $returnedAt !== null;
        $until = ($asOf ?? ($returned ? CarbonImmutable::parse($returnedAt) : CarbonImmutable::now()))->startOfDay();

        $daysOut = $started ? max((int) $started->diffInDays($until, false), 0) : 0;
        $periods = intdiv($daysOut, self::everyDays());
        $deducted = min(round($periods * self::deduction(), 2), $deposit);
        $balance = round($deposit - $deducted, 2);

        return [
            'deposit' => $deposit,
            'days_out' => $daysOut,
            'periods' => $periods,
            'deducted' => $deducted,
            'balance' => $balance,
            'started_at' => $started?->toDateString(),
            'next_deduction_at' => $started && ! $returned && $balance > 0
                ? $started->addDays(($periods + 1) * self::everyDays())->toDateString()
                : null,
            'returned' => $returned,
            'used_up' => $balance <= 0 && $deposit > 0,
        ];
    }

    /** What the business has charged so far: the content charge, the deductions, the delivery fee and the VAT on them. */
    public static function earned(RentalRequest $request, ?CarbonImmutable $asOf = null): float
    {
        return round((float) $request->rental_charge + self::status($request, $asOf)['deducted'] + (float) $request->delivery_fee
            + $request->vat_amount, 2);
    }

    /** What of that has been paid: all of it, less any content charge still owed. */
    public static function collected(RentalRequest $request, ?CarbonImmutable $asOf = null): float
    {
        return round(max(self::earned($request, $asOf) - $request->getBillingSummary()['outstanding_balance'], 0), 2);
    }
}
