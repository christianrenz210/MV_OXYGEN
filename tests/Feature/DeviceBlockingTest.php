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

    // Another browser on that IP is now blocked too (cookie cleared, same connection).
    visitAs(LAPTOP, '45.128.37.35')->assertForbidden();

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
    visitAs(PHONE, '45.128.37.35')->assertForbidden();

    $device = BlockedDevice::sole();
    expect($device->device_id)->toBe(PHONE)
        ->and($device->source)->toBe(BlockedIp::AUTO_FLOOD)
        ->and($device->reason)->toBe('Automatic: flooding — 11 pages in 1 minute');
    expect(BlockedIp::where('ip', '45.128.37.35')->value('source'))->toBe(BlockedIp::AUTO_FLOOD);

    // A script that never keeps cookies is counted by its IP.
    foreach (range(1, 10) as $i) {
        visitAs(null, '111.90.196.120')->assertOk();
    }
    visitAs(null, '111.90.196.120')->assertForbidden();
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
