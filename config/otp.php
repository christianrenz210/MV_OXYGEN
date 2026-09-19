<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Verification Code Lifetime
    |--------------------------------------------------------------------------
    |
    | How long an emailed verification code stays valid, in minutes.
    |
    | The verification screen reads this same value, so the countdown a customer
    | is shown can never drift away from what the server actually enforces.
    | Change it here and both move together.
    |
    */

    'expiry_minutes' => env('OTP_EXPIRY_MINUTES', 15),

    /*
    |--------------------------------------------------------------------------
    | Resend Cooldown
    |--------------------------------------------------------------------------
    |
    | Seconds a customer must wait between requesting new codes. The button is
    | disabled for this long, and the route is rate limited to match — the
    | countdown alone only stops honest mistakes, not repeated requests.
    |
    */

    'resend_cooldown_seconds' => env('OTP_RESEND_COOLDOWN', 60),

];
