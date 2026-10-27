<?php

namespace App\Rules;

use Closure;
use Illuminate\Contracts\Validation\ValidationRule;

/**
 * One part of a delivery address: the house no. / block / lot, the street, or
 * the whole line. Riders read it to find the house, so keyboard mashing such as
 * "wksnsskksa" (which reached a delivery address as "wksnsskksa Camia-A, Rio
 * Chico, …") is refused, as are symbols an address never has.
 *
 * resources/js/lib/address.ts addressPartError() applies the same checks in the forms.
 */
class AddressPart implements ValidationRule
{
    public const HOUSE = 'house';

    public const STREET = 'street';

    public const LINE = 'line';

    /** Letters, digits, spaces and . , # - / ' ( ) : only. */
    private const CHARSET = "/^[\pL\pM\pN\s.,#\-\/'():]+$/u";

    /** Short forms that have no vowel but are real address words. */
    private const ABBREVIATIONS = ['blk', 'blvd', 'brgy', 'bldg', 'hwy', 'nhw', 'prk', 'rd', 'st', 'sts', 'pls'];

    public function __construct(private string $part = self::LINE) {}

    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        if ($value === null || trim((string) $value) === '') {
            return;
        }

        if ($message = self::problem((string) $value, $this->part)) {
            $fail($message);
        }
    }

    /** Why the value is not a usable address part, or null when it is. */
    public static function problem(string $value, string $part): ?string
    {
        $value = trim($value);
        $label = match ($part) {
            self::HOUSE => 'house no. / block / lot',
            self::STREET => 'street',
            default => 'address',
        };

        if (! preg_match(self::CHARSET, $value)) {
            return "The {$label} may only contain letters, numbers, spaces and . , # - /";
        }

        if (self::looksMashed($value)) {
            return "The {$label} does not look like a real address. Check the spelling.";
        }

        if ($part === self::HOUSE && ! preg_match('/\pN/u', $value)) {
            return 'Enter the house no., block or lot number (e.g. 12 or Blk 1 Lot 23), or leave it blank if there is none.';
        }

        if ($part === self::STREET && preg_match_all('/\pL/u', $value) < 2) {
            return 'Enter the name of the street.';
        }

        return null;
    }

    /**
     * Any word that no address has: five or more consonants in a row, four or
     * more letters with no vowel at all, or the same letter or short chunk
     * typed over and over ("aaaa", "sksksk").
     */
    private static function looksMashed(string $value): bool
    {
        preg_match_all('/\pL+/u', mb_strtolower($value), $words);

        foreach ($words[0] as $word) {
            $plain = self::unaccent($word);

            if (preg_match('/[bcdfghjklmnpqrstvwxz]{5,}/', $plain)) {
                return true;
            }
            if (strlen($plain) >= 4 && ! preg_match('/[aeiouy]/', $plain) && ! in_array($plain, self::ABBREVIATIONS, true)) {
                return true;
            }
            if (preg_match('/(.)\1\1/', $plain) || preg_match('/(..+?)\1\1/', $plain)) {
                return true;
            }
        }

        return false;
    }

    private static function unaccent(string $word): string
    {
        return strtr($word, ['ñ' => 'n', 'á' => 'a', 'é' => 'e', 'í' => 'i', 'ó' => 'o', 'ú' => 'u', 'ü' => 'u']);
    }
}
