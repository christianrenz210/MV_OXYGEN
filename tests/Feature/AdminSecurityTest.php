<?php

use App\Models\BlockedIp;
use App\Models\PageVisit;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia;

/**
 * Admin → Security (visitors and real IP addresses, IP blocking), and the
 * access holes found while building it: admin pages, backups and customer data
 * were open to any signed-in account.
 */

beforeEach(function () {
    $this->admin = User::factory()->create(['role' => 'admin']);
});

afterEach(function () {
    putenv('VERCEL');
});

it('keeps admin pages, backups and diagnostics to the admin', function () {
    foreach (['user', 'rider', 'supplier', 'cashier'] as $role) {
        $u = User::factory()->create(['role' => $role]);
        foreach (['/admin/settings', '/admin/backup', '/activity-logs', '/users', '/admin/settings/security', '/debug-mail'] as $url) {
            $this->actingAs($u)->get($url)->assertForbidden();
        }
        $this->actingAs($u)->post('/admin/restore/start')->assertForbidden();
        $this->actingAs($u)->post('/admin/restore/commit')->assertForbidden();
        $this->actingAs($u)->post('/admin/backup')->assertForbidden();
    }

    auth()->logout();
    $this->get('/debug-mail')->assertRedirect('/login');

    foreach (['/admin/settings', '/activity-logs', '/users', '/admin/settings/security'] as $url) {
        $this->actingAs($this->admin)->get($url)->assertOk();
    }
});

it('keeps customer, supplier and inventory management to staff', function () {
    $customer = User::factory()->create(['role' => 'user']);
    $cashier = User::factory()->create(['role' => 'cashier']);

    foreach (['/customer', '/suppliers', '/suppliers/create', '/inventory', '/purchase-requests', '/admin/supplier-orders', '/search?query=a'] as $url) {
        $this->actingAs($customer)->get($url)->assertForbidden();
        expect($this->actingAs($cashier)->get($url)->status())->toBeLessThan(400);
    }
    $this->actingAs($customer)->post('/deposits', [])->assertForbidden();
    $this->actingAs($customer)->post('/purchase-requests', ['tank_type' => 'X', 'quantity_requested' => 1])->assertForbidden();
});

it('sends everyone but staff from the admin dashboard to their own', function () {
    $this->actingAs(User::factory()->create(['role' => 'user']))->get('/dashboard')->assertRedirect('/user/dashboard');
    $this->actingAs(User::factory()->create(['role' => 'supplier']))->get('/dashboard')->assertRedirect('/supplier/dashboard');
    $this->actingAs(User::factory()->create(['role' => 'rider']))->get('/dashboard')->assertRedirect('/rider/dashboard');
    $this->actingAs(User::factory()->create(['role' => 'cashier']))->get('/dashboard')->assertOk();
});

it('records pages opened by visitors who are not signed in, with their IP', function () {
    $this->withServerVariables(['REMOTE_ADDR' => '198.51.100.20'])
        ->withHeaders(['User-Agent' => 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36'])
        ->get('/faq');

    $visit = PageVisit::sole();
    expect($visit->ip)->toBe('198.51.100.20');
    expect($visit->path)->toBe('/faq');
    expect($visit->status)->toBe(200);
    expect($visit->is_bot)->toBeFalse();

    // Signed-in users and background JSON calls are not logged.
    $this->actingAs($this->admin)->get('/faq');
    auth()->logout();
    $this->getJson('/track/lookup?tracking_number=X');
    expect(PageVisit::count())->toBe(1);
});

it('records probes for pages that do not exist', function () {
    $this->withServerVariables(['REMOTE_ADDR' => '198.51.100.40'])->get('/old-admin/setup.php')->assertNotFound();

    $visit = PageVisit::sole();
    expect($visit->path)->toBe('/old-admin/setup.php');
    expect($visit->status)->toBe(404);

    // A hacker's favourite (/wp-admin) is a trap path now: refused as an attack, and logged as one.
    $this->withServerVariables(['REMOTE_ADDR' => '198.51.100.40'])->get('/wp-admin/setup.php')->assertFakePaused();
    expect(PageVisit::latest('id')->first()->refused_reason)->toBe('attack');
});

it('flags bots', function () {
    $this->withHeaders(['User-Agent' => 'Googlebot/2.1 (+http://www.google.com/bot.html)'])->get('/');

    expect(PageVisit::sole()->is_bot)->toBeTrue();
});

it('reads the real visitor IP from Vercel\'s header on Vercel', function () {
    putenv('VERCEL=1');

    $this->withServerVariables(['REMOTE_ADDR' => '10.0.0.1'])->withHeaders(['x-vercel-forwarded-for' => '203.0.113.9'])->get('/faq');

    expect(PageVisit::sole()->ip)->toBe('203.0.113.9');
});

it('ignores that header when not on Vercel, so it cannot be faked', function () {
    $this->withServerVariables(['REMOTE_ADDR' => '198.51.100.30'])->withHeaders(['x-vercel-forwarded-for' => '1.2.3.4'])->get('/faq');

    expect(PageVisit::sole()->ip)->toBe('198.51.100.30');
});

it('blocks an IP on every page, and unblocks it', function () {
    $this->actingAs($this->admin)->withServerVariables(['REMOTE_ADDR' => '198.51.100.1'])
        ->post('/admin/settings/security/blocked-ips', ['ip' => '198.51.100.66', 'reason' => 'Scanning pages'])->assertSessionHas('success');
    auth()->logout();

    $this->withServerVariables(['REMOTE_ADDR' => '198.51.100.66'])->get('/')->assertForbidden()->assertSee('Access blocked');
    $this->withServerVariables(['REMOTE_ADDR' => '198.51.100.66'])->get('/login')->assertForbidden();
    $this->withServerVariables(['REMOTE_ADDR' => '198.51.100.67'])->get('/')->assertOk();

    $blocked = BlockedIp::sole();
    expect($blocked->reason)->toBe('Scanning pages');
    $this->actingAs($this->admin)->withServerVariables(['REMOTE_ADDR' => '198.51.100.1'])->delete("/admin/settings/security/blocked-ips/{$blocked->id}");
    auth()->logout();
    $this->withServerVariables(['REMOTE_ADDR' => '198.51.100.66'])->get('/')->assertOk();
});

it('will not let the admin block their own IP', function () {
    $this->actingAs($this->admin)->withServerVariables(['REMOTE_ADDR' => '198.51.100.5'])
        ->post('/admin/settings/security/blocked-ips', ['ip' => '198.51.100.5'])->assertSessionHas('error');

    expect(BlockedIp::count())->toBe(0);
});

it('shows who is on the site now, signed in or not', function () {
    DB::table('sessions')->insert([
        ['id' => 'sess-admin', 'user_id' => $this->admin->id, 'ip_address' => '198.51.100.2', 'user_agent' => 'Mozilla/5.0 (Windows NT 10.0) Chrome/120.0', 'payload' => '', 'last_activity' => now()->getTimestamp()],
        ['id' => 'sess-guest', 'user_id' => null, 'ip_address' => '198.51.100.3', 'user_agent' => 'Mozilla/5.0 (iPhone) Safari/604.1', 'payload' => '', 'last_activity' => now()->subMinute()->getTimestamp()],
        ['id' => 'sess-old', 'user_id' => null, 'ip_address' => '198.51.100.4', 'user_agent' => '', 'payload' => '', 'last_activity' => now()->subHour()->getTimestamp()],
    ]);
    PageVisit::create(['ip' => '198.51.100.3', 'session_id' => 'sess-guest', 'method' => 'GET', 'path' => '/track', 'status' => 200]);

    $this->actingAs($this->admin)->get('/admin/settings/security')->assertInertia(fn (AssertableInertia $page) => $page
        ->component('admin/security')
        ->where('kpis.online_users', 1)
        ->where('kpis.online_visitors', 1)
        ->has('online', 2)
        ->where('online.1.who', 'Visitor (not signed in)')
        ->where('online.1.ip', '198.51.100.3')
        ->where('online.1.page', '/track')
        ->where('online.1.device', 'Safari on iOS')
    );
});

it('keeps visitor pages for 30 days only', function () {
    PageVisit::create(['ip' => '198.51.100.8', 'method' => 'GET', 'path' => '/old', 'status' => 200, 'created_at' => now()->subDays(31)]);
    PageVisit::create(['ip' => '198.51.100.8', 'method' => 'GET', 'path' => '/new', 'status' => 200, 'created_at' => now()->subDays(29)]);

    $this->actingAs($this->admin)->get('/admin/settings/security?tab=visits');

    expect(PageVisit::pluck('path')->all())->toBe(['/new']);
});

it('lives under Admin Settings; the old address redirects', function () {
    $this->actingAs($this->admin)->get('/admin/security')->assertRedirect('/admin/settings/security');
    expect(file_get_contents(resource_path('js/components/app-sidebar.tsx')))->not->toContain("'/admin/settings/security'");
});

it('says so in the Privacy Notice', function () {
    expect(file_get_contents(resource_path('js/components/privacy-notice-content.tsx')))
        ->toContain('IP address, device/browser and pages opened by visitors who are not signed in are recorded and kept for 30 days');
});
