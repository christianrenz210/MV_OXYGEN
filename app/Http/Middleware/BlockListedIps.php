<?php

namespace App\Http\Middleware;

use App\Services\VisitorGuard;
use App\Support\DeviceId;
use App\Support\PausedDecoy;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

/**
 * Admin → Security: blocked devices, IPs and IP ranges get an "Access
 * blocked" page, and flooding is blocked automatically; with the switches
 * on, visitors from outside the Philippines or on a VPN get a page saying so
 * (App\Services\VisitorGuard). Attackers get a fake "deployment paused".
 * Every browser is given its device id here.
 */
class BlockListedIps
{
    public function __construct(private VisitorGuard $guard)
    {
    }

    public function handle(Request $request, Closure $next): Response
    {
        try {
            $verdict = $this->guard->verdict($request);
        } catch (Throwable) {
            // The lists must never be the thing that takes the site down.
            $verdict = null;
        }

        $response = match ($verdict) {
            null => $next($request),
            VisitorGuard::BLOCKED => response()->view('errors.blocked', [], 403),
            // A flood or a scanner: the cheapest possible answer, no page, no
            // session, and it looks like the site is down.
            VisitorGuard::ATTACK, VisitorGuard::DECOY, VisitorGuard::NETWORK => PausedDecoy::response($request),
            // "Philippines only" / "Block VPN": say why, so a real customer knows what to do.
            default => response()->view('errors.region', ['reason' => $verdict], 403),
        };

        // Hunting for hidden pages shows up as a run of "page not found".
        if ($verdict === null) {
            try {
                $this->guard->noteResponse($request, $response);
            } catch (Throwable) {
                // Counting must never break a page.
            }
        }

        // Keep the device id even on the blocked page, so it stays blocked.
        // Not on the decoy: a new cookie would show the site is alive.
        if (PausedDecoy::is($request)) {
            return $response;
        }
        try {
            DeviceId::attach($request, $response);
        } catch (Throwable) {
            // Never break a page over the cookie.
        }

        return $response;
    }
}
