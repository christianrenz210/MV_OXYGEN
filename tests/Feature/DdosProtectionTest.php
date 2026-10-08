<?php

use App\Mail\ShieldAlertMail;
use App\Models\BlockedIp;
use App\Models\PageVisit;
use App\Models\SecuritySetting;
use App\Models\StaffDevice;
use App\Models\User;
use App\Services\AttackShield;
use App\Services\VisitorGuard;
use App\Support\DeviceId;
use Illuminate\Http\Client\Request as HttpRequest;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
use Inertia\Testing\AssertableInertia;

/**
 * DDoS protection (Planning_DDoS_Protection.png): a network is slowed when a
 * script rotates its IP (5 Oct: 139.135.192.62, .182, .242 within seconds),
 * and the flood shield switches on Vercel's Attack Challenge Mode by itself.
 * Vercel is never really called: every request to it is faked.
 */

const STAFF_LAPTOP = 'StaffLaptopCCCCCCCCCCCCCCCCCCCCC';

beforeEach(function () {
    $this->admin = User::factory()->create(['role' => 'admin', 'email' => 'admin@mvoxygen.test']);
    config([
        // Small, so the tests stay quick; the real limits are 120 and 300.
        'security.flood_per_minute' => 1000,
        'security.network_per_minute' => 5,
        'security.shield.token' => null,
        'security.shield.project' => null,
        'security.shield.team' => null,
        'security.shield.refused_per_5_minutes' => 1000,
        'security.shield.auto_blocks_per_5_minutes' => 1000,
    ]);
    Mail::fake();
    Http::preventStrayRequests();
});

/** A script that never keeps cookies, from this IP. */
function scriptFrom(string $ip, string $url = '/faq')
{
    $test = test();
    $test->flushDeviceCookie();

    return $test->withServerVariables(['REMOTE_ADDR' => $ip])->get($url);
}

/** Connect the shield to a (faked) Vercel. */
function connectShield(int $status = 200): void
{
    config(['security.shield.token' => 'test-token', 'security.shield.project' => 'prj_test']);
    Http::fake(['api.vercel.com/*' => Http::response(['ok' => $status === 200], $status)]);
}

function attackModeCalls(?bool $enabled = null)
{
    return collect(Http::recorded())->map(fn ($pair) => $pair[0])->filter(fn (HttpRequest $r) => str_contains($r->url(), '/v1/security/attack-mode')
        && ($enabled === null || $r['attackModeEnabled'] === $enabled))->values();
}

it('slows a whole network when a script rotates its IP, and lets it go by itself', function () {
    foreach (range(1, 5) as $i) {
        scriptFrom("139.135.192.{$i}")->assertOk();
    }

    scriptFrom('139.135.192.6')->assertStatus(503)->assertHeader('X-Vercel-Error', 'DEPLOYMENT_PAUSED');
    // A new address on the same network is answered the same way...
    scriptFrom('139.135.192.242')->assertStatus(503);
    // ...but nothing goes on the block list: mobile networks share their addresses.
    expect(BlockedIp::count())->toBe(0);
    // Another network is not affected.
    scriptFrom('111.90.196.120')->assertOk();

    expect(PageVisit::where('refused_reason', VisitorGuard::NETWORK)->count())->toBe(2);

    $this->travel(11)->minutes();
    scriptFrom('139.135.192.62')->assertOk();
});

it('never slows a staff device, files, or a local address', function () {
    StaffDevice::remember(STAFF_LAPTOP, $this->admin);
    foreach (range(1, 6) as $i) {
        scriptFrom("139.135.192.{$i}");
    }
    scriptFrom('139.135.192.7')->assertStatus(503);

    $this->flushDeviceCookie()->withUnencryptedCookie(DeviceId::COOKIE, STAFF_LAPTOP)
        ->withServerVariables(['REMOTE_ADDR' => '139.135.192.62'])->get('/faq')->assertOk();

    // Files are not pages, and a laptop's 127.0.0.1 is never counted.
    expect(scriptFrom('139.135.192.8', '/robots.txt')->status())->not->toBe(503);
    foreach (range(1, 8) as $i) {
        scriptFrom('127.0.0.1')->assertOk();
    }
});

it('counts IPv4 networks by /24 and IPv6 by /64', function () {
    expect(VisitorGuard::networkOf('139.135.192.242'))->toBe('139.135.192.0/24')
        ->and(VisitorGuard::networkOf('2001:4860:4860:1234:5678::1'))->toBe('2001:4860:4860:1234::/64')
        ->and(VisitorGuard::networkOf('192.168.1.10'))->toBeNull()
        ->and(VisitorGuard::networkOf('127.0.0.1'))->toBeNull();
});

it('switches the shield on during a flood, for an hour, and emails the admins once', function () {
    connectShield();
    config(['security.shield.refused_per_5_minutes' => 3]);

    foreach (range(1, 5) as $i) {
        scriptFrom("139.135.192.{$i}")->assertOk();
    }
    foreach (range(6, 8) as $i) {
        scriptFrom("139.135.192.{$i}")->assertStatus(503);
    }

    $on = attackModeCalls(true);
    expect($on)->toHaveCount(1);
    expect($on[0]['projectId'])->toBe('prj_test')
        ->and(abs($on[0]['attackModeActiveUntil'] - now()->addHour()->getTimestamp() * 1000))->toBeLessThan(5000)
        ->and($on[0]->hasHeader('Authorization', 'Bearer test-token'))->toBeTrue();
    expect(AttackShield::isOn())->toBeTrue()
        ->and(SecuritySetting::get(AttackShield::BY))->toBe('auto')
        ->and(SecuritySetting::get(AttackShield::REASON))->toBe('3 refused requests in 5 minutes');
    Mail::assertSent(ShieldAlertMail::class, fn ($m) => $m->kind === ShieldAlertMail::ON && $m->hasTo('admin@mvoxygen.test'));

    // While it is on, more refusals change nothing.
    foreach (range(9, 14) as $i) {
        scriptFrom("139.135.192.{$i}");
    }
    expect(attackModeCalls())->toHaveCount(1);
    Mail::assertSentCount(1);

    // An hour later Vercel has switched it off; the flood comes back: on again, same flood, no new email.
    $this->travel(61)->minutes();
    foreach (range(1, 5) as $i) {
        scriptFrom("139.135.192.{$i}");
    }
    foreach (range(6, 8) as $i) {
        scriptFrom("139.135.192.{$i}");
    }
    expect(attackModeCalls(true))->toHaveCount(2);
    Mail::assertSentCount(1);
});

it('switches the shield on after three automatic blocks', function () {
    connectShield();
    config(['security.flood_per_minute' => 2, 'security.shield.auto_blocks_per_5_minutes' => 3]);

    foreach (['45.128.37.35', '111.90.196.120', '124.217.86.82'] as $ip) {
        foreach (range(1, 3) as $n) {
            scriptFrom($ip);
        }
    }

    expect(BlockedIp::where('source', BlockedIp::AUTO_FLOOD)->count())->toBe(3);
    expect(attackModeCalls(true))->toHaveCount(1);
    expect(SecuritySetting::get(AttackShield::REASON))->toBe('3 devices or IPs blocked automatically in 5 minutes');
});

it('without a Vercel token, emails the admins to turn it on by hand, once an hour', function () {
    config(['security.shield.refused_per_5_minutes' => 3]);

    foreach (range(1, 12) as $i) {
        scriptFrom("139.135.192.{$i}");
    }

    expect(AttackShield::isOn())->toBeFalse();
    Http::assertNothingSent();
    Mail::assertSent(ShieldAlertMail::class, fn ($m) => $m->kind === ShieldAlertMail::MANUAL);
    Mail::assertSentCount(1);
});

it('stops switching itself on after 24 hours of flooding in a row', function () {
    connectShield();
    config(['security.shield.refused_per_5_minutes' => 3]);
    SecuritySetting::put(AttackShield::EPISODE, (string) now()->subHours(25)->getTimestamp());
    SecuritySetting::put(AttackShield::UNTIL, (string) now()->subMinutes(2)->getTimestamp());

    foreach (range(1, 8) as $i) {
        scriptFrom("139.135.192.{$i}");
    }

    expect(attackModeCalls())->toHaveCount(0)->and(AttackShield::isOn())->toBeFalse();
    Mail::assertSent(ShieldAlertMail::class, fn ($m) => $m->kind === ShieldAlertMail::CAPPED);
});

it('lets an admin turn the shield on for 24 hours and off again', function () {
    connectShield();

    $this->actingAs($this->admin)->post('/admin/settings/security/shield', ['on' => true, 'hours' => 24])->assertSessionHas('success');
    expect(abs(attackModeCalls(true)[0]['attackModeActiveUntil'] - now()->addDay()->getTimestamp() * 1000))->toBeLessThan(5000);
    expect(AttackShield::isOn())->toBeTrue()->and(SecuritySetting::get(AttackShield::BY))->toBe($this->admin->name);

    $this->actingAs($this->admin)->post('/admin/settings/security/shield', ['on' => false])->assertSessionHas('success');
    expect(attackModeCalls(false))->toHaveCount(1)->and(AttackShield::isOn())->toBeFalse();
});

it('says so when Vercel refuses, or the token is missing, and only admins may use it', function () {
    $this->actingAs($this->admin)->post('/admin/settings/security/shield', ['on' => true, 'hours' => 1])->assertSessionHas('error');

    connectShield(403);
    $this->actingAs($this->admin)->post('/admin/settings/security/shield', ['on' => true, 'hours' => 1])->assertSessionHas('error');
    expect(AttackShield::isOn())->toBeFalse();

    foreach (['user', 'cashier'] as $role) {
        $this->actingAs(User::factory()->create(['role' => $role]))
            ->post('/admin/settings/security/shield', ['on' => false])->assertForbidden();
    }
});

it('shows on the Protection card what Vercel really has, and the networks slowed', function () {
    config(['security.shield.token' => 'test-token', 'security.shield.project' => 'prj_test']);
    Http::fake(['api.vercel.com/v9/projects/prj_test' => Http::response([
        'security' => ['attackModeEnabled' => true, 'attackModeActiveUntil' => now()->addHours(2)->getTimestamp() * 1000],
    ])]);
    foreach (range(1, 7) as $i) {
        scriptFrom("139.135.192.{$i}");
    }

    $this->flushDeviceCookie()->withServerVariables(['REMOTE_ADDR' => '124.217.86.82'])
        ->actingAs($this->admin)->get('/admin/settings/security?tab=blocked')->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('protection.refused_network', 2)
            ->where('protection.shield.configured', true)
            ->where('protection.shield.on', true)
            ->where('protection.shield.by', 'Vercel dashboard'));
});
