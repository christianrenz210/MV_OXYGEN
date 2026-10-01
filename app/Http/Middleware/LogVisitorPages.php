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
    /** Background calls and files, not pages. */
    private const SKIP = ['up', 'storage/*', 'build/*', 'favicon.ico', 'robots.txt', 'session/*', 'payments/*', 'webhooks/*'];

    public function handle(Request $request, Closure $next): Response
    {
        return $next($request);
    }

    /** Runs after the response is sent, so the visitor never waits for it. */
    public function terminate(Request $request, Response $response): void
    {
        try {
            if ($request->user() || ! $request->isMethod('GET') || $request->expectsJson()
                || $request->header('Purpose') === 'prefetch' || $request->is(...self::SKIP)) {
                return;
            }

            PageVisit::create([
                'ip' => ClientIp::of($request),
                'session_id' => $request->hasSession() ? $request->session()->getId() : null,
                'method' => 'GET',
                'path' => Str::limit('/' . ltrim($request->getRequestUri(), '/'), 490, ''),
                'status' => $response->getStatusCode(),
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
