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

    /**
     * The only suffixes a name takes. A free-text box let "n/a", "none" and
     * the like through, and they ended up on the full name ("… Busog n/a").
     * resources/js/lib/utils.ts NAME_SUFFIXES lists the same.
     */
    public const SUFFIXES = ['Jr.', 'Sr.', 'II', 'III', 'IV', 'V'];

    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        if (! is_string($value) || ! preg_match(self::PATTERN, trim($value))) {
            $fail('The :attribute may only contain letters, spaces, periods, hyphens and apostrophes — no numbers.');
        }
    }
}
