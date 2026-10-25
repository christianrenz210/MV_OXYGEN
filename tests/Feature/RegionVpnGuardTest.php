<?php

use App\Models\BlockedDevice;
use App\Models\IpCheck;
use App\Models\PageVisit;
use App\Models\SecuritySetting;
use App\Models\StaffDevice;
use App\Models\User;
use App\Services\IpReputation;
use App\Support\DeviceId;
use Illuminate\Support\Facades\Http;
use Inertia\Testing\AssertableInertia;

/**
 * Admin → Security: "Philippines only" and "Block VPN and server IPs".
 */

const ADMIN_LAPTOP = 'AdminLaptopCCCCCCCCCCCCCCCCCCCCC';

beforeEach(function () {
    // Requests arrive the way they do on Vercel: real IP and country in its headers.
    putenv('VERCEL=1');
    config(['services.proxycheck.key' => 'test-key']);
    $this->admin = User::factory()->create(['role' => 'admin']);
});

afterEach(function () {
    putenv('VERCEL');
});

function from(string $ip, ?string $country, string $url = '/faq', ?string $device = null, ?string $agent = null)
{
    $test = test();
    $test->flushDeviceCookie();
    if ($device) {
        $test->withUnencryptedCookie(DeviceId::COOKIE, $device);
    }
    $headers = ['x-vercel-forwarded-for' => $ip, 'User-Agent' => $agent ?? 'Mozilla/5.0 (Linux; Android 10; K) Chrome/154.0 Mobile Safari/537.36'];
    if ($country) {
        $headers['x-vercel-ip-country'] = $country;
    }

    return $test->withHeaders($headers)->get($url);
}

function proxycheckSays(array $answers): void
{
    Http::fake(['proxycheck.io/*' => function ($request) use ($answers) {
        $ip = basename(parse_url($request->url(), PHP_URL_PATH));

        return Http::response(['status' => 'ok', $ip => $answers[$ip] ?? ['proxy' => 'no', 'type' => 'Wireless', 'isocode' => 'PH']]);
    }]);
}

it('lets everyone through while both switches are off', function () {
    proxycheckSays(['146.70.243.83' => ['proxy' => 'yes', 'type' => 'VPN', 'isocode' => 'DE']]);

    from('146.70.243.83', 'DE')->assertOk();
    Http::assertNothingSent();
});

it('refuses visitors outside the Philippines with a page saying so', function () {
    SecuritySetting::set(SecuritySetting::PHILIPPINES_ONLY, true, null);

    from('146.70.243.83', 'DE')->assertForbidden()->assertSee('Only available in the Philippines');
    from('124.217.86.82', 'PH')->assertOk();
    // No country known (not on Vercel, or Vercel did not say): let in.
    from('124.217.86.83', null)->assertOk();

    expect(PageVisit::where('refused_reason', 'outside_ph')->count())->toBe(1);
});

it('trusts the country header only on Vercel', function () {
    putenv('VERCEL');
    SecuritySetting::set(SecuritySetting::PHILIPPINES_ONLY, true, null);

    $this->withHeaders(['x-vercel-ip-country' => 'DE'])->get('/faq')->assertOk();
});

it('refuses VPN and server IPs, looking each IP up only once', function () {
    SecuritySetting::set(SecuritySetting::BLOCK_VPN, true, null);
    proxycheckSays([
        '146.70.243.83' => ['proxy' => 'yes', 'type' => 'VPN', 'isocode' => 'DE', 'provider' => 'M247 Europe SRL'],
        '84.247.153.165' => ['proxy' => 'no', 'type' => 'Hosting', 'isocode' => 'JP', 'provider' => 'Contabo Asia'],
    ]);

    from('146.70.243.83', 'PH')->assertForbidden()->assertSee('Please turn off your VPN or proxy');
    from('146.70.243.83', 'PH')->assertForbidden();
    from('84.247.153.165', 'PH')->assertForbidden();
    from('124.217.86.82', 'PH')->assertOk();

    Http::assertSentCount(3); // the repeat visit used the saved answer
    $check = IpCheck::where('ip', '146.70.243.83')->sole();
    expect($check->is_vpn)->toBeTrue()->and($check->country)->toBe('DE')->and($check->provider)->toBe('M247 Europe SRL');
    expect(IpCheck::where('ip', '124.217.86.82')->value('is_vpn'))->toBeFalse();
    expect(PageVisit::where('refused_reason', 'vpn')->count())->toBe(3);
    expect(IpReputation::lookupsToday())->toBe(3);
});

it('asks again after 30 days', function () {
    SecuritySetting::set(SecuritySetting::BLOCK_VPN, true, null);
    IpCheck::create(['ip' => '146.70.243.83', 'is_vpn' => false, 'checked_at' => now()->subDays(31)]);
    proxycheckSays(['146.70.243.83' => ['proxy' => 'yes', 'type' => 'VPN']]);

    from('146.70.243.83', 'PH')->assertForbidden();
    Http::assertSentCount(1);
});

it('lets visitors in when the lookup fails, times out, or the day\'s lookups are used up', function () {
    SecuritySetting::set(SecuritySetting::BLOCK_VPN, true, null);

    Http::fake(['proxycheck.io/*' => Http::response(['status' => 'denied', 'message' => 'over limit'], 200)]);
    from('146.70.243.83', 'PH')->assertOk();

    Http::fake(['proxycheck.io/*' => fn () => throw new \Illuminate\Http\Client\ConnectionException('timed out')]);
    from('146.70.243.84', 'PH')->assertOk();

    \Illuminate\Support\Facades\Cache::put('proxycheck-lookups:' . now('UTC')->toDateString(), IpReputation::dailyLimit());
    proxycheckSays(['146.70.243.85' => ['proxy' => 'yes', 'type' => 'VPN']]);
    from('146.70.243.85', 'PH')->assertOk();
    Http::assertNothingSent();
});

it('never refuses a staff device, the payment webhook, or a real search engine', function () {
    SecuritySetting::set(SecuritySetting::PHILIPPINES_ONLY, true, null);
    SecuritySetting::set(SecuritySetting::BLOCK_VPN, true, null);
    proxycheckSays(['146.70.243.83' => ['proxy' => 'yes', 'type' => 'VPN', 'isocode' => 'DE']]);

    // The admin signs in once from their laptop…
    $this->flushDeviceCookie()->withUnencryptedCookie(DeviceId::COOKIE, ADMIN_LAPTOP);
    $this->withHeaders(['x-vercel-forwarded-for' => '124.217.86.82', 'x-vercel-ip-country' => 'PH'])
        ->post('/login', ['email' => $this->admin->email, 'password' => 'password']);
    expect(StaffDevice::where('device_id', ADMIN_LAPTOP)->exists())->toBeTrue();
    auth()->logout();
    // …and later travels with a VPN.
    from('146.70.243.83', 'DE', '/login', ADMIN_LAPTOP)->assertOk();

    // Airwallex posts from abroad.
    $webhook = $this->flushDeviceCookie()->withHeaders(['x-vercel-forwarded-for' => '146.70.243.83', 'x-vercel-ip-country' => 'DE'])
        ->post('/webhooks/airwallex', []);
    expect($webhook->status())->not->toBe(403);

    // A genuine Googlebot passes the DNS check; a fake one does not.
    app()->instance(IpReputation::class, new class extends IpReputation {
        protected function reverseDns(string $ip): ?string
        {
            return $ip === '66.249.66.1' ? 'crawl-66-249-66-1.googlebot.com' : 'vps.example.net';
        }

        protected function forwardDns(string $host): array
        {
            return $host === 'crawl-66-249-66-1.googlebot.com' ? ['66.249.66.1'] : [];
        }
    });
    $googlebot = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
    from('66.249.66.1', 'US', '/', null, $googlebot)->assertOk();
    from('146.70.243.83', 'DE', '/', null, $googlebot)->assertForbidden();
});

it('works without a proxycheck.io account, at 100 lookups a day', function () {
    config(['services.proxycheck.key' => null]);
    SecuritySetting::set(SecuritySetting::BLOCK_VPN, true, null);
    proxycheckSays(['146.70.243.83' => ['proxy' => 'yes', 'type' => 'VPN', 'isocode' => 'DE']]);

    from('146.70.243.83', 'PH')->assertForbidden()->assertSee('Please turn off your VPN or proxy');

    Http::assertSent(fn ($request) => ! str_contains($request->url(), 'key='));
    expect(IpReputation::dailyLimit())->toBe(100);

    config(['services.proxycheck.key' => 'test-key']);
    expect(IpReputation::dailyLimit())->toBe(1000);
});

it('lets manual blocks win over everything, staff devices included', function () {
    StaffDevice::create(['device_id' => ADMIN_LAPTOP]);
    BlockedDevice::create(['device_id' => ADMIN_LAPTOP, 'source' => 'manual']);

    from('124.217.86.82', 'PH', '/faq', ADMIN_LAPTOP)->assertForbidden()->assertSee('Access blocked');
});

it('switches protection on and off', function () {
    $this->flushDeviceCookie()->withUnencryptedCookie(DeviceId::COOKIE, ADMIN_LAPTOP);
    $this->actingAs($this->admin)->withHeaders(['x-vercel-forwarded-for' => '124.217.86.82']);

    $this->post('/admin/settings/security/protection', ['philippines_only' => true])->assertSessionHas('success', '"Philippines only" is ON.');
    expect(SecuritySetting::isOn(SecuritySetting::PHILIPPINES_ONLY))->toBeTrue();
    // Whoever turns it on is remembered as staff, so cannot be locked out.
    expect(StaffDevice::where('device_id', ADMIN_LAPTOP)->exists())->toBeTrue();

    // No proxycheck.io account needed.
    config(['services.proxycheck.key' => null]);
    $this->post('/admin/settings/security/protection', ['block_vpn' => true])->assertSessionHas('success');
    expect(SecuritySetting::isOn(SecuritySetting::BLOCK_VPN))->toBeTrue();

    $this->post('/admin/settings/security/protection', ['philippines_only' => false])->assertSessionHas('success');
    expect(SecuritySetting::isOn(SecuritySetting::PHILIPPINES_ONLY))->toBeFalse();

    $customer = User::factory()->create(['role' => 'user']);
    $this->actingAs($customer)->post('/admin/settings/security/protection', ['philippines_only' => true])->assertForbidden();
});

it('shows the switches, what they refused, and tags refused visits', function () {
    SecuritySetting::set(SecuritySetting::PHILIPPINES_ONLY, true, null);
    from('146.70.243.83', 'DE');
    auth()->logout();

    $this->flushDeviceCookie()->actingAs($this->admin)->withHeaders(['x-vercel-forwarded-for' => '124.217.86.82', 'x-vercel-ip-country' => 'PH'])
        ->get('/admin/settings/security?tab=visits')
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('protection.philippines_only', true)
            ->where('protection.block_vpn', false)
            ->where('protection.has_key', true)
            ->where('protection.refused_outside_ph', 1)
            ->where('protection.lookup_limit', 1000) // a key is set in these tests
            ->where('visits.data.0.refused_reason', 'outside_ph')
        );
});

it('blocks Inspect until an admin switches it off, and tells every page', function () {
    // On by default: it was on before the switch existed.
    expect(SecuritySetting::blocksInspect())->toBeTrue();
    $this->get('/')->assertInertia(fn (AssertableInertia $page) => $page->where('blockInspect', true));

    $this->flushDeviceCookie()->withUnencryptedCookie(DeviceId::COOKIE, ADMIN_LAPTOP);
    $this->actingAs($this->admin)->withHeaders(['x-vercel-forwarded-for' => '124.217.86.82']);

    $this->get('/admin/settings/security')->assertInertia(fn (AssertableInertia $page) => $page->where('protection.block_inspect', true));

    $this->post('/admin/settings/security/protection', ['block_inspect' => false])->assertSessionHas('success', '"Block Inspect" is OFF.');
    expect(SecuritySetting::blocksInspect())->toBeFalse();
    $this->get('/admin/settings/security')->assertInertia(fn (AssertableInertia $page) => $page
        ->where('protection.block_inspect', false)
        ->where('blockInspect', false)
    );

    $this->post('/admin/settings/security/protection', ['block_inspect' => true])->assertSessionHas('success', '"Block Inspect" is ON.');
    expect(SecuritySetting::blocksInspect())->toBeTrue();

    $customer = User::factory()->create(['role' => 'user']);
    $this->actingAs($customer)->post('/admin/settings/security/protection', ['block_inspect' => false])->assertForbidden();
    expect(SecuritySetting::blocksInspect())->toBeTrue();
});
