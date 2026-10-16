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
    | Flooding from one network
    |--------------------------------------------------------------------------
    |
    | A script that drops cookies and gets a new IP on every connection
    | (on 5 Oct: 139.135.192.62, .182, .242 within seconds) never trips the
    | per-IP limit. More than this many pages a minute from one network
    | (an IPv4 /24 or IPv6 /64) answers the whole network with the fake
    | "paused" page for a few minutes. Never a lasting block: mobile networks
    | share their addresses between many customers. Staff devices pass.
    |
    */

    'network_per_minute' => (int) env('SECURITY_NETWORK_PER_MINUTE', 300),

    'network_slow_minutes' => (int) env('SECURITY_NETWORK_SLOW_MINUTES', 10),

    /*
    |--------------------------------------------------------------------------
    | Flood shield (Vercel Attack Challenge Mode)
    |--------------------------------------------------------------------------
    |
    | During a flood the app switches on Vercel's Attack Challenge Mode by
    | itself (App\Services\AttackShield), so the flood is answered at Vercel's
    | edge instead of using up the Hobby allowance: more than
    | refused_per_5_minutes refused requests, or auto_blocks_per_5_minutes
    | devices or IPs blocked automatically, in 5 minutes. It stays on for
    | `minutes` and switches itself off; a flood still going turns it on
    | again, for at most max_hours in a row. Admins are emailed.
    |
    | Needs a Vercel access token (Vercel → Account Settings → Tokens) and the
    | project id, set only in Vercel's environment settings, never in the
    | repo. Without them the admins are still emailed, so they can turn
    | Attack Challenge Mode on by hand.
    |
    */

    'shield' => [
        'token' => env('VERCEL_API_TOKEN'),
        'project' => env('VERCEL_PROJECT_ID'),
        'team' => env('VERCEL_TEAM_ID'),
        'refused_per_5_minutes' => (int) env('SHIELD_REFUSED_PER_5_MINUTES', 500),
        'auto_blocks_per_5_minutes' => (int) env('SHIELD_AUTO_BLOCKS_PER_5_MINUTES', 3),
        'minutes' => (int) env('SHIELD_MINUTES', 60),
        'max_hours' => (int) env('SHIELD_MAX_HOURS', 24),
    ],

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

    /*
    |--------------------------------------------------------------------------
    | Cloudflare addresses
    |--------------------------------------------------------------------------
    |
    | The site is also served through Cloudflare (cloudflare/), which proxies
    | to Vercel and names the address the visitor used in X-MV-Proxy-Host.
    | Links the app builds — above all Google's sign-in callback, which must
    | match on the way out and on the way back — then use that address.
    | Only these hosts are accepted, so the header cannot point links anywhere
    | else.
    |
    */

    'proxy_hosts' => array_filter(array_map('trim', explode(',', (string) env(
        'PROXY_HOSTS',
        'mv-oxygen-trading.pages.dev,mv-oxygen-trading.mv-oxygen.workers.dev'
    )))),

];
