<?php

use Illuminate\Support\Facades\Route;

/**
 * The Content Security Policy is enforced: only the site's own scripts, the
 * services the pages use, and inline scripts carrying the page's one-time
 * nonce can run.
 */

function cspOf($response): string
{
    return (string) $response->headers->get('Content-Security-Policy');
}

function nonceOf(string $csp): string
{
    preg_match("/'nonce-([^']+)'/", $csp, $m);

    return $m[1] ?? '';
}

it('enforces the policy, with a fresh nonce on every page', function () {
    $first = $this->get('/faq')->assertOk();
    $second = $this->get('/faq')->assertOk();

    $csp = cspOf($first);
    expect($csp)->not->toBe('')
        ->and($first->headers->has('Content-Security-Policy-Report-Only'))->toBeFalse()
        ->and(nonceOf($csp))->toMatch('/^[A-Za-z0-9]{20,}$/')
        ->and(nonceOf(cspOf($second)))->not->toBe(nonceOf($csp));
});

it('lets only nonce-carrying inline scripts run: no unsafe-inline or eval for scripts', function () {
    $csp = cspOf($this->get('/faq'));
    preg_match('/script-src ([^;]+)/', $csp, $script);

    expect($script[1])
        ->not->toContain("'unsafe-inline'")
        ->not->toContain("'unsafe-eval'")
        ->toContain("'wasm-unsafe-eval'") // WebAssembly for the GCash receipt reader only
        ->toContain('https://www.google.com')
        ->toContain('https://cdn.jsdelivr.net');
    expect($csp)
        ->toContain("object-src 'none'")
        ->toContain("base-uri 'self'")
        ->toContain("frame-ancestors 'self'")
        ->toContain('https://formspree.io')
        ->toContain("worker-src 'self' blob:");
});

it('puts the nonce on every script the page itself writes', function () {
    $response = $this->get('/login')->assertOk();
    $nonce = nonceOf(cspOf($response));
    $html = $response->getContent();

    preg_match_all('/<script\b[^>]*>/i', $html, $tags);
    expect($tags[0])->not->toBeEmpty();
    foreach ($tags[0] as $tag) {
        if (str_contains($tag, 'type="application/json"')) {
            continue;
        }
        expect($tag)->toContain("nonce=\"{$nonce}\"");
    }
    // No inline event handlers anywhere in the page shell.
    expect($html)->not->toMatch('/\son(click|load|error|submit)=/i');
});

it('gives the error pages\' small scripts the nonce too', function () {
    Route::get('/_test/csp-bug', fn () => throw new RuntimeException('bug'))->middleware('web');

    $response = $this->get('/_test/csp-bug')->assertStatus(500);
    $nonce = nonceOf(cspOf($response));

    expect($response->getContent())
        ->toContain("<script nonce=\"{$nonce}\">")
        ->not->toContain('onclick=');
});

it('falls back to report-only with CSP_ENFORCE=false', function () {
    config(['security.csp_enforce' => false]);

    $response = $this->get('/faq');
    expect($response->headers->has('Content-Security-Policy'))->toBeFalse()
        ->and($response->headers->get('Content-Security-Policy-Report-Only'))->toContain("'nonce-");
});

it('allows the Vite development server only while it is running', function () {
    $csp = cspOf($this->get('/faq'));
    $hot = public_path('hot');

    if (is_file($hot)) {
        $dev = rtrim(trim(file_get_contents($hot)), '/');
        expect($csp)->toContain($dev)->toContain(preg_replace('#^http#', 'ws', $dev));
    } else {
        expect($csp)->not->toContain(':5173');
    }
});
