<?php

use App\Http\Middleware\RequireHumanCheck;
use App\Support\HumanCheck;
use Illuminate\Support\Facades\Http;

/**
 * "Verifying you are human" (Cloudflare Turnstile) before the site opens,
 * then a signed cookie lets the browser in for a day.
 */

const BROWSER = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36';

beforeEach(function () {
    config(['services.turnstile' => ['site_key' => 'site-key-1', 'secret_key' => 'secret-1', 'cookie_key' => 'cookie-key-1']]);
});

/** A cookie value made the way the Worker makes it. */
function humanCookie(string $agent = BROWSER, ?int $expires = null): string
{
    $expires = (string) ($expires ?? time() + 3600);
    $mac = hash_hmac('sha256', $expires . '|' . $agent, 'cookie-key-1', true);

    return $expires . '.' . rtrim(strtr(base64_encode($mac), '+/', '-_'), '=');
}

it('shows the check before the landing page', function () {
    $this->withHeader('User-Agent', BROWSER)->get('/')
        ->assertStatus(403)
        ->assertSee('Verifying you are human')
        ->assertSee('src="/images/mv-oxygen-logo.png"', false)
        ->assertSee('data-sitekey="site-key-1"', false)
        ->assertSee('name="return" value="/"', false);
});

it('remembers which page was asked for', function () {
    $this->withHeader('User-Agent', BROWSER)->get('/login?intent=x')
        ->assertSee('value="/login?intent=x"', false);
});

it('lets the Turnstile script and frame through the CSP', function () {
    $csp = $this->withHeader('User-Agent', BROWSER)->get('/')->headers->get('Content-Security-Policy');

    expect($csp)->toContain('script-src')->toContain('https://challenges.cloudflare.com');
});

it('opens the page once the check is passed, and renews the cookie', function () {
    $response = $this->withHeader('User-Agent', BROWSER)
        ->withUnencryptedCookie(HumanCheck::COOKIE, humanCookie())
        ->get('/');

    $response->assertOk()->assertDontSee('Verifying you are human');
    expect(collect($response->headers->getCookies())->map->getName())->toContain(HumanCheck::COOKIE);
});

it('refuses a cookie from another browser, an old one, or a forged one', function (string $cookie) {
    $this->withHeader('User-Agent', BROWSER)
        ->withUnencryptedCookie(HumanCheck::COOKIE, $cookie)
        ->get('/')
        ->assertStatus(403)
        ->assertSee('Verifying you are human');
})->with([
    'other browser' => fn () => humanCookie('Mozilla/5.0 (Linux; Android 10) Chrome/141.0'),
    'expired' => fn () => humanCookie(BROWSER, time() - 10),
    'forged' => fn () => (time() + 3600) . '.' . str_repeat('A', 43),
]);

it('sets the cookie and goes on to the page when Turnstile says yes', function () {
    Http::fake(['challenges.cloudflare.com/*' => Http::response(['success' => true])]);

    $response = $this->withHeader('User-Agent', BROWSER)
        ->post('/' . RequireHumanCheck::PATH, ['cf-turnstile-response' => 'tok', 'return' => '/login']);

    $response->assertRedirect('/login')->assertCookie(HumanCheck::COOKIE, null, false);
    Http::assertSent(fn ($request) => $request['secret'] === 'secret-1' && $request['response'] === 'tok');

    $cookie = collect($response->headers->getCookies())->first(fn ($c) => $c->getName() === HumanCheck::COOKIE);
    $this->withHeader('User-Agent', BROWSER)
        ->withUnencryptedCookie(HumanCheck::COOKIE, $cookie->getValue())
        ->get('/login')
        ->assertOk();
});

it('asks again when Turnstile says no', function () {
    Http::fake(['challenges.cloudflare.com/*' => Http::response(['success' => false, 'error-codes' => ['invalid-input-response']])]);

    $this->withHeader('User-Agent', BROWSER)
        ->post('/' . RequireHumanCheck::PATH, ['cf-turnstile-response' => 'bad', 'return' => '/login'])
        ->assertStatus(403)
        ->assertSee('The check did not go through')
        ->assertCookieMissing(HumanCheck::COOKIE);
});

it('never sends anyone to another site after the check', function (string $return) {
    Http::fake(['challenges.cloudflare.com/*' => Http::response(['success' => true])]);

    $this->withHeader('User-Agent', BROWSER)
        ->post('/' . RequireHumanCheck::PATH, ['cf-turnstile-response' => 'tok', 'return' => $return])
        ->assertRedirect('/');
})->with(['https://evil.example.com/', '//evil.example.com/', '/\\evil.example.com']);

it('reloads an Inertia visit in full so the check can show', function () {
    $this->withHeaders(['User-Agent' => BROWSER, 'X-Inertia' => 'true'])->get('/login')
        ->assertStatus(409)
        ->assertHeader('X-Inertia-Location');
});

it('never stops payment webhooks', function () {
    $this->withHeader('User-Agent', BROWSER)->postJson('/webhooks/airwallex', [])
        ->assertDontSee('Verifying you are human');
});

it('is off until Turnstile is set up', function () {
    config(['services.turnstile.secret_key' => null]);

    $this->withHeader('User-Agent', BROWSER)->get('/')->assertOk();
});
