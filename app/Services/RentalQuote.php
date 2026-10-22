<?php

namespace App\Services;

use App\Models\TankType;
use Carbon\CarbonImmutable;

/**
 * What a customer's rental request costs.
 *
 * The Request a Rental form shows the same figures as a live preview, but
 * the saved request always takes them from here: the page's totals are
 * never trusted.
 *
 *   Rental Charge    = rate × quantity × rate blocks (every started 7 days)
 *   Security Deposit = tanks.minimum_deposit, once per request, refundable
 *   Delivery Fee     = the barangay's flat fee (config address.delivery_fees),
 *                      else 10% of the rental charge, bounded to 50–200; Delivery only
 *
 * Paid by Deposit (DepositPlan) there is no rental charge: the customer's
 * chosen deposit stands in the security deposit's place, and ₱100 is taken
 * from it every 30 days instead. The delivery fee is the same either way.
 */
class RentalQuote
{
    /** The delivery fee as a share of the rental charge. */
    public const DELIVERY_FEE_RATE = 0.10;

    public const DELIVERY_FEE_MINIMUM = 50.0;

    public const DELIVERY_FEE_MAXIMUM = 200.0;

    public static function basisDays(): int
    {
        return max((int) config('tanks.rate_basis_days', 7), 1);
    }

    /** Days between the start and the expected return date. */
    public static function days(string $start, string $end): int
    {
        return (int) CarbonImmutable::parse($start)->startOfDay()
            ->diffInDays(CarbonImmutable::parse($end)->startOfDay(), false);
    }

    /** Rate blocks the period covers: 1–7 days is one, 8–14 is two. */
    public static function blocks(int $days): int
    {
        return max((int) ceil($days / self::basisDays()), 1);
    }

    /**
     * @return array{rate: float, days: int, blocks: int, rental_charge: float, security_deposit: float,
     *               delivery_fee: float, estimated_total: float}
     */
    /** The delivery fee for an address in this barangay, on this rental charge. */
    public static function deliveryFee(float $rentalCharge, ?string $barangay): float
    {
        $fees = (array) config('address.delivery_fees', []);

        $fee = $barangay !== null && array_key_exists($barangay, $fees)
            ? round((float) $fees[$barangay], 2)
            : round($rentalCharge * self::DELIVERY_FEE_RATE, 2);

        return min(self::DELIVERY_FEE_MAXIMUM, max(self::DELIVERY_FEE_MINIMUM, $fee));
    }

    public function for(string $tankType, int $quantity, string $start, string $end, string $fulfillment, ?string $barangay = null,
        string $paymentType = 'full', ?float $depositAmount = null): array
    {
        $rate = (float) (TankType::where('name', trim($tankType))->value('rental_rate') ?? 0);
        $days = self::days($start, $end);
        $blocks = self::blocks($days);

        $rental = round($rate * max($quantity, 1) * $blocks, 2);
        $deposit = round((float) config('tanks.minimum_deposit', 0), 2);
        $delivery = $fulfillment === 'delivery' ? self::deliveryFee($rental, $barangay) : 0.0;

        if ($paymentType === DepositPlan::TYPE) {
            $rental = 0.0;
            $deposit = round((float) $depositAmount, 2);
        }

        return [
            'rate' => $rate,
            'days' => $days,
            'blocks' => $blocks,
            'rental_charge' => $rental,
            'security_deposit' => $deposit,
            'delivery_fee' => $delivery,
            'estimated_total' => round($rental + $deposit + $delivery, 2),
        ];
    }
}
