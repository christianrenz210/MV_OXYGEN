<?php

namespace App\Services;

use App\Http\Middleware\LogVisitorPages;
use App\Models\BlockedDevice;
use App\Models\BlockedIp;
use App\Models\SecuritySetting;
use App\Models\StaffDevice;
use App\Support\ClientIp;
use App\Support\DeviceId;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\IpUtils;
use Symfony\Component\HttpFoundation\Response;

/**
 * Who gets the "Access blocked" page (Admin → Security).
 *
 * Blocked when the device, the IP or a range containing the IP is blocked.
 * A blocked device that turns up on a new IP gets that IP blocked too, and a
 * device or IP opening more than config('security.flood_per_minute') pages a
 * minute is blocked automatically.
 * Automatic blocks stay until the admin unblocks them.
 *
 * With the Security page's switches on, visitors from outside the Philippines
 * and visitors on a VPN or server IP are refused too — except staff devices,
 * genuine search engines and the payment webhook.
 *
 * Security scanners (OWASP ZAP and the like) are answered with a bare 403
 * and blocked: at once when the tool names itself, after STRIKES attack
 * requests in 10 minutes, or after NOT_FOUND_PER_MINUTE "page not found"s.
 *
 * Staff can never be locked out automatically: their devices are not counted
 * for flooding, and an IP a staff device used in the last day is never put on
 * the block list by an automatic rule (a provider shares its addresses
 * between many customers — on 5 Oct the admin's own provider IPs were
 * flood-blocked). Browser live-connection retries (WebSocket) are not pages.
 *
 * Attackers are not told they were caught: floods, attack scans and
 * automatically blocked devices and IPs get DECOY or ATTACK, answered with a
 * copy of Vercel's "deployment paused" error (App\Support\PausedDecoy).
 * Someone the admin blocked by hand still sees "Access blocked".
 *
 * A script that drops its cookies and gets a new IP on every connection
 * passes the per-IP limit, so pages are also counted per network (an IPv4
 * /24): over config('security.network_per_minute') answers that whole
 * network with the decoy (NETWORK) for a few minutes, then it ends by itself.
 *
 * Refused requests and automatic blocks are counted for the flood shield
 * (App\Services\AttackShield), which switches on Vercel's Attack Challenge
 * Mode when there are too many.
 */
class VisitorGuard
{
    public const BLOCKED = 'blocked';

    public const OUTSIDE_PH = 'outside_ph';

    public const VPN = 'vpn';

    public const ATTACK = 'attack';

    /** Flooding or automatically blocked: answered with the fake "paused" page. */
    public const DECOY = 'decoy';

    /** A flooding network, slowed for a few minutes: also the fake "paused" page. */
    public const NETWORK = 'flood_network';

    /** Attack requests (payloads, trap paths) allowed in 10 minutes before the block. */
    public const STRIKES = 3;

    /** "Page not found" answers in one minute before it counts as hunting for hidden pages. */
    public const NOT_FOUND_PER_MINUTE = 30;

    private const REASON = 'mv_refused_reason';

    /** Never refused for country or VPN: Airwallex's servers are abroad, files and the health check carry no risk. */
    private const ALWAYS_THROUGH = ['webhooks/*', 'up', 'build/*', 'storage/*', 'favicon.ico', 'robots.txt'];

    public function __construct(private IpReputation $reputation, private AttackScan $scan, private AttackShield $shield)
    {
    }

    public function floodLimit(): int
    {
        return max((int) config('security.flood_per_minute', 120), 1);
    }

    public function isBlocked(Request $request): bool
    {
        return $this->verdict($request) !== null;
    }

    /** Why this request is refused (BLOCKED, DECOY, NETWORK, ATTACK, OUTSIDE_PH or VPN), or null to let it through. */
    public function verdict(Request $request): ?string
    {
        [$device, $known] = DeviceId::resolve($request);
        $ip = ClientIp::of($request);

        $staff = $known && in_array($device, StaffDevice::list(), true);
        if ($staff) {
            $this->rememberStaffIp($ip);
        }

        if ($known && in_array($device, BlockedDevice::list(), true)) {
            $this->followDevice($request, $device, $ip);

            return $this->refuse($request, BlockedDevice::isAutomatic($device) ? self::DECOY : self::BLOCKED);
        }

        if (in_array($ip, BlockedIp::list(), true)) {
            return $this->refuse($request, BlockedIp::isAutomatic($ip) ? self::DECOY : self::BLOCKED);
        }
        if ($this->inBlockedRange($ip)) {
            return $this->refuse($request, self::BLOCKED);
        }

        if ($this->attackScan($request, $device, $known, $ip)) {
            return $this->refuse($request, self::ATTACK);
        }

        if ($reason = $this->regionOrVpn($request, $device, $known, $ip)) {
            return $this->refuse($request, $reason);
        }

        // A network already slowed is answered before anything is counted.
        $network = ! $staff && self::countsAsPage($request) ? self::networkOf($ip) : null;
        if ($network !== null && Cache::has("net-slow:{$network}")) {
            return $this->refuse($request, self::NETWORK);
        }

        if ($this->flooding($request, $device, $known, $staff, $ip)) {
            return $this->refuse($request, self::DECOY);
        }

        return $network !== null && $this->networkFlood($network) ? $this->refuse($request, self::NETWORK) : null;
    }

    public function networkLimit(): int
    {
        return max((int) config('security.network_per_minute', 300), 1);
    }

    /**
     * The network an IP is counted under: its IPv4 /24 (139.135.192.0/24) or
     * IPv6 /64. Null for a private or local address, which is never slowed.
     */
    public static function networkOf(string $ip): ?string
    {
        if (! self::blockableIp($ip)) {
            return null;
        }
        if (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4) !== false) {
            return implode('.', array_slice(explode('.', $ip), 0, 3)) . '.0/24';
        }
        $packed = inet_pton($ip);

        return $packed === false ? null : inet_ntop(substr($packed, 0, 8) . str_repeat("\0", 8)) . '/64';
    }

    /** Over the limit this minute: the whole network gets the decoy for a few minutes. */
    private function networkFlood(string $network): bool
    {
        $hits = RateLimiter::hit("flood:net:{$network}", 60);
        if ($hits <= $this->networkLimit()) {
            return false;
        }

        Cache::put("net-slow:{$network}", $hits, now()->addMinutes(max((int) config('security.network_slow_minutes', 10), 1)));

        return true;
    }

    /** An IP a staff device used in the last day: automatic rules never block it. */
    public static function isStaffIp(string $ip): bool
    {
        return Cache::has("staff-ip:{$ip}");
    }

    private function rememberStaffIp(string $ip): void
    {
        if (! self::isStaffIp($ip)) {
            Cache::put("staff-ip:{$ip}", true, now()->addDay());
        }
    }

    /** An IP an automatic rule may block: public, and not one staff are using. */
    private static function autoBlockableIp(string $ip): bool
    {
        return self::blockableIp($ip) && ! self::isStaffIp($ip);
    }

    /**
     * A browser (or one of its extensions) retrying a live WebSocket
     * connection — /ws/ws over and over. Not a page someone opened.
     */
    private static function liveConnection(Request $request): bool
    {
        return strtolower((string) $request->header('Upgrade')) === 'websocket'
            || $request->is('ws', 'ws/*', '*/ws', '*/ws/*');
    }

    /** The reason this request was refused, for the visitor log. */
    public static function refusedReason(Request $request): ?string
    {
        $reason = $request->attributes->get(self::REASON);

        return in_array($reason, [self::OUTSIDE_PH, self::VPN, self::ATTACK, self::DECOY, self::NETWORK], true) ? $reason : null;
    }

    private function refuse(Request $request, string $reason): string
    {
        $request->attributes->set(self::REASON, $reason);
        if (in_array($reason, [self::ATTACK, self::DECOY, self::NETWORK], true)) {
            $this->shield->noteRefused();
        }

        return $reason;
    }

    /**
     * A scanner tool, a trap path or an attack payload. True means "answer
     * this one with a bare 403"; the device and IP are blocked at once for a
     * named tool, or after STRIKES of the others in 10 minutes.
     */
    private function attackScan(Request $request, string $device, bool $known, string $ip): bool
    {
        if (! config('security.scan_shield', true)) {
            return false;
        }
        if ($request->is(...self::ALWAYS_THROUGH) || ($known && in_array($device, StaffDevice::list(), true))) {
            return false;
        }

        if ($tool = $this->scan->scannerTool($request->userAgent())) {
            $this->blockScanner($request, $device, $known, $ip, "scanner tool \"{$tool}\"");

            return true;
        }

        $strike = $this->scan->strike($request);
        if ($strike === null) {
            return false;
        }

        $hits = RateLimiter::hit($known ? "strike:device:{$device}" : "strike:ip:{$ip}", 600);
        if ($hits >= self::STRIKES) {
            $this->blockScanner($request, $device, $known, $ip, "{$hits} attack requests in 10 minutes, latest: {$strike}");
        }

        return true;
    }

    /**
     * After the page is served: many "page not found" answers in a minute is
     * a scanner hunting for hidden pages (/admin, /backup, /old…).
     */
    public function noteResponse(Request $request, Response $response): void
    {
        if (! config('security.scan_shield', true) || $response->getStatusCode() !== 404
            || $request->is(...self::ALWAYS_THROUGH) || self::liveConnection($request)) {
            return;
        }
        [$device, $known] = DeviceId::resolve($request);
        if ($known && in_array($device, StaffDevice::list(), true)) {
            return;
        }

        $ip = ClientIp::of($request);
        $hits = RateLimiter::hit($known ? "notfound:device:{$device}" : "notfound:ip:{$ip}", 60);
        if ($hits > self::NOT_FOUND_PER_MINUTE) {
            $this->blockScanner($request, $device, $known, $ip, "hunting for hidden pages, {$hits} not found in 1 minute");
        }
    }

    private function blockScanner(Request $request, string $device, bool $known, string $ip, string $why): void
    {
        $reason = Str::limit("Automatic: attack scan — {$why} ({$request->method()} " . Str::limit($request->getRequestUri(), 80) . ')', 250);
        $new = false;

        if ($known) {
            $new = BlockedDevice::firstOrCreate(['device_id' => $device], [
                'source' => BlockedIp::AUTO_SCAN,
                'reason' => $reason,
                'last_ip' => $ip,
                'user_agent' => Str::limit((string) $request->userAgent(), 1000, ''),
            ])->wasRecentlyCreated;
        }
        if (self::autoBlockableIp($ip)) {
            $new = BlockedIp::firstOrCreate(['ip' => $ip], [
                'source' => BlockedIp::AUTO_SCAN,
                'device_id' => $known ? $device : null,
                'reason' => $reason,
            ])->wasRecentlyCreated || $new;
        }
        if ($new) {
            $this->shield->noteAutoBlock();
        }
    }

    /** "Philippines only" and "Block VPN and server IPs", when switched on. */
    private function regionOrVpn(Request $request, string $device, bool $known, string $ip): ?string
    {
        $philippinesOnly = SecuritySetting::isOn(SecuritySetting::PHILIPPINES_ONLY);
        $blockVpn = SecuritySetting::isOn(SecuritySetting::BLOCK_VPN);
        if (! $philippinesOnly && ! $blockVpn) {
            return null;
        }

        if ($request->is(...self::ALWAYS_THROUGH)
            || ($known && in_array($device, StaffDevice::list(), true))
            || $this->reputation->isSearchBot($ip, $request->userAgent())) {
            return null;
        }

        if ($philippinesOnly) {
            $country = ClientIp::country($request);
            if ($country !== null && $country !== 'PH') {
                return self::OUTSIDE_PH;
            }
        }

        // A private or local address is never a VPN worth looking up.
        if ($blockVpn && self::blockableIp($ip) && $this->reputation->isVpn($ip)) {
            return self::VPN;
        }

        return null;
    }

    private function inBlockedRange(string $ip): bool
    {
        foreach (BlockedIp::ranges() as $range) {
            if (IpUtils::checkIp($ip, $range)) {
                return true;
            }
        }

        return false;
    }

    /** The blocked device is on an IP we have not seen it on: block that IP too. */
    private function followDevice(Request $request, string $device, string $ip): void
    {
        if (! self::autoBlockableIp($ip) || in_array($ip, BlockedIp::list(), true)) {
            return;
        }

        $label = DeviceId::label($device);
        BlockedIp::firstOrCreate(['ip' => $ip], [
            'source' => BlockedIp::AUTO_DEVICE,
            'device_id' => $device,
            'reason' => "Automatic: used by blocked device {$label}",
        ]);
        BlockedDevice::where('device_id', $device)->update(['last_ip' => $ip, 'updated_at' => now()]);
    }

    /**
     * Pages opened in the last minute, by device when the browser sent its id,
     * otherwise by IP (scripts that never keep cookies). Staff devices and
     * live-connection retries are not counted.
     */
    private function flooding(Request $request, string $device, bool $known, bool $staff, string $ip): bool
    {
        if ($staff || ! self::countsAsPage($request)) {
            return false;
        }

        $key = $known ? "flood:device:{$device}" : "flood:ip:{$ip}";
        $hits = RateLimiter::hit($key, 60);
        if ($hits <= $this->floodLimit()) {
            return false;
        }

        $reason = "Automatic: flooding — {$hits} pages in 1 minute";
        $blocked = false;
        $new = false;

        if ($known) {
            $new = BlockedDevice::firstOrCreate(['device_id' => $device], [
                'source' => BlockedIp::AUTO_FLOOD,
                'reason' => $reason,
                'last_ip' => $ip,
                'user_agent' => Str::limit((string) $request->userAgent(), 1000, ''),
            ])->wasRecentlyCreated;
            $blocked = true;
        }

        if (self::autoBlockableIp($ip)) {
            $new = BlockedIp::firstOrCreate(['ip' => $ip], [
                'source' => BlockedIp::AUTO_FLOOD,
                'device_id' => $known ? $device : null,
                'reason' => $reason,
            ])->wasRecentlyCreated || $new;
            $blocked = true;
        } elseif (self::isStaffIp($ip)) {
            // Shared with staff: refuse the excess, but put nothing on the list.
            $blocked = true;
        }

        if ($new) {
            $this->shield->noteAutoBlock();
        }

        return $blocked;
    }

    /** A page someone opened: not a file, a background call, a prefetch or a live-connection retry. */
    private static function countsAsPage(Request $request): bool
    {
        return ! $request->is(...LogVisitorPages::NOT_PAGES) && $request->header('Purpose') !== 'prefetch'
            && ! self::liveConnection($request);
    }

    /**
     * Never block a private or local address automatically: on a laptop every
     * request comes from 127.0.0.1, and that would lock the developer out.
     */
    public static function blockableIp(string $ip): bool
    {
        return filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE) !== false;
    }
}
