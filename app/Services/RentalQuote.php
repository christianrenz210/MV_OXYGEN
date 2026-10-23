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
 *   Content          = the listed gas/refill price per cylinder, once per request,
 *                      without a security deposit for listed tank types
 *   Delivery Fee     = the barangay's flat fee (config address.delivery_fees),
 *                      else 10% of the rental charge, bounded to 50–200; Delivery only
 *
 * Paid by Deposit (DepositPlan) there is no rental charge: the listed deposit
 * is multiplied by the cylinder quantity, and ₱100 is taken
 * from it every 30 days instead. The delivery fee is the same either way.
 * Types outside the price list keep their existing inventory pricing.
 */
class RentalQuote
{
    /** The delivery fee as a share of the rental charge. */
    public const DELIVERY_FEE_RATE = 0.10;

    public const DELIVERY_FEE_MINIMUM = 50.0;

    public const DELIVERY_FEE_MAXIMUM = 200.0;

    /** The owner's per-cylinder Deposit | Contract prices, including inventory names. */
    public static function priceTerms(string $tankType): ?array
    {
        $name = strtolower(trim($tankType));
        $aliases = (array) config('tanks.rental_price_aliases', []);
        $name = strtolower($aliases[$name] ?? $name);

        foreach (config('tanks.deposit_contract_rates', []) as $terms) {
            if (strtolower($terms['tank_type']) === $name) {
                return $terms;
            }
        }

        return null;
    }

    /** Prices exposed to the form use the same lookup as the saved quote. */
    public static function tankOption(array $line): array
    {
        $terms = self::priceTerms($line['tank_type']);
        $rate = (float) ($terms['contract'] ?? $line['price']);

        return [
            'type' => $line['tank_type'],
            'price' => $rate,
            'rate_label' => $terms ? 'Content / Refill: ₱' . number_format($rate, 2) . ' per cylinder' : $line['rate_label'],
            'deposit' => $terms ? (float) $terms['deposit'] : null,
            'quantity' => $line['quantity'],
            'image' => $line['image'] ?? $line['artwork_url'],
        ];
    }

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
        $terms = self::priceTerms($tankType);
        $rate = (float) ($terms['contract'] ?? TankType::where('name', trim($tankType))->value('rental_rate') ?? 0);
        $days = self::days($start, $end);
        $blocks = self::blocks($days);

        // Gas content is not a recurring rental-period fee.
        $rental = round($rate * max($quantity, 1) * ($terms ? 1 : $blocks), 2);
        $deposit = $terms ? 0.0 : round((float) config('tanks.minimum_deposit', 0), 2);
        $delivery = $fulfillment === 'delivery' ? self::deliveryFee($rental, $barangay) : 0.0;

        if ($paymentType === DepositPlan::TYPE) {
            $rental = 0.0;
            $deposit = round($terms ? (float) $terms['deposit'] * max($quantity, 1) : (float) $depositAmount, 2);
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
