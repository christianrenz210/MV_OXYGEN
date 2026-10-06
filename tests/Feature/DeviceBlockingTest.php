<?php

use App\Models\BlockedDevice;
use App\Models\BlockedIp;
use App\Models\PageVisit;
use App\Models\User;
use App\Support\DeviceId;
use Inertia\Testing\AssertableInertia;

/**
 * Admin → Security: a blocked phone stays blocked when its IP changes, IP
 * ranges, and automatic blocks for flooding.
 */

const PHONE = 'Ph0neAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const LAPTOP = 'LaptopBBBBBBBBBBBBBBBBBBBBBBBBBB';

beforeEach(function () {
    $this->admin = User::factory()->create(['role' => 'admin']);
    // Small, so the flooding tests stay quick; the real limit is 120.
    config(['security.flood_per_minute' => 10]);
});

/** A request from this device (cookie) and IP; null device = a browser with no cookie. */
function visitAs(?string $device, string $ip, string $url = '/faq')
{
    $test = test();
    $test->flushDeviceCookie();
    if ($device) {
        $test->withUnencryptedCookie(DeviceId::COOKIE, $device);
    }

    return $test->withServerVariables(['REMOTE_ADDR' => $ip])->get($url);
}

it('gives every browser a device id, keeps it, and logs visits with it', function () {
    $first = $this->withServerVariables(['REMOTE_ADDR' => '45.128.37.35'])->get('/faq')->assertOk();
    $id = $first->getCookie(DeviceId::COOKIE, false)?->getValue();
    expect(DeviceId::valid($id))->toBeTrue();
    expect(PageVisit::sole()->device_id)->toBe($id);

    // Sent back: kept, and not issued again.
    $again = visitAs($id, '139.135.192.62')->assertOk();
    expect($again->getCookie(DeviceId::COOKIE, false))->toBeNull();
    expect(PageVisit::pluck('device_id')->unique()->all())->toBe([$id]);
});

it('never trusts a malformed device id', function () {
    $response = visitAs('<script>alert(1)</script>', '45.128.37.35')->assertOk();

    $issued = $response->getCookie(DeviceId::COOKIE, false)?->getValue();
    expect(DeviceId::valid($issued))->toBeTrue()->and($issued)->not->toContain('script');
});

it('blocks a device on every IP, signed in or not, and from storage when the cookie is gone', function () {
    $this->actingAs($this->admin)->post('/admin/settings/security/blocked-devices', ['device_id' => PHONE, 'reason' => 'Came back on another IP'])
        ->assertSessionHas('success');
    auth()->logout();

    visitAs(PHONE, '139.135.192.62')->assertForbidden()->assertSee('Access blocked');
    visitAs(PHONE, '111.90.196.120', '/login')->assertForbidden();

    // Cookie cleared, the copy in storage sent as a header.
    $this->flushDeviceCookie();
    $this->withHeaders([DeviceId::HEADER => PHONE])->withServerVariables(['REMOTE_ADDR' => '185.230.125.99'])->get('/faq')->assertForbidden();
    $this->withHeaders([DeviceId::HEADER => '']);

    // Signed in makes no difference.
    $customer = User::factory()->create(['role' => 'user']);
    $this->actingAs($customer);
    visitAs(PHONE, '45.128.37.35', '/user/dashboard')->assertForbidden();
    auth()->logout();

    visitAs(LAPTOP, '124.217.86.82')->assertOk();
    expect(BlockedDevice::sole()->reason)->toBe('Came back on another IP');
});

it('blocks the new IPs a blocked device turns up on, and lets them go with the device', function () {
    BlockedDevice::create(['device_id' => PHONE, 'source' => 'manual']);
    BlockedIp::create(['ip' => '124.217.86.82', 'source' => 'manual']);

    visitAs(PHONE, '139.135.192.62')->assertForbidden();
    visitAs(PHONE, '45.128.37.35')->assertForbidden();

    $auto = BlockedIp::where('source', BlockedIp::AUTO_DEVICE)->orderBy('ip')->get();
    expect($auto->pluck('ip')->all())->toBe(['139.135.192.62', '45.128.37.35'])
        ->and($auto->first()->device_id)->toBe(PHONE)
        ->and($auto->first()->reason)->toBe('Automatic: used by blocked device D-PH0NEA');
    expect(BlockedDevice::sole()->last_ip)->toBe('45.128.37.35');

    // Another browser on that IP is now blocked too (cookie cleared, same connection),
    // and is shown the fake "paused": the IP was blocked automatically.
    visitAs(LAPTOP, '45.128.37.35')->assertFakePaused();

    $this->actingAs($this->admin)->withServerVariables(['REMOTE_ADDR' => '8.8.4.4'])
        ->delete('/admin/settings/security/blocked-devices/' . BlockedDevice::sole()->id)->assertSessionHas('success');
    auth()->logout();

    expect(BlockedDevice::count())->toBe(0)
        ->and(BlockedIp::pluck('ip')->all())->toBe(['124.217.86.82']); // the manual one stays
    visitAs(PHONE, '45.128.37.35')->assertOk();
});

it('blocks flooding automatically by device, and by IP for browsers without one', function () {
    foreach (range(1, 10) as $i) {
        visitAs(PHONE, '45.128.37.35')->assertOk();
    }
    // Not told it was caught: the site looks paused.
    visitAs(PHONE, '45.128.37.35')->assertFakePaused();

    $device = BlockedDevice::sole();
    expect($device->device_id)->toBe(PHONE)
        ->and($device->source)->toBe(BlockedIp::AUTO_FLOOD)
        ->and($device->reason)->toBe('Automatic: flooding — 11 pages in 1 minute');
    expect(BlockedIp::where('ip', '45.128.37.35')->value('source'))->toBe(BlockedIp::AUTO_FLOOD);

    // A script that never keeps cookies is counted by its IP.
    foreach (range(1, 10) as $i) {
        visitAs(null, '111.90.196.120')->assertOk();
    }
    visitAs(null, '111.90.196.120')->assertFakePaused();
    expect(BlockedIp::where('ip', '111.90.196.120')->value('device_id'))->toBeNull();
});

it('does not block normal browsing, files, or a local address', function () {
    foreach (range(1, 10) as $i) {
        visitAs(LAPTOP, '124.217.86.82')->assertOk();
    }
    foreach (range(1, 15) as $i) {
        visitAs(null, '139.135.192.182', '/build/assets/app.js');
    }
    visitAs(null, '139.135.192.182')->assertOk();

    // 127.0.0.1 is never blocked automatically: it would lock the laptop out.
    foreach (range(1, 15) as $i) {
        visitAs(null, '127.0.0.1')->assertOk();
    }
    expect(BlockedIp::count())->toBe(0)->and(BlockedDevice::count())->toBe(0);
});

it('blocks an IP range, and checks the range', function () {
    $this->actingAs($this->admin)->withServerVariables(['REMOTE_ADDR' => '8.8.4.4']);

    $this->post('/admin/settings/security/blocked-ips', ['ip' => '45.128.37.0/24', 'reason' => 'VPN server'])->assertSessionHas('success');
    $this->post('/admin/settings/security/blocked-ips', ['ip' => '45.0.0.0/8'])->assertSessionHasErrors('ip');
    $this->post('/admin/settings/security/blocked-ips', ['ip' => '45.128.37.0/33'])->assertSessionHasErrors('ip');
    $this->post('/admin/settings/security/blocked-ips', ['ip' => 'not-an-ip'])->assertSessionHasErrors('ip');
    $this->post('/admin/settings/security/blocked-ips', ['ip' => '8.8.0.0/16'])->assertSessionHas('error');
    auth()->logout();

    expect(BlockedIp::pluck('ip')->all())->toBe(['45.128.37.0/24']);
    visitAs(LAPTOP, '45.128.37.200')->assertForbidden();
    visitAs(LAPTOP, '45.128.38.1')->assertOk();
});

it('can block the device seen with an IP, but never the admin\'s own device', function () {
    $this->actingAs($this->admin)->withServerVariables(['REMOTE_ADDR' => '8.8.4.4']);
    $this->post('/admin/settings/security/blocked-ips', ['ip' => '139.135.192.62', 'device_id' => PHONE])->assertSessionHas('success');
    expect(BlockedDevice::where('device_id', PHONE)->value('source'))->toBe('manual');

    // The admin's own browser.
    $this->withUnencryptedCookie(DeviceId::COOKIE, LAPTOP);
    $this->post('/admin/settings/security/blocked-devices', ['device_id' => LAPTOP])->assertSessionHas('error');
    expect(BlockedDevice::where('device_id', LAPTOP)->exists())->toBeFalse();
});

it('answers the page\'s device check', function () {
    BlockedDevice::create(['device_id' => PHONE, 'source' => 'manual']);

    $this->withServerVariables(['REMOTE_ADDR' => '8.8.8.8'])->withHeaders([DeviceId::HEADER => PHONE])->get('/session/device-check')->assertForbidden();
    // That check also blocked 8.8.8.8 (the IP follows the device), so ask from another one.
    $this->withServerVariables(['REMOTE_ADDR' => '1.1.1.1'])->withHeaders([DeviceId::HEADER => LAPTOP])->get('/session/device-check')->assertNoContent();
});

it('shows devices and every kind of block on the Security page', function () {
    visitAs(PHONE, '139.135.192.62');
    BlockedDevice::create(['device_id' => PHONE, 'source' => 'auto_flood', 'reason' => 'Automatic: flooding — 143 pages in 1 minute']);
    BlockedIp::create(['ip' => '45.128.37.0/24', 'source' => 'manual']);
    $this->flushDeviceCookie();

    $this->actingAs($this->admin)->withServerVariables(['REMOTE_ADDR' => '8.8.4.4'])->get('/admin/settings/security?tab=visits')
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('visits.data.0.device_label', 'D-PH0NEA')
            ->where('visits.data.0.device_blocked', true)
            ->where('kpis.blocked', 2)
            ->has('blocked', 2)
            ->where('blocked', fn ($rows) => collect($rows)->pluck('type')->sort()->values()->all() === ['device', 'range'])
            ->where('blocked', fn ($rows) => collect($rows)->firstWhere('type', 'device')['source_label'] === 'Automatic: flooding')
        );
});

it('says so in the Privacy Notice', function () {
    expect(file_get_contents(resource_path('js/components/privacy-notice-content.tsx')))->toContain('A random device identifier is stored in your browser');
});

/*
 * 5 Oct: the admin's own provider IPs were flood-blocked. A browser extension
 * on the admin's laptop kept retrying /ws/ws, and the flood rule did not
 * spare staff. These keep staff from ever being locked out automatically.
 */

it('never flood-blocks a staff device', function () {
    \App\Models\StaffDevice::create(['device_id' => LAPTOP, 'user_id' => $this->admin->id]);

    foreach (range(1, 25) as $i) {
        visitAs(LAPTOP, '139.135.192.182')->assertOk();
    }

    expect(BlockedDevice::count() + BlockedIp::count())->toBe(0);
});

it('never puts an IP a staff device uses on the block list automatically', function () {
    \App\Models\StaffDevice::create(['device_id' => LAPTOP, 'user_id' => $this->admin->id]);
    visitAs(LAPTOP, '139.135.192.62')->assertOk(); // the admin is on this provider address

    // Someone else on the same shared address, flooding without cookies:
    // the excess is refused, but the address is not blocked for everyone.
    foreach (range(1, 10) as $i) {
        visitAs(null, '139.135.192.62')->assertOk();
    }
    visitAs(null, '139.135.192.62')->assertFakePaused();
    expect(BlockedIp::count())->toBe(0);

    // A blocked phone turning up there is still blocked itself; the address is not.
    BlockedDevice::create(['device_id' => PHONE, 'source' => 'manual']);
    visitAs(PHONE, '139.135.192.62')->assertForbidden();
    expect(BlockedIp::count())->toBe(0);
    visitAs(LAPTOP, '139.135.192.62')->assertOk();
});

it('does not count browser live-connection retries as pages', function () {
    foreach (range(1, 40) as $i) {
        $this->flushDeviceCookie()->withUnencryptedCookie(DeviceId::COOKIE, PHONE)
            ->withServerVariables(['REMOTE_ADDR' => '124.217.86.82'])
            ->get($i % 2 ? '/ws/ws' : '/admin/settings/ws/ws');
    }
    $this->flushDeviceCookie()->withServerVariables(['REMOTE_ADDR' => '124.217.86.82'])
        ->withHeaders(['Upgrade' => 'websocket', 'Connection' => 'Upgrade'])->get('/socket');

    expect(BlockedDevice::count() + BlockedIp::count())->toBe(0);
    visitAs(PHONE, '124.217.86.82')->assertOk();
});

/*
 * 6 Oct: a load-testing script (2,000 requests, 1,000 at a time). Attackers
 * get a copy of Vercel's "deployment paused" error, so they think the site is
 * down; people the admin blocked by hand still see "Access blocked".
 */

it('answers a flood with a fake "deployment paused", with nothing that shows the site is alive', function () {
    foreach (range(1, 10) as $i) {
        visitAs(null, '45.128.37.35')->assertOk();
    }

    // A script (Accept: */*) gets Vercel's plain-text version.
    $this->withHeaders(['Accept' => '*/*']);
    $response = visitAs(null, '45.128.37.35', '/?fbclid=IwY2xjaw')->assertFakePaused();

    expect($response->headers->get('Content-Type'))->toBe('text/plain; charset=utf-8')
        ->and($response->getContent())->toMatch('/^This deployment is paused by the owner\.\n\nDEPLOYMENT_PAUSED\n\nsin1::[a-z0-9]{5}-\d{13}-[a-f0-9]{12}\n$/')
        // The same length as Vercel's own answer (99 bytes).
        ->and(strlen($response->getContent()))->toBe(99)
        ->and($response->headers->getCookies())->toBeEmpty()
        ->and($response->headers->has('Content-Security-Policy'))->toBeFalse()
        ->and($response->headers->has('X-Frame-Options'))->toBeFalse();

    // Still refused on later requests, and logged for the admin.
    visitAs(null, '45.128.37.35', '/login')->assertFakePaused();
    expect(PageVisit::where('refused_reason', 'decoy')->count())->toBe(2);
});

it('prints the request id Vercel gave the request in the fake page', function () {
    BlockedIp::create(['ip' => '45.128.37.35', 'source' => BlockedIp::AUTO_FLOOD]);

    $this->withHeaders(['x-vercel-id' => 'sin1::hnd1::f56kw-1791254113782-ac31927b21e9']);
    visitAs(null, '45.128.37.35')->assertFakePaused()->assertSee('sin1::f56kw-1791254113782-ac31927b21e9');
});

it('shows "Access blocked" to devices and IPs the admin blocked by hand, and the fake page to automatic blocks', function () {
    BlockedDevice::create(['device_id' => PHONE, 'source' => 'manual']);
    BlockedDevice::create(['device_id' => LAPTOP, 'source' => BlockedIp::AUTO_SCAN]);
    BlockedIp::create(['ip' => '124.217.86.82', 'source' => 'manual']);
    BlockedIp::create(['ip' => '111.90.196.120', 'source' => BlockedIp::AUTO_FLOOD]);
    BlockedIp::create(['ip' => '45.128.37.0/24', 'source' => 'manual']);

    visitAs(PHONE, '8.8.8.8')->assertForbidden()->assertSee('Access blocked');
    visitAs(LAPTOP, '8.8.4.4')->assertFakePaused();
    visitAs(null, '124.217.86.82')->assertForbidden()->assertSee('Access blocked');
    visitAs(null, '111.90.196.120')->assertFakePaused();
    visitAs(null, '45.128.37.9')->assertForbidden()->assertSee('Access blocked');
});

it('serves scripting tools the same fake page from the Vercel edge, before PHP starts', function () {
    $config = json_decode(file_get_contents(base_path('vercel.json')), true);
    [$page, $first, $second] = array_slice($config['routes'], 0, 3);

    expect(file_get_contents(public_path('paused.txt')))->toBe(\App\Support\PausedDecoy::body('sin1::q7k2m-1791254113782-a41c9e07b3d5'));
    // A browser (Accept: text/html) gets Vercel's error page instead, as from Vercel.
    expect($page['dest'])->toBe('/paused.html')
        ->and($page['has'][0])->toBe($first['has'][0])
        ->and($page['has'][1])->toBe(['type' => 'header', 'key' => 'accept', 'value' => '.*text/html.*'])
        ->and($page['headers']['Content-Type'])->toBe('text/html; charset=utf-8');
    // The edge copy is exactly the app's page.
    expect(file_get_contents(public_path('paused.html')))->toBe(\App\Support\PausedDecoy::page('sin1::q7k2m-1791254113782-a41c9e07b3d5'));
    foreach ([$page, $first, $second] as $route) {
        expect($route['dest'])->toBe($route === $page ? '/paused.html' : '/paused.txt')
            ->and($route['status'])->toBe(503)
            ->and($route['headers']['X-Vercel-Error'])->toBe('DEPLOYMENT_PAUSED')
            ->and(preg_match('#' . $route['src'] . '#', '/webhooks/airwallex'))->toBe(0)
            ->and(preg_match('#' . $route['src'] . '#', '/?fbclid=x'))->toBe(1);
    }
    expect($second['missing'][0]['key'])->toBe('user-agent');

    $scripts = '#^' . $first['has'][0]['value'] . '$#';
    foreach (['python-requests/2.34.2', 'Dart/3.9 (dart:io)', 'curl/8.5.0', 'Python/3.12 aiohttp/3.9', 'k6/0.49.0 (https://k6.io/)', 'Go-http-client/2.0'] as $agent) {
        expect([$agent, preg_match($scripts, $agent)])->toBe([$agent, 1]);
    }
    foreach ([
        'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36',
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 [FBAN/FBIOS;FBAV/450.0]',
        'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
        'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    ] as $agent) {
        expect([$agent, preg_match($scripts, $agent)])->toBe([$agent, 0]);
    }
});

it('shows a browser the fake page in the Vercel design, and a script the plain text', function () {
    BlockedIp::create(['ip' => '45.128.37.35', 'source' => BlockedIp::AUTO_FLOOD]);

    $this->withHeaders(['Accept' => 'text/html,application/xhtml+xml', 'x-vercel-id' => 'sin1::hnd1::f56kw-1791254113782-ac31927b21e9']);
    $page = visitAs(null, '45.128.37.35')->assertStatus(503)->assertHeader('X-Vercel-Error', 'DEPLOYMENT_PAUSED');

    expect($page->headers->get('Content-Type'))->toBe('text/html; charset=utf-8')
        ->and($page->getContent())->toStartWith('<!DOCTYPE html>')
        ->toContain('<title>503: SERVICE_UNAVAILABLE</title>')
        ->toContain('<strong>This Deployment</strong> is paused by the owner.')
        ->toContain('<strong>503</strong>: SERVICE_UNAVAILABLE')
        ->toContain('ID: <code>`sin1::f56kw-1791254113782-ac31927b21e9`</code>')
        ->toContain('https://vercel.com/docs/errors/DEPLOYMENT_PAUSED')
        ->not->toContain('MV Oxygen')
        ->not->toContain('nonce=');
    expect($page->headers->getCookies())->toBeEmpty()
        ->and($page->headers->has('Content-Security-Policy'))->toBeFalse();

    $this->withHeaders(['Accept' => '*/*']);
    visitAs(null, '45.128.37.35')->assertFakePaused();
});

it('hides the files behind the fake page: no direct link, no file name', function () {
    $routes = json_decode(file_get_contents(base_path('vercel.json')), true)['routes'];
    $filesystem = array_search(['handle' => 'filesystem'], $routes, true);
    $hide = array_search(['src' => '^/paused\.(html|txt)$', 'dest' => '/api/index.php'], $routes, true);

    // Opening /paused.html or /paused.txt goes to the app, before Vercel would serve the file...
    expect($hide)->toBeInt()->toBeLessThan($filesystem);
    expect(preg_match('#' . $routes[$hide]['src'] . '#', '/paused.html'))->toBe(1);
    // ...and the app has no such page.
    visitAs(LAPTOP, '124.217.86.82', '/paused.html')->assertNotFound();
    visitAs(LAPTOP, '124.217.86.82', '/paused.txt')->assertNotFound();

    // The fake answers do not name the file (Vercel would send filename="paused.txt").
    foreach (array_slice($routes, 0, 3) as $route) {
        expect($route['headers']['Content-Disposition'])->toBe('inline');
    }
});

it('lets only the admin preview the fake page', function () {
    $this->actingAs($this->admin)->withServerVariables(['REMOTE_ADDR' => '8.8.4.4'])
        ->get('/admin/settings/security/paused-preview')
        ->assertOk()->assertSee('`DEPLOYMENT_PAUSED`', false)->assertSee('is paused by the owner.', false);

    $this->actingAs(User::factory()->create(['role' => 'user']))
        ->get('/admin/settings/security/paused-preview')->assertForbidden();
});
