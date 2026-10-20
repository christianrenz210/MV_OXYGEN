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
        $proxied = $host !== '' && in_array($host, config('security.proxy_hosts', []), true);

        if ($proxied) {
            // Cloudflare only serves these over HTTPS.
            URL::forceRootUrl('https://' . $host);
        }

        // Vercel and the Cloudflare addresses are HTTPS-only, but the request
        // reaches PHP as plain HTTP with no X-Forwarded-Proto, so Laravel built
        // every URL it took from the request as http:// — Inertia's
        // X-Inertia-Location, back() and the session's previous URL. A redirect
        // from an https page to http:// is mixed content: the browser blocks
        // or rewrites it, and Inertia ended up showing raw responses in its
        // error box. Mark the request as what the visitor actually used.
        if ($proxied || getenv('VERCEL')) {
            URL::forceScheme('https');
            $request->server->set('HTTPS', 'on');
            $request->server->set('SERVER_PORT', 443);
            $request->headers->set('X-Forwarded-Proto', 'https');
            $request->headers->set('X-Forwarded-Port', '443');
        }

        return $next($request);
    }
}
