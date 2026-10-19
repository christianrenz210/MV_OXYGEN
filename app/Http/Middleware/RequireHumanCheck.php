<?php

namespace App\Http\Middleware;

use App\Services\IpReputation;
use App\Support\ClientIp;
use App\Support\HumanCheck;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Vite;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

/**
 * "Verifying you are human" (Cloudflare Turnstile) before the site opens.
 *
 * A visitor without the signed cookie from App\Support\HumanCheck gets the
 * check page instead of the site; passing it sets the cookie for a day and
 * goes on to the page they asked for. On the Cloudflare addresses the Worker
 * shows the same page before a request ever reaches Vercel; this covers the
 * Vercel address and anything the Worker lets through.
 *
 * Payment webhooks, files, the health check and genuine Google/Bing crawlers
 * (checked by reverse DNS) are never asked.
 */
class RequireHumanCheck
{
    public const PATH = '__human-check';

    private const ALWAYS_THROUGH = ['webhooks/*', 'up', 'build/*', 'storage/*', 'favicon.ico', 'robots.txt', 'images/mv-oxygen-logo.png', 'paused.html', 'paused.txt', 'sw.js', 'manifest.webmanifest', 'offline.html', 'icons/*'];

    public function __construct(private IpReputation $reputation)
    {
    }

    public function handle(Request $request, Closure $next): Response
    {
        if (! HumanCheck::enabled() || $request->is(...self::ALWAYS_THROUGH)) {
            return $next($request);
        }

        if ($request->is(self::PATH)) {
            return $request->isMethod('POST') ? $this->verify($request) : redirect('/');
        }

        if (HumanCheck::passed($request)) {
            $response = $next($request);
            if ($request->isMethod('GET')) {
                $response->headers->setCookie(HumanCheck::cookie($request));
            }

            return $response;
        }

        if ($this->reputation->isSearchBot(ClientIp::of($request), $request->userAgent())) {
            return $next($request);
        }

        // Inertia navigation: have the browser load the page in full, which shows the check.
        if ($request->header('X-Inertia')) {
            return response('', 409)->header('X-Inertia-Location', $request->fullUrl());
        }

        if ($request->isMethod('GET') || $request->isMethod('HEAD')) {
            return $this->page($request->getRequestUri());
        }

        return $request->expectsJson()
            ? response()->json(['message' => 'Please reload the page and verify you are human.'], 403)
            : $this->page('/');
    }

    private function verify(Request $request): Response
    {
        $return = self::safeReturn((string) $request->input('return', '/'));

        try {
            $answer = Http::asForm()->timeout(5)->post('https://challenges.cloudflare.com/turnstile/v0/siteverify', [
                'secret' => config('services.turnstile.secret_key'),
                'response' => (string) $request->input('cf-turnstile-response'),
                'remoteip' => ClientIp::of($request),
            ])->json();
        } catch (Throwable $e) {
            Log::warning('Turnstile verification failed: ' . $e->getMessage());
            $answer = null;
        }

        if (! ($answer['success'] ?? false)) {
            return $this->page($return, 'The check did not go through. Please try again.');
        }

        return redirect($return, 303)->withCookie(HumanCheck::cookie($request));
    }

    private function page(string $return, ?string $error = null): Response
    {
        $html = strtr((string) file_get_contents(resource_path('human-check.html')), [
            '{{SITE_KEY}}' => e((string) config('services.turnstile.site_key')),
            '{{RETURN}}' => e(self::safeReturn($return)),
            '{{NONCE}}' => e((string) Vite::cspNonce()),
            '{{ERROR}}' => $error ? '<p class="error">' . e($error) . '</p>' : '',
        ]);

        return response($html, 403, [
            'Content-Type' => 'text/html; charset=utf-8',
            'Cache-Control' => 'no-store',
        ]);
    }

    /** Only a path on this site, so the check cannot send anyone elsewhere. */
    private static function safeReturn(string $path): string
    {
        return str_starts_with($path, '/') && ! str_starts_with($path, '//') && ! str_contains($path, '\\')
            && ! str_starts_with($path, '/' . self::PATH)
            ? $path
            : '/';
    }
}
