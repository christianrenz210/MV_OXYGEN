<?php

namespace App\Http\Controllers;

use App\Models\BlockedIp;
use App\Models\PageVisit;
use App\Models\User;
use App\Support\ClientIp;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Admin → Security: who is on the site now (signed in or not), every page
 * opened by visitors who are not signed in, with their real IP, and IP blocking.
 */
class AdminSecurityController extends Controller
{
    /** "On the site now" = active in the last few minutes. */
    private const ONLINE_MINUTES = 5;

    public function index(Request $request): Response
    {
        PageVisit::prune();

        $tab = in_array($request->query('tab'), ['online', 'visits', 'blocked'], true) ? $request->query('tab') : 'online';
        $manila = fn ($t) => $t ? CarbonImmutable::parse($t)->setTimezone('Asia/Manila')->format('M j, Y g:i:s A') : null;
        $todayStart = CarbonImmutable::now('Asia/Manila')->startOfDay()->utc();
        $blocked = BlockedIp::with('blockedBy:id,name')->latest()->get();
        $blockedIps = $blocked->pluck('ip')->all();

        return Inertia::render('admin/security', [
            'tab' => $tab,
            'myIp' => ClientIp::of($request),
            'onlineMinutes' => self::ONLINE_MINUTES,
            'keepDays' => PageVisit::KEEP_DAYS,
            'kpis' => [
                'online_users' => $this->online()->whereNotNull('user_id')->count(),
                'online_visitors' => $this->online()->whereNull('user_id')->count(),
                'visits_today' => PageVisit::where('created_at', '>=', $todayStart)->where('is_bot', false)->count(),
                'visitor_ips_today' => PageVisit::where('created_at', '>=', $todayStart)->where('is_bot', false)->distinct()->count('ip'),
                'blocked' => $blocked->count(),
            ],
            'online' => $this->onlineRows($blockedIps, $manila),
            'visits' => $this->visits($request, $blockedIps, $manila),
            'filters' => [
                'ip' => (string) $request->query('ip', ''),
                'bots' => $request->boolean('bots'),
            ],
            'blocked' => $blocked->map(fn (BlockedIp $b) => [
                'id' => $b->id,
                'ip' => $b->ip,
                'reason' => $b->reason,
                'blocked_by' => $b->blockedBy?->name ?? '—',
                'blocked_at' => $manila($b->created_at),
            ]),
        ]);
    }

    public function block(Request $request)
    {
        $data = $request->validate([
            'ip' => 'required|ip',
            'reason' => 'nullable|string|max:255',
        ]);

        // Never let the admin lock themself out from where they are now.
        if ($data['ip'] === ClientIp::of($request)) {
            return back()->with('error', 'That is your own current IP address — blocking it would lock you out.');
        }

        BlockedIp::updateOrCreate(['ip' => $data['ip']], ['reason' => $data['reason'] ?? null, 'blocked_by' => $request->user()->id]);

        return back()->with('success', "{$data['ip']} is blocked. Every page now shows \"Access blocked\" to that address.");
    }

    public function unblock(BlockedIp $blockedIp)
    {
        $blockedIp->delete();

        return back()->with('success', "{$blockedIp->ip} is unblocked.");
    }

    /** Sessions active in the last few minutes (signed in and visitors). */
    private function online()
    {
        return DB::table('sessions')->where('last_activity', '>=', now()->subMinutes(self::ONLINE_MINUTES)->getTimestamp());
    }

    private function onlineRows(array $blockedIps, callable $manila): array
    {
        $sessions = $this->online()->orderByDesc('last_activity')->limit(200)->get(['id', 'user_id', 'ip_address', 'user_agent', 'last_activity']);
        $users = User::whereIn('id', $sessions->pluck('user_id')->filter())->get(['id', 'name', 'email', 'role'])->keyBy('id');
        // A visitor's last page comes from the visit log (signed-in users are not logged there).
        $lastPages = PageVisit::whereIn('session_id', $sessions->whereNull('user_id')->pluck('id'))
            ->orderByDesc('id')->get(['session_id', 'path'])->unique('session_id')->pluck('path', 'session_id');

        return $sessions->map(function ($s) use ($users, $lastPages, $blockedIps, $manila) {
            $user = $s->user_id ? $users->get($s->user_id) : null;

            return [
                'id' => substr(sha1($s->id), 0, 12),
                'who' => $user ? $user->name : 'Visitor (not signed in)',
                'email' => $user?->email,
                'role' => $user?->role,
                'signed_in' => (bool) $user,
                'ip' => $s->ip_address,
                'device' => ClientIp::device($s->user_agent),
                'is_bot' => ClientIp::isBot($s->user_agent),
                'last_active' => $manila(CarbonImmutable::createFromTimestamp($s->last_activity)),
                'seconds_ago' => max(0, now()->getTimestamp() - (int) $s->last_activity),
                'page' => $lastPages->get($s->id),
                'blocked' => in_array($s->ip_address, $blockedIps, true),
            ];
        })->values()->all();
    }

    private function visits(Request $request, array $blockedIps, callable $manila)
    {
        $ip = trim((string) $request->query('ip', ''));

        return PageVisit::query()
            ->when(! $request->boolean('bots'), fn ($q) => $q->where('is_bot', false))
            ->when($ip !== '', fn ($q) => $q->where('ip', 'like', "%{$ip}%"))
            ->orderByDesc('id')
            ->paginate(50)
            ->withQueryString()
            ->through(fn (PageVisit $v) => [
                'id' => $v->id,
                'at' => $manila($v->created_at),
                'ip' => $v->ip,
                'path' => $v->path,
                'status' => $v->status,
                'device' => ClientIp::device($v->user_agent),
                'is_bot' => $v->is_bot,
                'referer' => $v->referer,
                'blocked' => in_array($v->ip, $blockedIps, true),
            ]);
    }
}
