<?php

namespace App\Rules;

use Closure;
use Illuminate\Contracts\Validation\ValidationRule;

/**
 * Validates a Philippine mobile number in +63 country-code format:
 * +63 followed by exactly 10 digits, the first of which must be 9
 * (e.g. +639171234567). Rejects any number where the local subscriber
 * portion starts with 0.
 */
class PhilippineMobileNumber implements ValidationRule
{
    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        if (!is_string($value) || !preg_match('/^\+639\d{9}$/', $value)) {
            $fail('The :attribute must be a valid Philippine mobile number in +63 format (e.g. +639171234567).');
        }
    }
}
