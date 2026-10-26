<?php

namespace App\Rules;

use Closure;
use Illuminate\Contracts\Validation\ValidationRule;

/**
 * An amount in pesos, as written on a receipt: digits with an optional
 * decimal part, and no larger than the money columns hold (decimal 10,2).
 *
 * Laravel's `numeric` alone takes "5e19", "1e+5" or "+5", which a number
 * field lets through and which turned a quantity into a ₱3.95e+24 total.
 * Use beside `numeric` (which the min / max rules need).
 */
class Money implements ValidationRule
{
    public const MAX = 99999999.99;

    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        $text = is_string($value) ? trim($value) : (is_int($value) || is_float($value) ? (string) $value : null);

        if ($text === null || ! preg_match('/^\d{1,8}(\.\d+)?$/', $text) || round((float) $text, 2) > self::MAX) {
            $fail('The :attribute must be an amount in pesos, like 1500 or 1500.50, up to ₱99,999,999.99.');
        }
    }
}
