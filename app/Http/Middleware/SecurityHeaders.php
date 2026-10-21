<?php

namespace App\Http\Middleware;

use Closure;
use App\Support\PausedDecoy;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Vite;
use Symfony\Component\HttpFoundation\Response;

/**
 * Browser security headers, on every answer (blocked pages included).
 *
 * The Content Security Policy is enforced: scripts run only from this site,
 * the few services the pages really use, or an inline <script> carrying this
 * request's one-time nonce (Vite's tags, the route list from @routes, and the
 * error pages' small scripts). An injected <script> or onclick= has no nonce,
 * so the browser refuses it. CSP_ENFORCE=false sends the same policy as
 * report-only instead.
 */
class SecurityHeaders
{
    /** What the pages load from elsewhere, and why. */
    private const SOURCES = [
        // reCAPTCHA (login, register): its script, frames and calls.
        'google' => ['https://www.google.com', 'https://www.gstatic.com'],
        // The GCash receipt reader (tesseract.js) fetches its OCR engine and
        // English data from these CDNs and compiles them as WebAssembly.
        'ocr' => ['https://cdn.jsdelivr.net', 'https://tessdata.projectnaptha.com'],
        // The Contact page sends its form to Formspree.
        'contact' => ['https://formspree.io'],
        'fonts' => ['https://fonts.bunny.net'],
        // Cloudflare Turnstile on the "Verifying you are human" page: its script and frame.
        'turnstile' => ['https://challenges.cloudflare.com'],
        // The rider's direction line: road routes from OpenStreetMap's OSRM.
        'routing' => ['https://router.project-osrm.org'],
    ];

    public function handle(Request $request, Closure $next): Response
    {
        // Before the page is built, so Vite's tags and the views can use it.
        $nonce = Vite::useCspNonce();

        $response = $next($request);
        // The fake "deployment paused" must look exactly like Vercel's own.
        if (PausedDecoy::is($request)) {
            header_remove('X-Powered-By');

            return $response;
        }
        $headers = $response->headers;

        $headers->set('X-Content-Type-Options', 'nosniff');
        $headers->set('X-Frame-Options', 'SAMEORIGIN');
        $headers->set('Referrer-Policy', 'strict-origin-when-cross-origin');
        // Location for the rider's map, camera for proof-of-delivery photos; nothing else.
        $headers->set('Permissions-Policy', 'geolocation=(self), camera=(self), microphone=(), payment=(), usb=()');

        $headers->remove('Content-Security-Policy');
        $headers->remove('Content-Security-Policy-Report-Only');
        $headers->set(
            config('security.csp_enforce', true) ? 'Content-Security-Policy' : 'Content-Security-Policy-Report-Only',
            $this->policy($nonce),
        );

        if ($request->isSecure() || app()->environment('production')) {
            $headers->set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
        }

        $headers->remove('X-Powered-By');
        header_remove('X-Powered-By');

        return $response;
    }

    public function policy(string $nonce): string
    {
        $assets = $this->assetOrigins();
        $google = implode(' ', self::SOURCES['google']);
        $ocr = implode(' ', self::SOURCES['ocr']);
        $fonts = implode(' ', self::SOURCES['fonts']);
        $turnstile = implode(' ', self::SOURCES['turnstile']);

        return implode('; ', [
            "default-src 'self'",
            // 'wasm-unsafe-eval' allows WebAssembly (the OCR engine) only, not eval().
            "script-src 'self' 'nonce-{$nonce}' 'wasm-unsafe-eval' {$google} {$ocr} {$turnstile}{$assets['script']}",
            // React sets inline style attributes; styles cannot run code.
            "style-src 'self' 'unsafe-inline' {$fonts}{$assets['script']}",
            "font-src 'self' data: {$fonts}",
            // Map tiles, QR codes, uploaded receipts and profile pictures.
            "img-src 'self' data: blob: https:",
            "connect-src 'self' {$google} {$ocr} " . implode(' ', self::SOURCES['contact']) . ' ' . implode(' ', self::SOURCES['routing']) . $assets['connect'],
            "frame-src 'self' https://www.google.com https://recaptcha.google.com {$turnstile}",
            "worker-src 'self' blob:",
            "form-action 'self' https://accounts.google.com",
            "frame-ancestors 'self'",
            "base-uri 'self'",
            "object-src 'none'",
        ]);
    }

    /**
     * Where the built files come from when not this site (ASSET_URL), and the
     * Vite development server while `npm run dev` is running (with its
     * live-reload socket).
     *
     * @return array{script: string, connect: string}
     */
    private function assetOrigins(): array
    {
        $script = [];
        $connect = [];

        if ($origin = $this->origin((string) config('app.asset_url'))) {
            $script[] = $origin;
        }

        $hot = public_path('hot');
        if (is_file($hot) && ($dev = $this->origin(trim((string) file_get_contents($hot))))) {
            $script[] = $dev;
            $connect[] = $dev;
            $connect[] = preg_replace('#^http#', 'ws', $dev);
        }

        return [
            'script' => $script ? ' ' . implode(' ', array_unique($script)) : '',
            'connect' => $connect ? ' ' . implode(' ', array_unique($connect)) : '',
        ];
    }

    private function origin(string $url): ?string
    {
        $parts = parse_url($url);
        if (empty($parts['scheme']) || empty($parts['host'])) {
            return null;
        }

        return $parts['scheme'] . '://' . $parts['host'] . (isset($parts['port']) ? ':' . $parts['port'] : '');
    }
}
