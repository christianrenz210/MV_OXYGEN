<?php

namespace App\Services;

use App\Models\IpCheck;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Is this IP a VPN, proxy or server (rather than a home or mobile
 * connection)? Asked of proxycheck.io once per IP and remembered for
 * IpCheck::KEEP_DAYS. Anything that goes wrong — the service down or slow,
 * the day's free lookups used up — answers "not a VPN": the site must never
 * refuse real customers because a lookup failed.
 *
 * Works without an account (100 lookups a day); PROXYCHECK_KEY, if set,
 * raises that to 1,000. Each IP is looked up once a month, so 100 is plenty
 * for this site (its busiest day so far had 13 different IPs).
 */
class IpReputation
{
    /** proxycheck.io's free lookups a day: without an account, and with a free key. */
    public const DAILY_LIMIT_WITHOUT_KEY = 100;

    public const DAILY_LIMIT_WITH_KEY = 1000;

    /** Connection types refused by "Block VPN and server IPs". */
    private const SERVER_TYPES = ['VPN', 'OpenVPN', 'Hosting', 'TOR', 'SOCKS', 'SOCKS4', 'SOCKS5', 'HTTP', 'HTTPS', 'Compromised Server'];

    public static function hasKey(): bool
    {
        return filled(config('services.proxycheck.key'));
    }

    public static function dailyLimit(): int
    {
        return self::hasKey() ? self::DAILY_LIMIT_WITH_KEY : self::DAILY_LIMIT_WITHOUT_KEY;
    }

    public function isVpn(string $ip): bool
    {
        return (bool) $this->check($ip)?->is_vpn;
    }

    public function check(string $ip): ?IpCheck
    {
        $known = IpCheck::where('ip', $ip)->first();
        if ($known?->isFresh()) {
            return $known;
        }
        if (self::lookupsToday() >= self::dailyLimit()) {
            return $known;
        }

        try {
            Cache::add(self::counterKey(), 0, now()->addDays(2));
            Cache::increment(self::counterKey());

            $response = Http::timeout(2)->connectTimeout(2)->acceptJson()
                ->get("https://proxycheck.io/v2/{$ip}", array_filter(['key' => config('services.proxycheck.key'), 'vpn' => 1, 'asn' => 1]));
            // Not $response->json($ip): the dots in an IP would be read as nested keys.
            $answer = ($response->json() ?? [])[$ip] ?? null;

            if (! $response->ok() || ! is_array($answer) || ! in_array($response->json('status'), ['ok', 'warning'], true)) {
                Log::warning('proxycheck.io gave no answer', ['ip' => $ip, 'status' => $response->status(), 'message' => $response->json('message')]);

                return $known;
            }

            $type = (string) ($answer['type'] ?? '');

            return IpCheck::updateOrCreate(['ip' => $ip], [
                'country' => isset($answer['isocode']) ? substr((string) $answer['isocode'], 0, 2) : null,
                'is_vpn' => ($answer['proxy'] ?? 'no') === 'yes' || in_array($type, self::SERVER_TYPES, true),
                'vpn_type' => $type !== '' ? substr($type, 0, 40) : null,
                'provider' => isset($answer['provider']) ? substr((string) $answer['provider'], 0, 255) : null,
                'checked_at' => now(),
            ]);
        } catch (Throwable $e) {
            Log::warning('proxycheck.io lookup failed: ' . $e->getMessage(), ['ip' => $ip]);

            return $known;
        }
    }

    public static function lookupsToday(): int
    {
        return (int) Cache::get(self::counterKey(), 0);
    }

    /** proxycheck.io counts its free lookups per UTC day. */
    private static function counterKey(): string
    {
        return 'proxycheck-lookups:' . now('UTC')->toDateString();
    }

    /**
     * A genuine Google or Bing crawler: the user agent says so, the IP's
     * reverse DNS is Google's or Microsoft's, and that name points back to
     * the same IP. A script that only copies the user agent fails.
     */
    public function isSearchBot(string $ip, ?string $userAgent): bool
    {
        if (! preg_match('/googlebot|google-inspectiontool|bingbot/i', (string) $userAgent)) {
            return false;
        }

        return Cache::remember("search-bot:{$ip}", now()->addDay(), function () use ($ip) {
            $host = $this->reverseDns($ip);
            if ($host === null || ! preg_match('/\.(googlebot\.com|google\.com|search\.msn\.com)$/i', $host)) {
                return false;
            }

            return in_array($ip, $this->forwardDns($host), true);
        });
    }

    protected function reverseDns(string $ip): ?string
    {
        $host = @gethostbyaddr($ip);

        return is_string($host) && $host !== $ip ? $host : null;
    }

    /** @return array<int, string> */
    protected function forwardDns(string $host): array
    {
        return @gethostbynamel($host) ?: [];
    }
}
