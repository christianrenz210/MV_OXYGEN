<?php

use Illuminate\Support\Facades\Mail;

beforeEach(function () {
    Mail::fake();
    config(['otp.expiry_minutes' => 15]);
});

it('expires a code after the configured lifetime, not a hardcoded one', function () {
    $email = 'expiry@example.com';

    $this->post('/send-otp', ['email' => $email, 'type' => 'customer_creation'])
        ->assertOk();

    $expiresAt = session("otp_customer_creation_{$email}_expires");

    // The screen prints config('otp.expiry_minutes'); the server must agree.
    // It was hardcoded to 10 here while the screen said 15, so a customer
    // could be told a code was still valid after it had expired.
    expect($expiresAt)->not->toBeNull()
        ->and(now()->diffInMinutes($expiresAt))->toBeGreaterThanOrEqual(14)
        ->and(now()->diffInMinutes($expiresAt))->toBeLessThanOrEqual(15);
});

it('follows the configured lifetime when it changes', function () {
    config(['otp.expiry_minutes' => 3]);
    $email = 'short@example.com';

    $this->post('/send-otp', ['email' => $email, 'type' => 'customer_creation']);

    $expiresAt = session("otp_customer_creation_{$email}_expires");

    expect(now()->diffInMinutes($expiresAt))->toBeLessThanOrEqual(3);
});

it('rate limits the unauthenticated send route', function () {
    // These routes need no sign-in, so without a limit anyone could send
    // unlimited mail to any address. The disabled button only stops honest
    // mistakes; a reload clears it.
    config(['otp.resend_cooldown_seconds' => 60]);

    $statuses = [];
    for ($i = 0; $i < 4; $i++) {
        $statuses[] = $this->post('/send-otp', [
            'email' => 'flood@example.com',
            'type' => 'customer_creation',
        ])->getStatusCode();
    }

    expect($statuses)->toContain(429);
});
