<?php

use App\Models\Customer;
use App\Models\EmailBounce;
use App\Models\User;

/**
 * A sign-up with an address that does not exist bounces its verification
 * code; SendGrid reports that to /webhooks/sendgrid, signed. These sign their
 * own payloads with a throwaway P-256 key, exactly as SendGrid does.
 */

/**
 * A throwaway P-256 key made for this test alone and used nowhere else.
 * Fixed rather than generated, because openssl_pkey_new() needs an
 * openssl.cnf that a Windows PHP often does not ship with.
 */
const SENDGRID_TEST_PRIVATE_KEY = <<<'PEM'
-----BEGIN PRIVATE KEY-----
MIGHAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBG0wawIBAQQgNsw1vdAmuNYixeoy
H39dtV8wXy0Cmw7eyPFAWrnRo76hRANCAAS25fHnsCHSxo4kA8trYuJxmMLqFb0J
702ILiVFeSeqCvqSEpi6xiao9+6tXXqpBbDiVW5hbddwDMLBUD9mOxG0
-----END PRIVATE KEY-----
PEM;

beforeEach(function () {
    $key = openssl_pkey_get_private(SENDGRID_TEST_PRIVATE_KEY);
    $this->privateKey = $key;
    $pem = openssl_pkey_get_details($key)['key'];
    // The Verification Key SendGrid shows is the base64 DER inside this PEM.
    config(['services.sendgrid.webhook_public_key' => trim(preg_replace('/-----[^-]+-----|\s+/', '', $pem))]);
});

function sendgridPost(array $events, bool $sign = true)
{
    $body = json_encode($events);
    $timestamp = (string) time();
    openssl_sign($timestamp . $body, $signature, test()->privateKey, OPENSSL_ALGO_SHA256);

    return test()->call('POST', '/webhooks/sendgrid', [], [], [], [
        'CONTENT_TYPE' => 'application/json',
        'HTTP_X_TWILIO_EMAIL_EVENT_WEBHOOK_SIGNATURE' => $sign ? base64_encode($signature) : base64_encode('forged'),
        'HTTP_X_TWILIO_EMAIL_EVENT_WEBHOOK_TIMESTAMP' => $timestamp,
    ], $body);
}

function pendingSignUp(string $email = 'nobody.here.123@gmail.com'): User
{
    $user = User::factory()->create(['email' => $email, 'name' => 'Ghost Person', 'role' => 'user', 'email_verified_at' => null, 'phone' => '+639170000001']);
    Customer::create([
        'first_name' => 'Ghost', 'last_name' => 'Person', 'contact_number' => '+639170000001',
        'barangay' => 'Bago', 'street' => 'Rizal St', 'status' => 'active', 'total_rentals' => 0, 'join_date' => now(),
    ]);

    return $user;
}

it('refuses a report that SendGrid did not sign', function () {
    $user = pendingSignUp();

    sendgridPost([['email' => $user->email, 'event' => 'bounce', 'type' => 'bounce']], sign: false)->assertForbidden();

    expect(User::find($user->id))->not->toBeNull();
    expect(EmailBounce::count())->toBe(0);
});

it('cancels a sign-up whose code bounced, freeing its email and number', function () {
    $user = pendingSignUp();

    sendgridPost([[
        'email' => 'Nobody.Here.123@gmail.com', 'event' => 'bounce', 'type' => 'bounce',
        'reason' => "550 5.1.1 The email account that you tried to reach does not exist.",
    ]])->assertOk();

    expect(User::find($user->id))->toBeNull();
    expect(Customer::where('name', 'Ghost Person')->exists())->toBeFalse();
    expect(EmailBounce::sole()->user_id)->toBe($user->id);

    // The verification screen it was on is told why.
    $this->getJson("/register/email-status?user_id={$user->id}")->assertJson(['bounced' => true]);

    // The number is free again; the dead address is not.
    $this->post('/register', [
        'first_name' => 'Real', 'last_name' => 'Owner', 'email' => 'nobody.here.123@gmail.com',
        'phone' => '+639170000001', 'password' => 'password1', 'password_confirmation' => 'password1',
        'barangay' => 'Bago', 'street' => 'Rizal St',
    ])->assertSessionHasErrors('email')->assertSessionDoesntHaveErrors('phone');

    $this->postJson('/register/check-contact', ['email' => 'nobody.here.123@gmail.com', 'phone' => ''])
        ->assertJsonPath('email', 'This email address does not exist or cannot receive mail. Please use an email you can open.');
});

it('ignores a temporary block, which says nothing about the address', function () {
    $user = pendingSignUp();

    sendgridPost([['email' => $user->email, 'event' => 'bounce', 'type' => 'blocked', 'reason' => '421 try again later']])->assertOk();

    expect(User::find($user->id))->not->toBeNull();
    expect(EmailBounce::count())->toBe(0);
    $this->getJson("/register/email-status?user_id={$user->id}")->assertJson(['bounced' => false]);
});

it('never removes a verified customer whose mailbox later bounces', function () {
    $user = User::factory()->create(['email' => 'old.customer@gmail.com', 'role' => 'user', 'email_verified_at' => now()]);

    sendgridPost([['email' => $user->email, 'event' => 'bounce', 'type' => 'bounce']])->assertOk();

    expect(User::find($user->id))->not->toBeNull();
    expect(EmailBounce::sole()->user_id)->toBeNull();
});

it('treats a drop for a known-bad address like a bounce, but not an unsubscribe', function () {
    $user = pendingSignUp();

    sendgridPost([['email' => $user->email, 'event' => 'dropped', 'reason' => 'Unsubscribed Address']])->assertOk();
    expect(User::find($user->id))->not->toBeNull();

    sendgridPost([['email' => $user->email, 'event' => 'dropped', 'reason' => 'Bounced Address']])->assertOk();
    expect(User::find($user->id))->toBeNull();
});
