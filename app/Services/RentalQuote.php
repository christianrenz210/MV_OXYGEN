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
 *   Content          = the type's gas/refill price per cylinder, once per request
 *   Tank Deposit     = the type's deposit per cylinder, for the physical cylinder
 *   Delivery Fee     = the barangay's flat fee (config address.delivery_fees),
 *                      else 10% of the content charge, bounded to 50–200; Delivery only
 *   VAT              = 12% on top of the content and the delivery fee (and the
 *                      deposit only when config tanks.vat.on_deposit is set; Vat)
 *
 * Both payment types are charged all of them. Full Payment pays the whole total
 * up front. Paid by Deposit (DepositPlan), only the deposit and the delivery
 * fee (with their VAT) are paid up front, and that is the whole payment: the
 * deposit covers the rental (the gas is deducted from it, ₱100 every 30 days
 * out), so no balance is left. Types outside the price list keep their
 * existing inventory pricing: the rental rate per 7-day block, with the
 * minimum deposit (Full Payment) or the deposit the customer enters (Deposit).
 */
class RentalQuote
{
    /** The delivery fee as a share of the rental charge. */
    public const DELIVERY_FEE_RATE = 0.10;

    public const DELIVERY_FEE_MINIMUM = 50.0;

    public const DELIVERY_FEE_MAXIMUM = 200.0;

    /**
     * The per-cylinder Deposit | Contract prices: the type's own
     * tank_types.content_price / deposit_price, else the owner's list in
     * config, including inventory names.
     */
    public static function priceTerms(string $tankType): ?array
    {
        $type = TankType::where('name', trim($tankType))->first(['name', 'content_price', 'deposit_price']);
        if ($type && $type->content_price !== null && $type->deposit_price !== null && (float) $type->content_price > 0) {
            return ['tank_type' => $type->name, 'deposit' => (float) $type->deposit_price, 'contract' => (float) $type->content_price];
        }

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
        // Argon Small and Argon Big show as one "Argon" card with a Size dropdown.
        $size = \App\Support\TankSize::ofType($line['tank_type']);
        $rate = (float) ($terms['contract'] ?? $line['price']);

        return [
            'type' => $line['tank_type'],
            'price' => $rate,
            'rate_label' => $terms ? 'Content / Refill: ₱' . number_format($rate, 2) . ' per cylinder' : $line['rate_label'],
            'deposit' => $terms ? (float) $terms['deposit'] : null,
            'quantity' => $line['quantity'],
            'group' => $size['group'],
            'size' => $size['word'],
            // The fill amounts this size can take (none for a type with no size).
            'fills' => \App\Support\TankSize::fills($size['key']),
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

    /** The delivery fee for an address in this barangay, on this rental charge. */
    public static function deliveryFee(float $rentalCharge, ?string $barangay): float
    {
        $fees = (array) config('address.delivery_fees', []);

        $fee = $barangay !== null && array_key_exists($barangay, $fees)
            ? round((float) $fees[$barangay], 2)
            : round($rentalCharge * self::DELIVERY_FEE_RATE, 2);

        return min(self::DELIVERY_FEE_MAXIMUM, max(self::DELIVERY_FEE_MINIMUM, $fee));
    }

    /**
     * @return array{rate: float, days: int, blocks: int, rental_charge: float, security_deposit: float,
     *               delivery_fee: float, vat: float, estimated_total: float, amount_due: float, balance: float}
     */
    public function for(string $tankType, int $quantity, string $start, string $end, string $fulfillment, ?string $barangay = null,
        string $paymentType = 'full', ?float $depositAmount = null): array
    {
        $terms = self::priceTerms($tankType);
        $rate = (float) ($terms['contract'] ?? TankType::where('name', trim($tankType))->value('rental_rate') ?? 0);
        $days = self::days($start, $end);
        $blocks = self::blocks($days);

        // Gas content is not a recurring rental-period fee.
        $rental = round($rate * max($quantity, 1) * ($terms ? 1 : $blocks), 2);
        $byDeposit = $paymentType === DepositPlan::TYPE;
        $deposit = round(match (true) {
            (bool) $terms => (float) $terms['deposit'] * max($quantity, 1),
            $byDeposit => (float) $depositAmount,
            default => (float) config('tanks.minimum_deposit', 0),
        }, 2);
        $delivery = $fulfillment === 'delivery' ? self::deliveryFee($rental, $barangay) : 0.0;
        $contentVat = Vat::of($rental);
        $upfrontVat = round(Vat::of($delivery) + Vat::ofDeposit($deposit), 2);
        $vat = round($contentVat + $upfrontVat, 2);
        $total = round($rental + $deposit + $delivery + $vat, 2);

        // By Deposit the content charge (and its VAT) is left as the balance, paid later.
        $due = $byDeposit ? round($deposit + $delivery + $upfrontVat, 2) : $total;

        return [
            'rate' => $rate,
            'days' => $days,
            'blocks' => $blocks,
            'rental_charge' => $rental,
            'security_deposit' => $deposit,
            'delivery_fee' => $delivery,
            'vat' => $vat,
            'estimated_total' => $total,
            'amount_due' => $due,
            'balance' => round($total - $due, 2),
        ];
    }
}
