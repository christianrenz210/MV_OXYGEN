<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Flooding
    |--------------------------------------------------------------------------
    |
    | A device (or, without one, an IP) opening more pages than this in one
    | minute is blocked automatically and stays blocked until the admin
    | unblocks it (Admin → Settings → Security). Normal browsing is a few
    | pages a minute; the visitor who prompted this opened 717 in 3 minutes.
    |
    */

    'flood_per_minute' => (int) env('SECURITY_FLOOD_PER_MINUTE', 120),

    /*
    |--------------------------------------------------------------------------
    | Attack-scan shield
    |--------------------------------------------------------------------------
    |
    | Scanner tools, attack payloads, trap paths and 404 hunting are answered
    | with 403 and blocked (App\Services\VisitorGuard). Always on in
    | production; switched off only on a throw-away local copy so a real
    | OWASP ZAP audit can see the pages behind it.
    |
    */

    'scan_shield' => (bool) env('SECURITY_SCAN_SHIELD', true),

    /*
    |--------------------------------------------------------------------------
    | Content Security Policy
    |--------------------------------------------------------------------------
    |
    | Enforced: the browser refuses scripts the policy does not list, so an
    | injected <script> cannot run. Inline scripts carry a one-time nonce
    | (App\Http\Middleware\SecurityHeaders). Set CSP_ENFORCE=false to fall
    | back to report-only (reports, blocks nothing) without a code change.
    |
    */

    'csp_enforce' => (bool) env('CSP_ENFORCE', true),

];
