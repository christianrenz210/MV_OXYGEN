<?php

use App\Mail\OtpVerificationMail;
use App\Models\LoginAlert;
use App\Models\LoginCodeRequest;
use App\Models\TrustedDevice;
use App\Models\User;
use App\Services\TwoFactor;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Inertia\Testing\AssertableInertia;

/**
 * Two-factor login with an on/off switch, like Facebook.
 *
 * Customers: a switch in Settings, ON by default. Admin: always on, the code
 * sent to ADMIN_2FA_EMAIL. Cashier, rider, supplier: password only. A device
 * can be trusted for 30 days, and the code is also shown on the account's
 * other signed-in devices with a "Not me" button.
 */

beforeEach(function () {
    Mail::fake();
    config(['two_factor.admin_code_email' => null]);
    config(['otp.resend_cooldown_seconds' => 60]);

    $this->customer = User::factory()->create([
        'role' => 'user',
        'password' => Hash::make('Secret#12345'),
    ]);
});

function passwordStep(User $user)
{
    return test()->post('/login', ['email' => $user->email, 'password' => 'Secret#12345']);
}

function codeStep(User $user, array $extra = [])
{
    $code = Cache::get("login_otp_{$user->id}");

    return test()->post('/login/verify-otp', ['otp' => $code, 'user_id' => $user->id] + $extra);
}

function signOutEverywhere(): void
{
    auth()->guard('web')->logout();
    app('auth')->forgetGuards();
    test()->flushSession();
}

function liveSessionFor(User $user, string $id = 'phone-session'): void
{
    DB::table('sessions')->insert([
        'id' => $id,
        'user_id' => $user->id,
        'ip_address' => '10.0.0.5',
        'user_agent' => 'Mozilla/5.0 (Linux; Android 14) Chrome/128.0 Mobile',
        'payload' => '',
        'last_activity' => now()->getTimestamp(),
    ]);
}

// ------------------------------------------------------------- who needs it -

it('asks a customer with two-factor on for a code', function () {
    passwordStep($this->customer)
        ->assertInertia(fn (AssertableInertia $page) => $page->component('auth/login-otp'));

    $this->assertGuest();
    Mail::assertSent(OtpVerificationMail::class, fn ($mail) => $mail->hasTo($this->customer->email));
});

it('lets a customer with two-factor off straight in', function () {
    $this->customer->forceFill(['two_factor_enabled' => false])->save();

    passwordStep($this->customer)->assertRedirect(route('user.dashboard'));

    $this->assertAuthenticatedAs($this->customer);
    Mail::assertNothingSent();
});

it('starts every account with two-factor on', function () {
    expect($this->customer->fresh()->two_factor_enabled)->toBeTrue();
    expect((new User)->two_factor_enabled)->toBeTrue();
});

it('always asks the admin, and sends the code to the admin code email', function () {
    config(['two_factor.admin_code_email' => 'owner.inbox@gmail.com']);
    $admin = User::factory()->create(['role' => 'admin', 'password' => Hash::make('Secret#12345')]);

    passwordStep($admin)->assertInertia(fn (AssertableInertia $page) => $page
        ->component('auth/login-otp')
        ->where('email', 'ow•••@gmail.com')
    );

    $this->assertGuest();
    Mail::assertSent(OtpVerificationMail::class, fn ($mail) => $mail->hasTo('owner.inbox@gmail.com'));
    Mail::assertNotSent(OtpVerificationMail::class, fn ($mail) => $mail->hasTo($admin->email));

    codeStep($admin)->assertRedirect(route('dashboard'));
    $this->assertAuthenticatedAs($admin);
});

it('lets the admin in without a code when no code email is set, rather than locking them out', function () {
    $admin = User::factory()->create(['role' => 'admin', 'password' => Hash::make('Secret#12345')]);

    passwordStep($admin)->assertRedirect(route('dashboard'));

    $this->assertAuthenticatedAs($admin);
});

it('leaves cashier, rider and supplier on the password alone', function (string $role) {
    $staff = User::factory()->create(['role' => $role, 'password' => Hash::make('Secret#12345')]);

    passwordStep($staff)->assertRedirect(route($staff->getDashboardRoute()));

    $this->assertAuthenticatedAs($staff);
    Mail::assertNothingSent();
})->with(['cashier', 'rider', 'supplier']);

// ----------------------------------------------------------- trusted device -

it('skips the code on a device trusted with "Don\'t ask again"', function () {
    passwordStep($this->customer);
    $response = codeStep($this->customer, ['trust_device' => true]);

    $cookie = $response->getCookie(config('two_factor.trusted_cookie'));
    expect($cookie)->not->toBeNull();
    expect(TrustedDevice::where('user_id', $this->customer->id)->count())->toBe(1);

    signOutEverywhere();

    $this->withCookie(config('two_factor.trusted_cookie'), $cookie->getValue())
        ->post('/login', ['email' => $this->customer->email, 'password' => 'Secret#12345'])
        ->assertRedirect(route('user.dashboard'));

    $this->assertAuthenticatedAs($this->customer);
});

it('does not trust a device unless the box was ticked', function () {
    passwordStep($this->customer);
    $response = codeStep($this->customer);

    expect($response->getCookie(config('two_factor.trusted_cookie')))->toBeNull();
    expect(TrustedDevice::count())->toBe(0);
});

it('ignores a trusted-device cookie that is another account\'s, expired or tampered with', function (string $case) {
    $owner = $case === 'other account'
        ? User::factory()->create(['role' => 'user'])
        : $this->customer;

    $device = TrustedDevice::create([
        'user_id' => $owner->id,
        'token_hash' => hash('sha256', 'the-real-token'),
        'expires_at' => $case === 'expired' ? now()->subDay() : now()->addDays(30),
    ]);
    $token = $case === 'tampered' ? 'a-guessed-token' : 'the-real-token';

    $this->withCookie(config('two_factor.trusted_cookie'), "{$device->id}|{$token}")
        ->post('/login', ['email' => $this->customer->email, 'password' => 'Secret#12345'])
        ->assertInertia(fn (AssertableInertia $page) => $page->component('auth/login-otp'));

    $this->assertGuest();
})->with(['other account', 'expired', 'tampered']);

it('forgets trusted devices when the password is reset', function () {
    TrustedDevice::create(['user_id' => $this->customer->id, 'token_hash' => str_repeat('a', 64), 'expires_at' => now()->addDays(30)]);
    Cache::put('password_reset_tok', ['email' => $this->customer->email, 'purpose' => 'reset'], 600);

    $this->post('/reset-password', [
        'token' => 'tok', 'email' => $this->customer->email,
        'password' => 'N3w-Password!2026', 'password_confirmation' => 'N3w-Password!2026',
    ]);

    expect(TrustedDevice::count())->toBe(0);
});

it('forgets trusted devices on "No, secure my account"', function () {
    TrustedDevice::create(['user_id' => $this->customer->id, 'token_hash' => str_repeat('a', 64), 'expires_at' => now()->addDays(30)]);
    $alert = LoginAlert::create(['user_id' => $this->customer->id, 'session_id' => 'laptop-session', 'status' => 'pending']);

    $this->actingAs($this->customer)->post("/session/login-alerts/{$alert->id}/deny");

    expect(TrustedDevice::count())->toBe(0);
});

it('forgets every trusted device on request', function () {
    TrustedDevice::create(['user_id' => $this->customer->id, 'token_hash' => str_repeat('a', 64), 'expires_at' => now()->addDays(30)]);
    TrustedDevice::create(['user_id' => $this->customer->id, 'token_hash' => str_repeat('b', 64), 'expires_at' => now()->addDays(30)]);

    $this->actingAs($this->customer)->post('/settings/trusted-devices/forget')->assertSessionHas('success');

    expect(TrustedDevice::count())->toBe(0);
});

// ------------------------------------------------------------------ switch --

it('switches two-factor off only with the right password', function () {
    TrustedDevice::create(['user_id' => $this->customer->id, 'token_hash' => str_repeat('a', 64), 'expires_at' => now()->addDays(30)]);

    $this->actingAs($this->customer)
        ->post('/settings/two-factor', ['enabled' => false, 'password' => 'wrong-password'])
        ->assertSessionHasErrors('password');
    expect($this->customer->fresh()->two_factor_enabled)->toBeTrue();

    $this->actingAs($this->customer)
        ->post('/settings/two-factor', ['enabled' => false, 'password' => 'Secret#12345'])
        ->assertSessionHas('success');
    expect($this->customer->fresh()->two_factor_enabled)->toBeFalse();
    expect(TrustedDevice::count())->toBe(0);
    expect(\App\Models\Activity::where('action', 'two_factor_disabled')->count())->toBe(1);
});

it('gives the admin no switch', function () {
    $admin = User::factory()->create(['role' => 'admin', 'password' => Hash::make('Secret#12345')]);

    $this->actingAs($admin)
        ->post('/settings/two-factor', ['enabled' => false, 'password' => 'Secret#12345'])
        ->assertForbidden();
});

it('shows the security card on both settings pages', function () {
    $this->actingAs($this->customer)->get('/user/settings')
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('security.twoFactorEnabled', true)
            ->where('security.alwaysOn', false)
        );

    config(['two_factor.admin_code_email' => 'owner.inbox@gmail.com']);
    $admin = User::factory()->create(['role' => 'admin']);

    $this->actingAs($admin)->get('/admin/settings')
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('security.alwaysOn', true)
            ->where('security.codeEmail', 'ow•••@gmail.com')
        );
});

// ------------------------------------------- code on the other device -------

it('shows the code on the account\'s other signed-in devices', function () {
    liveSessionFor($this->customer);

    passwordStep($this->customer)->assertInertia(fn (AssertableInertia $page) => $page
        ->where('sent_to_devices', true)
    );

    $request = LoginCodeRequest::sole();
    $code = Cache::get("login_otp_{$this->customer->id}");
    expect($request->code())->toBe($code);
    expect($request->code_encrypted)->not->toContain($code);
    expect(\App\Models\Notification::where('user_id', $this->customer->id)->count())->toBe(1);

    // Another device sees it; the waiting one does not.
    $service = app(TwoFactor::class);
    expect($service->pendingCodeFor($this->customer, 'phone-session')?->toCard()['code'])->toBe($code);
    expect($service->pendingCodeFor($this->customer, $request->session_id))->toBeNull();
});

it('sends the code to email only when no other device is signed in', function () {
    passwordStep($this->customer)->assertInertia(fn (AssertableInertia $page) => $page
        ->where('sent_to_devices', false)
    );

    expect(LoginCodeRequest::count())->toBe(0);
});

it('shares the waiting code with the other device\'s pages', function () {
    LoginCodeRequest::create([
        'user_id' => $this->customer->id, 'code_encrypted' => Crypt::encryptString('482913'),
        'session_id' => 'laptop-session', 'status' => 'pending', 'expires_at' => now()->addMinutes(10),
    ]);

    $this->actingAs($this->customer)->getJson('/session/login-alert')
        ->assertOk()
        ->assertJsonPath('codeRequest.code', '482913');
});

it('"Not me" kills the code, so the waiting device cannot finish', function () {
    liveSessionFor($this->customer, 'laptop-session');
    Cache::put("login_otp_{$this->customer->id}", '482913', 600);
    $request = LoginCodeRequest::create([
        'user_id' => $this->customer->id, 'code_encrypted' => Crypt::encryptString('482913'),
        'session_id' => 'laptop-session', 'status' => 'pending', 'expires_at' => now()->addMinutes(10),
    ]);

    $this->actingAs($this->customer)->post("/session/login-codes/{$request->id}/deny")->assertSessionHas('success');

    expect($request->fresh()->status)->toBe('denied');
    expect(Cache::has("login_otp_{$this->customer->id}"))->toBeFalse();
    expect(DB::table('sessions')->where('user_id', $this->customer->id)->count())->toBe(0);
    expect($this->customer->fresh()->password_change_required_at)->not->toBeNull();

    signOutEverywhere();
    $this->post('/login/verify-otp', ['otp' => '482913', 'user_id' => $this->customer->id])
        ->assertSessionHasErrors('otp');
    $this->assertGuest();
});

it('will not let anyone answer another account\'s code', function () {
    $request = LoginCodeRequest::create([
        'user_id' => $this->customer->id, 'code_encrypted' => Crypt::encryptString('482913'),
        'session_id' => 'laptop-session', 'status' => 'pending', 'expires_at' => now()->addMinutes(10),
    ]);
    $stranger = User::factory()->create(['role' => 'user']);

    $this->actingAs($stranger)->post("/session/login-codes/{$request->id}/deny")->assertForbidden();

    expect($request->fresh()->status)->toBe('pending');
});

it('resends a code only for the sign-in waiting in this browser', function () {
    $this->post('/login/resend-otp', ['user_id' => $this->customer->id])->assertRedirect(route('login'));
    Mail::assertNothingSent();

    passwordStep($this->customer);
    $this->travel(60)->seconds();
    $this->post('/login/resend-otp', ['user_id' => $this->customer->id])
        ->assertInertia(fn (AssertableInertia $page) => $page->component('auth/login-otp'));
    Mail::assertSent(OtpVerificationMail::class, 2);
});

it('waits sixty seconds after each login code before sending another', function () {
    $this->freezeTime();
    passwordStep($this->customer)
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->component('auth/login-otp')->where('resend_retry_after', 60));
    $originalCode = Cache::get("login_otp_{$this->customer->id}");

    foreach ([0, 59] as $seconds) {
        $this->travel($seconds)->seconds();
        $this->post('/login/resend-otp', ['user_id' => $this->customer->id])
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->component('auth/login-otp')->where('resend_retry_after', 60 - $seconds));
        Mail::assertSent(OtpVerificationMail::class, 1);
        expect(Cache::get("login_otp_{$this->customer->id}"))->toBe($originalCode);
    }

    $this->travel(1)->seconds();
    $this->post('/login/resend-otp', ['user_id' => $this->customer->id])
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->component('auth/login-otp')->where('resend_retry_after', 60));
    Mail::assertSent(OtpVerificationMail::class, 2);

    $this->post('/login/resend-otp', ['user_id' => $this->customer->id])->assertOk();
    Mail::assertSent(OtpVerificationMail::class, 2);
});

it('does not bypass the cooldown by starting login again in a fresh session', function () {
    $this->freezeTime();
    passwordStep($this->customer);
    $originalCode = Cache::get("login_otp_{$this->customer->id}");
    $this->travel(15)->seconds();
    signOutEverywhere();

    passwordStep($this->customer)
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->component('auth/login-otp')->where('resend_retry_after', 45));

    Mail::assertSent(OtpVerificationMail::class, 1);
    expect(Cache::get("login_otp_{$this->customer->id}"))->toBe($originalCode);
});
