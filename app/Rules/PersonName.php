<?php

namespace App\Rules;

use Closure;
use Illuminate\Contracts\Validation\ValidationRule;

/**
 * A person's name, or one part of it: letters (ñ and accents included),
 * spaces, periods, hyphens and apostrophes — "Ma. Cristina", "Dela Cruz-Santos",
 * "O'Neil", "Jr.", "III". No digits or other symbols.
 */
class PersonName implements ValidationRule
{
    public const PATTERN = "/^[\pL\pM][\pL\pM\s.'\-]*$/u";

    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        if (! is_string($value) || ! preg_match(self::PATTERN, trim($value))) {
            $fail('The :attribute may only contain letters, spaces, periods, hyphens and apostrophes — no numbers.');
        }
    }
}
