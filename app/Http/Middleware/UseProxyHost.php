<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\URL;
use Symfony\Component\HttpFoundation\Response;

/**
 * Build links for the Cloudflare address the visitor is on.
 *
 * Through Cloudflare the request reaches Laravel with Vercel's hostname, so
 * every URL the app made pointed at Vercel. The Cloudflare proxy rewrote those
 * in pages and redirects, but not what the server sends elsewhere: Google's
 * code exchange carried the Vercel callback while the browser had been sent
 * with the Cloudflare one, Google refused the mismatch, and Continue with
 * Google ended in "did not complete". The proxy now names its own hostname in
 * X-MV-Proxy-Host; one of config('security.proxy_hosts') becomes the root URL.
 */
class UseProxyHost
{
    public const HEADER = 'X-MV-Proxy-Host';

    public function handle(Request $request, Closure $next): Response
    {
        $host = strtolower(trim((string) $request->header(self::HEADER)));

        if ($host !== '' && in_array($host, config('security.proxy_hosts', []), true)) {
            // Cloudflare only serves these over HTTPS.
            URL::forceRootUrl('https://' . $host);
            URL::forceScheme('https');
        }

        return $next($request);
    }
}
