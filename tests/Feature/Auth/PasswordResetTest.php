<?php

use App\Models\Otp;
use App\Models\User;
use Illuminate\Support\Facades\Mail;

// This application replaced Laravel's emailed reset link with a one-time code:
// POST /forgot-password sends an OTP, and the reset token is only issued once
// that code has been verified.

test('reset password link screen can be rendered', function () {
    $response = $this->get('/forgot-password');

    $response->assertStatus(200);
});

test('requesting a reset sends a one-time code', function () {
    Mail::fake();

    $user = User::factory()->create();

    $response = $this->post('/forgot-password', ['email' => $user->email]);

    $response->assertStatus(200);
    expect(Otp::where('email', $user->email)->where('used', false)->exists())->toBeTrue();
});

test('an unknown email is rejected', function () {
    $response = $this->post('/forgot-password', ['email' => 'nobody@example.com']);

    $response->assertSessionHasErrors('email');
});

test('a verified code hands back a usable reset token', function () {
    Mail::fake();

    $user = User::factory()->create();
    $this->post('/forgot-password', ['email' => $user->email]);

    $otp = Otp::where('email', $user->email)->latest('id')->first();

    $response = $this->post('/password-otp-verify', [
        'email' => $user->email,
        'otp' => $otp->code,
    ]);

    $response->assertRedirect();
    expect($otp->fresh()->used)->toBeTrue();

    $this->get($response->headers->get('Location'))->assertStatus(200);
});

test('a wrong code issues no token', function () {
    Mail::fake();

    $user = User::factory()->create();
    $this->post('/forgot-password', ['email' => $user->email]);

    $otp = Otp::where('email', $user->email)->latest('id')->first();

    $response = $this->post('/password-otp-verify', [
        'email' => $user->email,
        'otp' => $otp->code === '000000' ? '111111' : '000000',
    ]);

    $response->assertSessionHasErrors('otp');
    expect($otp->fresh()->used)->toBeFalse();
});
