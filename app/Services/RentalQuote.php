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
 *   Delivery Fee     = 10% of the rental charge, Delivery only
 */
class RentalQuote
{
    /** The delivery fee as a share of the rental charge. */
    public const DELIVERY_FEE_RATE = 0.10;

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
    public function for(string $tankType, int $quantity, string $start, string $end, string $fulfillment): array
    {
        $rate = (float) (TankType::where('name', trim($tankType))->value('rental_rate') ?? 0);
        $days = self::days($start, $end);
        $blocks = self::blocks($days);

        $rental = round($rate * max($quantity, 1) * $blocks, 2);
        $deposit = round((float) config('tanks.minimum_deposit', 0), 2);
        $delivery = $fulfillment === 'delivery' ? round($rental * self::DELIVERY_FEE_RATE, 2) : 0.0;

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
