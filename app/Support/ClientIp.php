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
 *
 * When the site is put behind Cloudflare for DDoS protection the chain becomes
 * visitor → Cloudflare → host (Vercel or Render) → app, so the address the host
 * reports is Cloudflare's edge, not the visitor. Cloudflare carries the real
 * visitor in CF-Connecting-IP (and its country in CF-IPCountry) and overwrites
 * whatever a visitor sends, so those are trusted — but only when the request
 * actually reached us through a Cloudflare address (one of the forwarded hops is
 * a Cloudflare edge). A client that hits the origin directly, bypassing
 * Cloudflare, cannot forge them: no Cloudflare hop is present, so we fall back
 * to the address the host saw.
 */
class ClientIp
{
    /**
     * Cloudflare's published proxy ranges (https://www.cloudflare.com/ips/).
     * These change rarely; refresh if Cloudflare ever announces new ranges.
     */
    private const CLOUDFLARE_RANGES = [
        // IPv4
        '173.245.48.0/20',
        '103.21.244.0/22',
        '103.22.200.0/22',
        '103.31.4.0/22',
        '141.101.64.0/18',
        '108.162.192.0/18',
        '190.93.240.0/20',
        '188.114.96.0/20',
        '197.234.240.0/22',
        '198.41.128.0/17',
        '162.158.0.0/15',
        '104.16.0.0/13',
        '104.24.0.0/14',
        '172.64.0.0/13',
        '131.0.72.0/22',
        // IPv6
        '2400:cb00::/32',
        '2606:4700::/32',
        '2803:f800::/32',
        '2405:b500::/32',
        '2405:8100::/32',
        '2a06:98c0::/29',
        '2c0f:f248::/32',
    ];

    public static function of(Request $request): string
    {
        if (self::throughCloudflare($request)) {
            $cf = trim((string) $request->header('cf-connecting-ip'));
            if (filter_var($cf, FILTER_VALIDATE_IP)) {
                return $cf;
            }
        }

        return self::edgeIp($request);
    }

    /**
     * The visitor's country ("PH"). Behind Cloudflare it comes from
     * CF-IPCountry; on Vercel from x-vercel-ip-country. Both are set by the
     * proxy and trusted only there, like the IP. Null elsewhere.
     */
    public static function country(Request $request): ?string
    {
        if (self::throughCloudflare($request)) {
            $code = strtoupper(trim((string) $request->header('cf-ipcountry')));
            if (preg_match('/^[A-Z]{2}$/', $code)) {
                return $code;
            }
        }

        if (! getenv('VERCEL')) {
            return null;
        }
        $code = strtoupper(trim((string) $request->header('x-vercel-ip-country')));

        return preg_match('/^[A-Z]{2}$/', $code) ? $code : null;
    }

    /** The address the host saw connect: Vercel's reported IP, or the socket/proxy IP otherwise. */
    private static function edgeIp(Request $request): string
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
     * Did this request reach us through Cloudflare? True only when Cloudflare's
     * own header is present AND one of the forwarded hops is a Cloudflare edge,
     * so a direct-to-origin client cannot forge CF-Connecting-IP.
     */
    private static function throughCloudflare(Request $request): bool
    {
        if (! filter_var(trim((string) $request->header('cf-connecting-ip')), FILTER_VALIDATE_IP)) {
            return false;
        }
        foreach (self::forwardedIps($request) as $ip) {
            if (self::isCloudflare($ip)) {
                return true;
            }
        }

        return false;
    }

    /** Every IP seen in the forwarding chain and on the socket. */
    private static function forwardedIps(Request $request): array
    {
        $ips = [];
        foreach (['x-vercel-forwarded-for', 'x-forwarded-for', 'x-real-ip'] as $header) {
            foreach (explode(',', (string) $request->header($header)) as $part) {
                $ip = trim($part);
                if (filter_var($ip, FILTER_VALIDATE_IP)) {
                    $ips[] = $ip;
                }
            }
        }
        $remote = (string) $request->server('REMOTE_ADDR');
        if (filter_var($remote, FILTER_VALIDATE_IP)) {
            $ips[] = $remote;
        }

        return $ips;
    }

    private static function isCloudflare(string $ip): bool
    {
        foreach (self::CLOUDFLARE_RANGES as $cidr) {
            if (self::inRange($ip, $cidr)) {
                return true;
            }
        }

        return false;
    }

    /** CIDR membership test that works for both IPv4 and IPv6. */
    private static function inRange(string $ip, string $cidr): bool
    {
        [$subnet, $bits] = explode('/', $cidr);
        $bits = (int) $bits;

        $ipBin = @inet_pton($ip);
        $subnetBin = @inet_pton($subnet);
        // Different families (v4 vs v6) have different byte lengths: no match.
        if ($ipBin === false || $subnetBin === false || strlen($ipBin) !== strlen($subnetBin)) {
            return false;
        }

        $whole = intdiv($bits, 8);
        $rem = $bits % 8;

        if ($whole > 0 && strncmp($ipBin, $subnetBin, $whole) !== 0) {
            return false;
        }
        if ($rem === 0) {
            return true;
        }

        $mask = chr((0xff << (8 - $rem)) & 0xff);

        return (ord($ipBin[$whole]) & ord($mask)) === (ord($subnetBin[$whole]) & ord($mask));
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
