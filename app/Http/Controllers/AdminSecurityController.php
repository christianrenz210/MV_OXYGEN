<?php

namespace App\Http\Controllers;

use App\Models\BlockedDevice;
use App\Models\BlockedIp;
use App\Models\IpCheck;
use App\Models\PageVisit;
use App\Models\SecuritySetting;
use App\Models\StaffDevice;
use App\Services\AttackShield;
use App\Services\IpReputation;
use App\Models\User;
use App\Support\ClientIp;
use App\Support\DeviceId;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\IpUtils;

/**
 * Admin → Security: who is on the site now (signed in or not), every page
 * opened by visitors who are not signed in, with their real IP and device,
 * and blocking — by device, IP address or IP range. Automatic blocks
 * (flooding, a blocked device on a new IP) are listed with the manual ones.
 */
class AdminSecurityController extends Controller
{
    /** "On the site now" = active in the last few minutes. */
    private const ONLINE_MINUTES = 5;

    private const SOURCES = [
        BlockedIp::MANUAL => 'Manual',
        BlockedIp::AUTO_FLOOD => 'Automatic: flooding',
        BlockedIp::AUTO_DEVICE => 'Automatic: blocked device',
        BlockedIp::AUTO_SCAN => 'Automatic: attack scan',
    ];

    public function index(Request $request): Response
    {
        PageVisit::prune();
        IpCheck::prune();
        // The admin's own browser is a staff device: the switches never lock it out.
        StaffDevice::remember(DeviceId::of($request), $request->user());

        $tab = in_array($request->query('tab'), ['online', 'visits', 'blocked'], true) ? $request->query('tab') : 'online';
        $manila = fn ($t) => $t ? CarbonImmutable::parse($t)->setTimezone('Asia/Manila')->format('M j, Y g:i:s A') : null;
        $todayStart = CarbonImmutable::now('Asia/Manila')->startOfDay()->utc();
        $ips = BlockedIp::with('blockedBy:id,name')->latest()->get();
        $devices = BlockedDevice::with('blockedBy:id,name')->latest()->get();
        $isBlocked = $this->blockedTest($ips, $devices);

        return Inertia::render('admin/security', [
            'tab' => $tab,
            'myIp' => ClientIp::of($request),
            'myDevice' => DeviceId::of($request),
            'onlineMinutes' => self::ONLINE_MINUTES,
            'keepDays' => PageVisit::KEEP_DAYS,
            'floodPerMinute' => (int) config('security.flood_per_minute', 120),
            'kpis' => [
                'online_users' => $this->online()->whereNotNull('user_id')->count(),
                'online_visitors' => $this->online()->whereNull('user_id')->count(),
                'visits_today' => PageVisit::where('created_at', '>=', $todayStart)->where('is_bot', false)->count(),
                'visitor_ips_today' => PageVisit::where('created_at', '>=', $todayStart)->where('is_bot', false)->distinct()->count('ip'),
                'blocked' => $ips->count() + $devices->count(),
            ],
            'online' => $this->onlineRows($isBlocked, $manila),
            'visits' => $this->visits($request, $isBlocked, $manila),
            'filters' => [
                'ip' => (string) $request->query('ip', ''),
                'device' => (string) $request->query('device', ''),
                'bots' => $request->boolean('bots'),
            ],
            'blocked' => $this->blockedRows($ips, $devices, $manila),
            'protection' => $this->protection(),
        ]);
    }

    /** The two switches, and what they have refused in the last 24 hours. */
    private function protection(): array
    {
        $since = now()->subDay();
        $refused = PageVisit::where('created_at', '>=', $since)->whereNotNull('refused_reason')
            ->selectRaw('refused_reason, count(*) as n')->groupBy('refused_reason')->pluck('n', 'refused_reason');

        return [
            'philippines_only' => SecuritySetting::isOn(SecuritySetting::PHILIPPINES_ONLY),
            'block_vpn' => SecuritySetting::isOn(SecuritySetting::BLOCK_VPN),
            'block_inspect' => SecuritySetting::blocksInspect(),
            'has_key' => IpReputation::hasKey(),
            'refused_outside_ph' => (int) ($refused['outside_ph'] ?? 0),
            'refused_vpn' => (int) ($refused['vpn'] ?? 0),
            'refused_attack' => (int) ($refused['attack'] ?? 0),
            'refused_decoy' => (int) ($refused['decoy'] ?? 0),
            'refused_network' => (int) ($refused['flood_network'] ?? 0),
            'network_per_minute' => (int) config('security.network_per_minute', 300),
            'network_slow_minutes' => (int) config('security.network_slow_minutes', 10),
            'shield' => app(AttackShield::class)->status(),
            'lookups_today' => IpReputation::lookupsToday(),
            'lookup_limit' => IpReputation::dailyLimit(),
        ];
    }

    /**
     * What attackers see: the fake Vercel "deployment paused" page. The files
     * behind it (public/paused.*) cannot be opened directly, so this is where
     * the admin can look at it.
     */
    public function pausedPreview(Request $request)
    {
        return response(\App\Support\PausedDecoy::page('sin1::q7k2m-1791254113782-a41c9e07b3d5'))
            ->header('X-Robots-Tag', 'noindex');
    }

    /** Switch "Philippines only" or "Block VPN and server IPs" on or off. */
    public function protect(Request $request)
    {
        $data = $request->validate([
            'philippines_only' => 'sometimes|boolean',
            'block_vpn' => 'sometimes|boolean',
            'block_inspect' => 'sometimes|boolean',
        ]);

        // Whoever switches these on is never locked out by them.
        StaffDevice::remember(DeviceId::of($request), $request->user());

        $labels = [
            SecuritySetting::PHILIPPINES_ONLY => 'Philippines only',
            SecuritySetting::BLOCK_VPN => 'Block VPN and server IPs',
            SecuritySetting::BLOCK_INSPECT => 'Block Inspect',
        ];
        $changed = [];
        foreach ($labels as $key => $label) {
            if (array_key_exists($key, $data)) {
                SecuritySetting::set($key, (bool) $data[$key], $request->user()->id);
                $changed[] = "\"{$label}\" is " . ($data[$key] ? 'ON' : 'OFF');
            }
        }

        return back()->with('success', $changed ? implode('; ', $changed) . '.' : 'Nothing changed.');
    }

    /** The flood shield (Vercel Attack Challenge Mode): on for 1 or 24 hours, or off now. */
    public function shield(Request $request, AttackShield $shield)
    {
        $data = $request->validate([
            'on' => 'required|boolean',
            'hours' => 'required_if:on,true|integer|in:1,24',
        ]);

        if (! AttackShield::configured()) {
            return back()->with('error', 'The shield needs a Vercel token first (VERCEL_API_TOKEN and VERCEL_PROJECT_ID in Vercel’s environment settings). Until then, use Vercel → Firewall → Attack Challenge Mode.');
        }

        if ($data['on']) {
            $hours = (int) $data['hours'];

            return $shield->turnOn($hours, $request->user())
                ? back()->with('success', 'The shield is ON for ' . ($hours === 1 ? '1 hour' : "{$hours} hours") . '. Every visitor gets Vercel’s browser check first; it switches itself off at the end time.')
                : back()->with('error', 'Vercel did not accept the request. Check the token, or turn it on in Vercel → Firewall.');
        }

        return $shield->turnOff($request->user())
            ? back()->with('success', 'The shield is OFF. Visitors no longer get the browser check.')
            : back()->with('error', 'Vercel did not accept the request. Check the token, or turn it off in Vercel → Firewall.');
    }

    /** Block an IP address or a range (45.128.37.0/24), and optionally the device seen with it. */
    public function block(Request $request)
    {
        $data = $request->validate([
            'ip' => ['required', 'string', 'max:50', function ($attribute, $value, $fail) {
                if (! self::validTarget(trim((string) $value))) {
                    $fail('Enter an IP address such as 203.177.12.45, or a range such as 45.128.37.0/24 (IPv4 ranges from /16 to /32).');
                }
            }],
            'reason' => 'nullable|string|max:255',
            'device_id' => ['nullable', 'string', fn ($a, $v, $fail) => DeviceId::valid($v) ? null : $fail('Unknown device.')],
        ]);
        $target = trim($data['ip']);
        $myIp = ClientIp::of($request);

        // Never let the admin lock themself out from where they are now.
        if ($target === $myIp || (str_contains($target, '/') && IpUtils::checkIp($myIp, $target))) {
            return back()->with('error', str_contains($target, '/')
                ? "That range contains your own current IP ({$myIp}) — blocking it would lock you out."
                : 'That is your own current IP address — blocking it would lock you out.');
        }

        BlockedIp::updateOrCreate(['ip' => $target], [
            'reason' => $data['reason'] ?? null,
            'source' => BlockedIp::MANUAL,
            'device_id' => $data['device_id'] ?? null,
            'blocked_by' => $request->user()->id,
        ]);

        $alsoDevice = ! empty($data['device_id']) && $data['device_id'] !== DeviceId::of($request);
        if ($alsoDevice) {
            $this->blockDeviceId($data['device_id'], $data['reason'] ?? null, $request);
        }

        $what = str_contains($target, '/') ? "Every address in {$target}" : $target;

        return back()->with('success', "{$what} is blocked"
            . ($alsoDevice ? ', and so is device ' . DeviceId::label($data['device_id']) . ' on any IP' : '')
            . '. Every page now shows "Access blocked".');
    }

    public function unblock(BlockedIp $blockedIp)
    {
        $blockedIp->delete();

        return back()->with('success', "{$blockedIp->ip} is unblocked.");
    }

    public function blockDevice(Request $request)
    {
        $data = $request->validate([
            'device_id' => ['required', 'string', fn ($a, $v, $fail) => DeviceId::valid($v) ? null : $fail('Unknown device.')],
            'reason' => 'nullable|string|max:255',
        ]);

        if ($data['device_id'] === DeviceId::of($request)) {
            return back()->with('error', 'That is the browser you are using now — blocking it would lock you out.');
        }

        $this->blockDeviceId($data['device_id'], $data['reason'] ?? null, $request);

        return back()->with('success', 'Device ' . DeviceId::label($data['device_id']) . ' is blocked on every IP. New IPs it turns up on are blocked too.');
    }

    /** Unblocking a device also lets go of the IPs it was caught on automatically. */
    public function unblockDevice(BlockedDevice $blockedDevice)
    {
        $released = BlockedIp::where('device_id', $blockedDevice->device_id)->where('source', '!=', BlockedIp::MANUAL)->get();
        $released->each->delete();
        $blockedDevice->delete();

        return back()->with('success', 'Device ' . $blockedDevice->label() . ' is unblocked'
            . ($released->isNotEmpty() ? ', with ' . $released->count() . ' IP ' . str('address')->plural($released->count()) . ' it was caught on' : '') . '.');
    }

    private function blockDeviceId(string $deviceId, ?string $reason, Request $request): void
    {
        $seen = PageVisit::where('device_id', $deviceId)->latest('id')->first(['ip', 'user_agent']);

        BlockedDevice::updateOrCreate(['device_id' => $deviceId], [
            'reason' => $reason,
            'source' => BlockedIp::MANUAL,
            'blocked_by' => $request->user()->id,
            'last_ip' => $seen?->ip,
            'user_agent' => $seen?->user_agent,
        ]);
    }

    /** An IP address, or an IPv4 range /16–/32 or IPv6 range /32–/128. */
    public static function validTarget(string $value): bool
    {
        if (! str_contains($value, '/')) {
            return filter_var($value, FILTER_VALIDATE_IP) !== false;
        }

        [$address, $bits] = explode('/', $value, 2);
        if (! ctype_digit($bits)) {
            return false;
        }
        $bits = (int) $bits;

        return match (true) {
            filter_var($address, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4) !== false => $bits >= 16 && $bits <= 32,
            filter_var($address, FILTER_VALIDATE_IP, FILTER_FLAG_IPV6) !== false => $bits >= 32 && $bits <= 128,
            default => false,
        };
    }

    /** @return callable(?string $ip, ?string $device): array{ip: bool, device: bool} */
    private function blockedTest($ips, $devices): callable
    {
        $exact = $ips->reject->isRange()->pluck('ip')->all();
        $ranges = $ips->filter->isRange()->pluck('ip')->all();
        $blockedDevices = $devices->pluck('device_id')->all();

        return fn (?string $ip, ?string $device) => [
            'ip' => $ip !== null && (in_array($ip, $exact, true) || ($ranges && IpUtils::checkIp($ip, $ranges))),
            'device' => $device !== null && in_array($device, $blockedDevices, true),
        ];
    }

    private function blockedRows($ips, $devices, callable $manila): array
    {
        $rows = $ips->map(fn (BlockedIp $b) => [
            'key' => "ip-{$b->id}",
            'id' => $b->id,
            'type' => $b->isRange() ? 'range' : 'ip',
            'value' => $b->ip,
            'detail' => $b->device_id ? 'Device ' . DeviceId::label($b->device_id) : null,
            'reason' => $b->reason,
            'source' => $b->source,
            'source_label' => self::SOURCES[$b->source] ?? 'Manual',
            'blocked_by' => $b->blockedBy?->name ?? ($b->source === BlockedIp::MANUAL ? '—' : 'System'),
            'blocked_at' => $manila($b->created_at),
            'sort' => $b->created_at?->getTimestamp() ?? 0,
            'unblock_url' => "/admin/settings/security/blocked-ips/{$b->id}",
        ])->concat($devices->map(fn (BlockedDevice $d) => [
            'key' => "device-{$d->id}",
            'id' => $d->id,
            'type' => 'device',
            'value' => $d->label(),
            'detail' => trim(ClientIp::device($d->user_agent) . ($d->last_ip ? " · last seen on {$d->last_ip}" : '')),
            'reason' => $d->reason,
            'source' => $d->source,
            'source_label' => self::SOURCES[$d->source] ?? 'Manual',
            'blocked_by' => $d->blockedBy?->name ?? ($d->source === BlockedIp::MANUAL ? '—' : 'System'),
            'blocked_at' => $manila($d->created_at),
            'sort' => $d->created_at?->getTimestamp() ?? 0,
            'unblock_url' => "/admin/settings/security/blocked-devices/{$d->id}",
        ]));

        return $rows->sortByDesc('sort')->values()->all();
    }

    /** Sessions active in the last few minutes (signed in and visitors). */
    private function online()
    {
        return DB::table('sessions')->where('last_activity', '>=', now()->subMinutes(self::ONLINE_MINUTES)->getTimestamp());
    }

    private function onlineRows(callable $isBlocked, callable $manila): array
    {
        $sessions = $this->online()->orderByDesc('last_activity')->limit(200)->get(['id', 'user_id', 'ip_address', 'user_agent', 'last_activity']);
        $users = User::whereIn('id', $sessions->pluck('user_id')->filter())->get(['id', 'name', 'email', 'role'])->keyBy('id');
        // A visitor's last page and device come from the visit log (signed-in users are not logged there).
        $lastVisits = PageVisit::whereIn('session_id', $sessions->whereNull('user_id')->pluck('id'))
            ->orderByDesc('id')->get(['session_id', 'path', 'device_id'])->unique('session_id')->keyBy('session_id');

        return $sessions->map(function ($s) use ($users, $lastVisits, $isBlocked, $manila) {
            $user = $s->user_id ? $users->get($s->user_id) : null;
            $visit = $lastVisits->get($s->id);
            $blocked = $isBlocked($s->ip_address, $visit?->device_id);

            return [
                'id' => substr(sha1($s->id), 0, 12),
                'who' => $user ? $user->name : 'Visitor (not signed in)',
                'email' => $user?->email,
                'role' => $user?->role,
                'signed_in' => (bool) $user,
                'ip' => $s->ip_address,
                'device' => ClientIp::device($s->user_agent),
                'device_id' => $visit?->device_id,
                'device_label' => DeviceId::label($visit?->device_id),
                'is_bot' => ClientIp::isBot($s->user_agent),
                'last_active' => $manila(CarbonImmutable::createFromTimestamp($s->last_activity)),
                'seconds_ago' => max(0, now()->getTimestamp() - (int) $s->last_activity),
                'page' => $visit?->path,
                'blocked' => $blocked['ip'],
                'device_blocked' => $blocked['device'],
            ];
        })->values()->all();
    }

    private function visits(Request $request, callable $isBlocked, callable $manila)
    {
        $ip = trim((string) $request->query('ip', ''));
        $device = trim((string) $request->query('device', ''));

        return PageVisit::query()
            ->when(! $request->boolean('bots'), fn ($q) => $q->where('is_bot', false))
            ->when($ip !== '', fn ($q) => $q->where('ip', 'like', "%{$ip}%"))
            ->when(DeviceId::valid($device), fn ($q) => $q->where('device_id', $device))
            ->orderByDesc('id')
            ->paginate(50)
            ->withQueryString()
            ->through(function (PageVisit $v) use ($isBlocked, $manila) {
                $blocked = $isBlocked($v->ip, $v->device_id);

                return [
                    'id' => $v->id,
                    'at' => $manila($v->created_at),
                    'ip' => $v->ip,
                    'path' => $v->path,
                    'status' => $v->status,
                    'device' => ClientIp::device($v->user_agent),
                    'device_id' => $v->device_id,
                    'device_label' => DeviceId::label($v->device_id),
                    'is_bot' => $v->is_bot,
                    'referer' => $v->referer,
                    'refused_reason' => $v->refused_reason,
                    'blocked' => $blocked['ip'],
                    'device_blocked' => $blocked['device'],
                ];
            });
    }
}
