<?php

namespace App\Http\Middleware;

use App\Models\PageVisit;
use App\Support\ClientIp;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

/**
 * Admin → Security → Visitor Log: every page a visitor who is NOT signed in
 * opens — real IP, page, result and device. Signed-in users are not logged
 * here. Kept for 30 days (stated in the Privacy Notice).
 */
class LogVisitorPages
{
    /** Background calls and files, not pages (also not counted as flooding). */
    public const NOT_PAGES = ['up', 'storage/*', 'build/*', 'favicon.ico', 'robots.txt', 'session/*', 'payments/*', 'webhooks/*'];

    public function handle(Request $request, Closure $next): Response
    {
        return $next($request);
    }

    /** Runs after the response is sent, so the visitor never waits for it. */
    public function terminate(Request $request, Response $response): void
    {
        try {
            // Refused requests (attack scan, outside PH, VPN) are always logged,
            // form posts included, so the admin sees what a scanner tried. A
            // flood's fake "paused" answers (one device or a whole network)
            // only for pages, like any visit.
            $refused = \App\Services\VisitorGuard::refusedReason($request);
            $alwaysLogged = $refused !== null
                && ! in_array($refused, [\App\Services\VisitorGuard::DECOY, \App\Services\VisitorGuard::NETWORK], true);
            if (! $alwaysLogged && ($request->user() || ! $request->isMethod('GET') || $request->expectsJson()
                || $request->header('Purpose') === 'prefetch' || $request->is(...self::NOT_PAGES))) {
                return;
            }

            PageVisit::create([
                'ip' => ClientIp::of($request),
                'session_id' => $request->hasSession() ? $request->session()->getId() : null,
                'device_id' => \App\Support\DeviceId::of($request),
                'method' => substr($request->method(), 0, 10),
                'path' => Str::limit('/' . ltrim($request->getRequestUri(), '/'), 490, ''),
                'status' => $response->getStatusCode(),
                'refused_reason' => $refused,
                'user_agent' => Str::limit((string) $request->userAgent(), 1000, ''),
                'referer' => Str::limit((string) $request->headers->get('referer'), 490, '') ?: null,
                'is_bot' => \App\Support\ClientIp::isBot($request->userAgent()),
            ]);

            // No scheduler on Vercel: every so often a visit clears out the old ones.
            if (random_int(1, 100) === 1) {
                PageVisit::prune();
            }
        } catch (Throwable) {
            // Logging must never break a page.
        }
    }
}
