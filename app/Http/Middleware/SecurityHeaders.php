<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * The browser security headers a scanner such as OWASP ZAP checks for first.
 *
 * The Content Security Policy is sent in report-only mode: the browser
 * reports what it would have blocked without blocking it, so reCAPTCHA,
 * Google sign-in, the map tiles and the GCash QR keep working while the
 * policy is confirmed. Switch the header name to Content-Security-Policy
 * once the console shows no reports.
 */
class SecurityHeaders
{
    private const CSP = [
        "default-src 'self'",
        "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://www.google.com https://www.gstatic.com",
        "style-src 'self' 'unsafe-inline' https://fonts.bunny.net",
        "font-src 'self' data: https://fonts.bunny.net",
        "img-src 'self' data: blob: https:",
        "connect-src 'self' https://www.google.com",
        "frame-src 'self' https://www.google.com https://recaptcha.google.com",
        "worker-src 'self' blob:",
        "form-action 'self' https://accounts.google.com",
        "frame-ancestors 'self'",
        "base-uri 'self'",
        "object-src 'none'",
    ];

    public function handle(Request $request, Closure $next): Response
    {
        $response = $next($request);
        $headers = $response->headers;

        $headers->set('X-Content-Type-Options', 'nosniff');
        $headers->set('X-Frame-Options', 'SAMEORIGIN');
        $headers->set('Referrer-Policy', 'strict-origin-when-cross-origin');
        // Location for the rider's map, camera for proof-of-delivery photos; nothing else.
        $headers->set('Permissions-Policy', 'geolocation=(self), camera=(self), microphone=(), payment=(), usb=()');
        $headers->set('Content-Security-Policy-Report-Only', implode('; ', self::CSP));

        if ($request->isSecure() || app()->environment('production')) {
            $headers->set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
        }

        $headers->remove('X-Powered-By');
        header_remove('X-Powered-By');

        return $response;
    }
}
