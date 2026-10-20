<?php

use App\Models\EmailBounce;
use App\Models\User;

/**
 * Brevo's webhook does what SendGrid's does, authenticated by a secret token
 * because Brevo does not sign its calls.
 */

beforeEach(function () {
    config(['services.brevo.webhook_token' => 'test-brevo-token-123']);
    $this->ghost = User::factory()->create([
        'email' => 'nobody.real.777@gmail.com', 'role' => 'user', 'email_verified_at' => null,
    ]);
});

it('refuses a report without the right token', function () {
    $this->postJson('/webhooks/brevo', ['event' => 'hard_bounce', 'email' => $this->ghost->email])->assertForbidden();
    $this->postJson('/webhooks/brevo?token=wrong', ['event' => 'hard_bounce', 'email' => $this->ghost->email])->assertForbidden();

    expect(User::find($this->ghost->id))->not->toBeNull();
    expect(EmailBounce::count())->toBe(0);
});

it('cancels the sign-up on a hard bounce, by query token or Bearer header', function () {
    $this->postJson('/webhooks/brevo?token=test-brevo-token-123', [
        'event' => 'hard_bounce', 'email' => 'Nobody.Real.777@gmail.com', 'reason' => '550 5.1.1 user unknown',
    ])->assertOk();

    expect(User::find($this->ghost->id))->toBeNull();
    $this->getJson("/register/email-status?user_id={$this->ghost->id}")->assertJson(['bounced' => true]);

    $other = User::factory()->create(['email' => 'also.fake.888@gmail.com', 'role' => 'user', 'email_verified_at' => null]);
    $this->withToken('test-brevo-token-123')
        ->postJson('/webhooks/brevo', [['event' => 'invalid_email', 'email' => $other->email]])
        ->assertOk();

    expect(User::find($other->id))->toBeNull();
});

it('ignores a soft bounce and ordinary events', function () {
    foreach (['soft_bounce', 'delivered', 'opened', 'blocked'] as $event) {
        $this->postJson('/webhooks/brevo?token=test-brevo-token-123', ['event' => $event, 'email' => $this->ghost->email])->assertOk();
    }

    expect(User::find($this->ghost->id))->not->toBeNull();
    expect(EmailBounce::count())->toBe(0);
});

it('builds Brevo with SendGrid behind it as the failover mailer', function () {
    config(['mail.mailers.brevo.key' => 'xkeysib-test', 'mail.mailers.sendgrid.api_key' => 'SG.test', 'services.sendgrid.api_key' => 'SG.test']);

    $transport = (string) app('mail.manager')->mailer('brevo_failover')->getSymfonyTransport();

    expect($transport)->toBe('failover(brevo+api://api.brevo.com sendgrid)');
});
