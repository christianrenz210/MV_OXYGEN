<?php

namespace App\Services;

/**
 * VAT on rentals (config tanks.vat): added on top of the VAT-exclusive prices,
 * on the content and the delivery fee, and on the tank deposit only when
 * on_deposit is set. Each part is rounded on its own so the parts always add
 * up to the total.
 */
class Vat
{
    public static function rate(): float
    {
        return max((float) config('tanks.vat.rate', 0.12), 0.0);
    }

    public static function onDeposit(): bool
    {
        return (bool) config('tanks.vat.on_deposit', false);
    }

    /** VAT on one amount, to the centavo. */
    public static function of(float $amount): float
    {
        return round($amount * self::rate(), 2);
    }

    /** VAT on a tank deposit: none unless on_deposit is set. */
    public static function ofDeposit(float $deposit): float
    {
        return self::onDeposit() ? self::of($deposit) : 0.0;
    }

    /** What the rental form needs to show the same VAT the server charges. */
    public static function terms(): array
    {
        return ['rate' => self::rate(), 'on_deposit' => self::onDeposit()];
    }
}
