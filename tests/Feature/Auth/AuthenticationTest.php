<?php

use App\Models\User;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Mail;

test('login screen can be rendered', function () {
    $response = $this->get('/login');

    $response->assertStatus(200);
});

test('customers are sent a one-time code instead of being signed straight in', function () {
    Mail::fake();

    $user = User::factory()->create(['role' => 'customer']);

    $response = $this->post('/login', [
        'email' => $user->email,
        'password' => 'password',
    ]);

    $response->assertStatus(200);

    // Correct credentials alone must not grant a session.
    $this->assertGuest();
    expect(Cache::get("login_otp_{$user->id}"))->not->toBeNull();
});

test('customers are authenticated once the code is entered', function () {
    Mail::fake();

    $user = User::factory()->create(['role' => 'customer']);

    $this->post('/login', [
        'email' => $user->email,
        'password' => 'password',
    ]);

    $this->post('/login/verify-otp', [
        'user_id' => $user->id,
        'otp' => Cache::get("login_otp_{$user->id}"),
    ]);

    $this->assertAuthenticatedAs($user);

    // The code is single use.
    expect(Cache::get("login_otp_{$user->id}"))->toBeNull();
});

test('the first sign-in is greeted as a new user, later ones as welcome back', function () {
    Mail::fake();

    $signIn = function (User $user) {
        $this->post('/login', ['email' => $user->email, 'password' => 'password']);
        $this->post('/login/verify-otp', ['user_id' => $user->id, 'otp' => Cache::get("login_otp_{$user->id}")]);
    };

    $signIn(User::factory()->create(['role' => 'customer', 'name' => 'Juan Dela Cruz']));
    expect(session('welcome'))->toBe(['new' => true, 'name' => 'Juan Dela Cruz']);

    $this->post('/logout');
    $signIn(User::factory()->create(['role' => 'customer', 'name' => 'Maria Santos', 'last_login_at' => now()->subDay()]));
    expect(session('welcome'))->toBe(['new' => false, 'name' => 'Maria Santos']);
});

test('a wrong code does not authenticate', function () {
    Mail::fake();

    $user = User::factory()->create(['role' => 'customer']);

    $this->post('/login', [
        'email' => $user->email,
        'password' => 'password',
    ]);

    $response = $this->post('/login/verify-otp', [
        'user_id' => $user->id,
        'otp' => '000000' === Cache::get("login_otp_{$user->id}") ? '111111' : '000000',
    ]);

    $response->assertSessionHasErrors('otp');
    $this->assertGuest();
});

test('staff bypass the code and sign in directly', function () {
    $admin = User::factory()->admin()->create();

    $this->post('/login', [
        'email' => $admin->email,
        'password' => 'password',
    ]);

    $this->assertAuthenticatedAs($admin);
});

test('users can not authenticate with invalid password', function () {
    $user = User::factory()->create();

    $this->post('/login', [
        'email' => $user->email,
        'password' => 'wrong-password',
    ]);

    $this->assertGuest();
});

test('users can logout', function () {
    $user = User::factory()->admin()->create();

    $response = $this->actingAs($user)->post('/logout');

    $this->assertGuest();
    $response->assertRedirect('/');
});
