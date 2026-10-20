<?php

/**
 * URLs the app sends back to the browser must be ones the browser can follow
 * from the page it is on: https on the live hosts, and never a JSON endpoint
 * that a background poll happened to call last.
 */

afterEach(function () {
    putenv('VERCEL');
});

/** An Inertia visit from an old build: Inertia answers 409 with where to reload. */
function staleInertiaVisit(array $headers = [])
{
    return test()->get('/faq', $headers + [
        'X-Inertia' => 'true',
        'X-Inertia-Version' => 'an-old-build',
        'X-Requested-With' => 'XMLHttpRequest',
    ]);
}

it('sends https reload addresses through the Cloudflare proxy', function () {
    // The scheme is ours to get right; the proxy itself swaps Vercel's host
    // for its own in this header, so the host here is just the test's.
    $location = staleInertiaVisit(['X-MV-Proxy-Host' => 'mv-oxygen-trading.pages.dev'])
        ->assertStatus(409)
        ->headers->get('X-Inertia-Location');

    expect($location)->toStartWith('https://')->toEndWith('/faq');
});

it('sends https reload addresses on Vercel, where PHP sees plain http', function () {
    putenv('VERCEL=1');

    $location = staleInertiaVisit()->assertStatus(409)->headers->get('X-Inertia-Location');

    expect($location)->toStartWith('https://');
});

it('keeps plain http locally, where there is no TLS', function () {
    $location = staleInertiaVisit()->assertStatus(409)->headers->get('X-Inertia-Location');

    expect($location)->toStartWith('http://');
});

it('never lets a polled JSON call become the page back() returns to', function () {
    $this->get('/register')->assertOk();
    $page = session('_previous.url');
    expect($page)->toEndWith('/register');

    // The sign-up bounce check polls like this, with fetch(): no X-Requested-With.
    $this->get('/register/email-status?user_id=1', ['Accept' => 'application/json'])->assertOk();

    expect(session('_previous.url'))->toBe($page);
});

it('still remembers a real page visit', function () {
    $this->get('/faq')->assertOk();

    expect(session('_previous.url'))->toEndWith('/faq');
});
