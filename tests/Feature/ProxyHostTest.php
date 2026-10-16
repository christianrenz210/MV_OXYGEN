<?php

use App\Http\Middleware\UseProxyHost;

/**
 * Through Cloudflare, links are built for the Cloudflare address the visitor
 * is on, so Google's callback matches on the way out and on the way back.
 */

beforeEach(function () {
    config(['services.google.client_id' => 'test-client', 'services.google.client_secret' => 'test-secret']);
});

function googleRedirectUri($response): string
{
    parse_str((string) parse_url($response->headers->get('Location'), PHP_URL_QUERY), $query);

    return $query['redirect_uri'] ?? '';
}

it('sends Google the callback on the Cloudflare address in use', function (string $host) {
    $response = $this->withHeader(UseProxyHost::HEADER, $host)->get('/auth/google/redirect');

    expect(googleRedirectUri($response))->toBe("https://{$host}/auth/google/callback");
})->with(['mv-oxygen-trading.pages.dev', 'mv-oxygen-trading.mv-oxygen.workers.dev']);

it('builds redirects for the Cloudflare address in use', function () {
    $this->withHeader(UseProxyHost::HEADER, 'mv-oxygen-trading.pages.dev')
        ->get('/dashboard')
        ->assertRedirect('https://mv-oxygen-trading.pages.dev/login');
});

it('ignores any other host in the header', function () {
    $response = $this->withHeader(UseProxyHost::HEADER, 'evil.example.com')->get('/auth/google/redirect');

    expect(googleRedirectUri($response))->toBe(url('/auth/google/callback'))
        ->not->toContain('evil.example.com');
});

it('keeps the normal address without the header', function () {
    $response = $this->get('/auth/google/redirect');

    expect(googleRedirectUri($response))->toBe(url('/auth/google/callback'));
});
