<?php

namespace App\Support;

use Illuminate\Http\Request;

/**
 * The visitor's real IP address.
 *
 * On Vercel every request reaches the app through Vercel's proxy, so the
 * connection IP is Vercel's. Vercel puts the visitor's address in
 * x-vercel-forwarded-for / x-real-ip and overwrites anything a visitor sends
 * in those headers, so they can be trusted there — and only there. Locally the
 * connection IP is used, so the headers cannot be spoofed.
 */
class ClientIp
{
    public static function of(Request $request): string
    {
        if (getenv('VERCEL')) {
            foreach (['x-vercel-forwarded-for', 'x-real-ip'] as $header) {
                $ip = trim(explode(',', (string) $request->header($header))[0]);
                if (filter_var($ip, FILTER_VALIDATE_IP)) {
                    return $ip;
                }
            }
        }

        return (string) $request->ip();
    }

    /**
     * The visitor's country ("PH"), from Vercel's x-vercel-ip-country header —
     * set by Vercel and trusted only there, like the IP. Null elsewhere.
     */
    public static function country(Request $request): ?string
    {
        if (! getenv('VERCEL')) {
            return null;
        }
        $code = strtoupper(trim((string) $request->header('x-vercel-ip-country')));

        return preg_match('/^[A-Z]{2}$/', $code) ? $code : null;
    }

    /** Browser and system in words, e.g. "Chrome on Android". */
    public static function device(?string $agent): string
    {
        $ua = (string) $agent;
        if ($ua === '') {
            return 'Unknown device';
        }
        if (self::isBot($ua)) {
            return 'Bot / script';
        }

        $browser = match (true) {
            str_contains($ua, 'Edg/') => 'Edge',
            str_contains($ua, 'OPR/') || str_contains($ua, 'Opera') => 'Opera',
            str_contains($ua, 'SamsungBrowser') => 'Samsung Internet',
            str_contains($ua, 'FBAN') || str_contains($ua, 'FBAV') => 'Facebook app',
            str_contains($ua, 'Chrome/') => 'Chrome',
            str_contains($ua, 'Firefox/') => 'Firefox',
            str_contains($ua, 'Safari/') => 'Safari',
            default => 'Browser',
        };
        $os = match (true) {
            str_contains($ua, 'Android') => 'Android',
            str_contains($ua, 'iPhone') || str_contains($ua, 'iPad') => 'iOS',
            str_contains($ua, 'Windows') => 'Windows',
            str_contains($ua, 'Mac OS X') => 'macOS',
            str_contains($ua, 'Linux') => 'Linux',
            default => 'unknown system',
        };

        return "{$browser} on {$os}";
    }

    public static function isBot(?string $agent): bool
    {
        return (bool) preg_match('/bot|crawl|spider|slurp|curl|wget|python|httpclient|headless|preview|monitor|uptime/i', (string) $agent);
    }
}
