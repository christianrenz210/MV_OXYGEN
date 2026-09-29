<?php

use App\Models\LoginAlert;
use App\Models\User;
use App\Services\LoginAlerts;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Inertia\Testing\AssertableInertia;

/**
 * "Was this you?" — a customer account signing in on a second device.
 *
 * Another device is represented by a row in the sessions table, which is
 * exactly what the database session driver leaves behind for a signed-in
 * browser; the service reads that table directly.
 */

beforeEach(function () {
    $this->customer = User::factory()->create([
        'role' => 'user',
        'password' => Hash::make('Secret#12345'),
    ]);
});

function otherDevice(User $user, int $minutesAgo = 1, string $id = 'phone-session'): string
{
    DB::table('sessions')->insert([
        'id' => $id,
        'user_id' => $user->id,
        'ip_address' => '10.0.0.5',
        'user_agent' => 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/128.0 Mobile Safari/537.36',
        'payload' => '',
        'last_activity' => now()->subMinutes($minutesAgo)->getTimestamp(),
    ]);

    return $id;
}

/** Sign in the way a customer does: password, then the emailed code. */
function signInWithOtp(User $user)
{
    test()->post('/login', ['email' => $user->email, 'password' => 'Secret#12345']);
    Cache::put("login_otp_{$user->id}", '123456', 600);

    return test()
        ->withHeader('User-Agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/128.0 Safari/537.36')
        ->post('/login/verify-otp', ['otp' => '123456', 'user_id' => $user->id]);
}

// ------------------------------------------------------------- recording ---

it('raises one alert when the account is signed in on another device', function () {
    // Two-factor OFF: nothing is shown before the sign-in, so the other
    // device is asked afterwards.
    $this->customer->forceFill(['two_factor_enabled' => false])->save();
    otherDevice($this->customer);

    $this->withHeader('User-Agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/128.0 Safari/537.36')
        ->post('/login', ['email' => $this->customer->email, 'password' => 'Secret#12345'])
        ->assertRedirect(route('user.dashboard'));

    $alert = LoginAlert::sole();
    expect($alert->user_id)->toBe($this->customer->id);
    expect($alert->status)->toBe('pending');
    expect(LoginAlerts::deviceLabel($alert->user_agent))->toBe('Chrome on Windows');
});

it('does not ask again after the other device was already shown the code', function () {
    // Two-factor ON (the default): the code went to the other device, which
    // is the warning. A second "Was this you?" for the same sign-in is noise.
    otherDevice($this->customer);

    $this->post('/login', ['email' => $this->customer->email, 'password' => 'Secret#12345']);
    $code = Cache::get("login_otp_{$this->customer->id}");
    $this->post('/login/verify-otp', ['otp' => $code, 'user_id' => $this->customer->id])->assertRedirect();

    expect(LoginAlert::count())->toBe(0);
    expect(\App\Models\LoginCodeRequest::sole()->status)->toBe('used');
});

it('raises nothing on a first sign-in', function () {
    signInWithOtp($this->customer)->assertRedirect();

    expect(LoginAlert::count())->toBe(0);
});

it('ignores a session that has already expired', function () {
    otherDevice($this->customer, minutesAgo: (int) config('session.lifetime') + 5);

    signInWithOtp($this->customer);

    expect(LoginAlert::count())->toBe(0);
});

it('raises nothing at the password step, before the emailed code', function () {
    otherDevice($this->customer);

    $this->post('/login', ['email' => $this->customer->email, 'password' => 'Secret#12345']);

    expect(LoginAlert::count())->toBe(0);
});

it('leaves staff accounts alone', function () {
    $cashier = User::factory()->create(['role' => 'cashier', 'password' => Hash::make('Secret#12345')]);
    otherDevice($cashier);

    $this->post('/login', ['email' => $cashier->email, 'password' => 'Secret#12345'])->assertRedirect();

    expect(LoginAlert::count())->toBe(0);
});

// --------------------------------------------------------------- showing ---

it('asks the other device, never the new one', function () {
    $alert = LoginAlert::create([
        'user_id' => $this->customer->id, 'session_id' => 'laptop-session',
        'ip_address' => '112.1.1.1', 'user_agent' => 'Chrome/128.0 (Windows)', 'status' => 'pending',
    ]);
    $service = app(LoginAlerts::class);

    expect($service->pendingFor($this->customer, 'phone-session')?->id)->toBe($alert->id);
    expect($service->pendingFor($this->customer, 'laptop-session'))->toBeNull();
});

it('shares the alert with customer pages and polls it', function () {
    LoginAlert::create([
        'user_id' => $this->customer->id, 'session_id' => 'laptop-session',
        'ip_address' => '112.1.1.1', 'user_agent' => 'Chrome/128.0 (Windows)', 'status' => 'pending',
    ]);

    $this->actingAs($this->customer)->get('/user/dashboard')
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('loginAlert.alert.ip_address', '112.1.1.1')
            ->where('loginAlert.mustChangePassword', false)
        );

    $this->actingAs($this->customer)->getJson('/session/login-alert')
        ->assertOk()
        ->assertJsonPath('alert.device', 'Chrome on Windows');
});

it('stops asking after 24 hours', function () {
    $alert = LoginAlert::create([
        'user_id' => $this->customer->id, 'session_id' => 'laptop-session', 'status' => 'pending',
    ]);
    $alert->forceFill(['created_at' => now()->subHours(25)])->save();

    expect(app(LoginAlerts::class)->pendingFor($this->customer, 'phone-session'))->toBeNull();
});

// -------------------------------------------------------------- answering ---

it('"Yes, it was me" closes the alert and changes nothing else', function () {
    $alert = LoginAlert::create(['user_id' => $this->customer->id, 'session_id' => 'laptop-session', 'status' => 'pending']);
    otherDevice($this->customer, id: 'laptop-session');

    $this->actingAs($this->customer)->post("/session/login-alerts/{$alert->id}/confirm")->assertRedirect();

    expect($alert->fresh()->status)->toBe('confirmed');
    expect(DB::table('sessions')->where('id', 'laptop-session')->exists())->toBeTrue();
    expect($this->customer->fresh()->password_change_required_at)->toBeNull();
});

it('"No" signs the other devices out, voids remember-me and holds the account', function () {
    $alert = LoginAlert::create(['user_id' => $this->customer->id, 'session_id' => 'laptop-session', 'status' => 'pending']);
    otherDevice($this->customer, id: 'laptop-session');
    otherDevice($this->customer, id: 'tablet-session');
    $this->customer->forceFill(['remember_token' => 'old-token'])->save();

    $this->actingAs($this->customer)->post("/session/login-alerts/{$alert->id}/deny")->assertSessionHas('success');

    $user = $this->customer->fresh();
    expect(DB::table('sessions')->where('user_id', $user->id)->count())->toBe(0);
    expect($user->remember_token)->not->toBe('old-token');
    expect($user->password_change_required_at)->not->toBeNull();
    expect($alert->fresh()->status)->toBe('denied');
    expect(\App\Models\Activity::where('action', 'login_denied')->count())->toBe(1);
});

it('refuses the old password while the account is held', function () {
    $this->customer->forceFill(['password_change_required_at' => now()])->save();

    $this->post('/login', ['email' => $this->customer->email, 'password' => 'Secret#12345'])
        ->assertSessionHasErrors('email');

    $this->assertGuest();
});

it('lifts the hold once a new password is set here', function () {
    $this->customer->forceFill(['password_change_required_at' => now()])->save();

    $this->actingAs($this->customer)->post('/session/secure-password', [
        'password' => 'N3w-Password!2026', 'password_confirmation' => 'N3w-Password!2026',
    ])->assertSessionHas('success');

    $user = $this->customer->fresh();
    expect($user->password_change_required_at)->toBeNull();
    expect(Hash::check('N3w-Password!2026', $user->password))->toBeTrue();
});

it('lifts the hold when the password is reset through Forgot Password', function () {
    $this->customer->forceFill(['password_change_required_at' => now()])->save();
    Cache::put('password_reset_tok', ['email' => $this->customer->email, 'purpose' => 'reset'], 600);

    $this->post('/reset-password', [
        'token' => 'tok', 'email' => $this->customer->email,
        'password' => 'N3w-Password!2026', 'password_confirmation' => 'N3w-Password!2026',
    ])->assertRedirect(route('login'));

    expect($this->customer->fresh()->password_change_required_at)->toBeNull();
});

it('will not set a password through this route without a hold', function () {
    $this->actingAs($this->customer)->post('/session/secure-password', [
        'password' => 'N3w-Password!2026', 'password_confirmation' => 'N3w-Password!2026',
    ])->assertForbidden();
});

it('will not let anyone answer another account\'s alert', function () {
    $alert = LoginAlert::create(['user_id' => $this->customer->id, 'session_id' => 'laptop-session', 'status' => 'pending']);
    $stranger = User::factory()->create(['role' => 'user']);

    $this->actingAs($stranger)->post("/session/login-alerts/{$alert->id}/deny")->assertForbidden();

    expect($alert->fresh()->status)->toBe('pending');
});

it('names devices in words a customer recognises', function (string $ua, string $label) {
    expect(LoginAlerts::deviceLabel($ua))->toBe($label);
})->with([
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1', 'Safari on iPhone'],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/128.0 Safari/537.36 Edg/128.0', 'Edge on Windows'],
    ['Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 SamsungBrowser/25.0 Chrome/121.0 Mobile Safari/537.36', 'Samsung Internet on Android'],
    ['', 'A browser'],
]);
