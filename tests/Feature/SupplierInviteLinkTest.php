<?php

use App\Mail\SupplierInvitationMail;
use App\Models\Supplier;
use App\Models\User;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia;

/**
 * The invitation link, followed end to end.
 *
 * The first version of this feature minted a Laravel password-broker token,
 * which lands in the password_reset_tokens table. Nothing in this application
 * reads that table — NewPasswordController looks the token up in the cache —
 * so every invitation link was dead on arrival: a blank read-only email field
 * and "Invalid or expired reset token" on submit.
 *
 * Nothing caught it because no test ever opened the link. These do.
 */

beforeEach(function () {
    $this->admin = User::factory()->create(['role' => 'admin']);
});

function invitedSupplier(): Supplier
{
    return Supplier::create([
        'name' => 'Gapan Gas Supply',
        'plant_name' => 'Main Plant',
        'address' => '12 Tinio St, Gapan',
        'contact_person' => 'Rosa Lim',
        'contact_number' => '+639171234567',
        'email' => 'orders@gapangas.test',
    ]);
}

/** The set-password URL the supplier actually received. */
function invitationUrl(): string
{
    $url = null;

    Mail::assertSent(SupplierInvitationMail::class, function ($mail) use (&$url) {
        $url = $mail->setPasswordUrl;

        return true;
    });

    expect($url)->not->toBeNull('no invitation was sent');

    return $url;
}

it('lets an invited supplier follow the link and set a password', function () {
    Mail::fake();
    $supplier = invitedSupplier();

    $this->actingAs($this->admin)->post("/suppliers/{$supplier->id}/invite");

    $url = invitationUrl();
    $token = Str::afterLast(parse_url($url, PHP_URL_PATH), '/');

    // The supplier opening the link is not the admin who sent it, and
    // /reset-password is behind guest middleware.
    auth()->logout();

    // The page must know who is setting a password — the email field is
    // read-only, so a null here leaves the supplier with no way to proceed.
    $this->get($url)->assertInertia(fn (AssertableInertia $page) => $page
        ->component('auth/reset-password')
        ->where('email', $supplier->email)
        ->where('purpose', 'invitation')
    );

    // Deliberately the login page rather than straight into the dashboard.
    // This page also serves ordinary resets for customers, who have OTP on
    // login, so signing anyone in here would skip a step that matters for
    // them. Signing in also proves the password they chose works.
    $this->post('/reset-password', [
        'token' => $token,
        'email' => $supplier->email,
        'password' => 'Supplier#2026',
        'password_confirmation' => 'Supplier#2026',
    ])
        ->assertRedirect(route('login'))
        ->assertSessionHas('status', 'Your password is set. You can sign in now.');

    // Nobody is signed in by setting a password.
    $this->assertGuest();

    // And the password they chose actually works.
    $this->post('/login', [
        'email' => $supplier->email,
        'password' => 'Supplier#2026',
    ]);

    $this->assertAuthenticatedAs($supplier->fresh()->user);
});

/**
 * The admin who sends an invitation usually clicks the link to check it, in
 * the same browser they are signed in to. Behind guest middleware that bounced
 * them to the dashboard with no explanation, so the link looked broken.
 */
it('opens the link even when somebody is already signed in', function () {
    Mail::fake();
    $supplier = invitedSupplier();

    $this->actingAs($this->admin)->post("/suppliers/{$supplier->id}/invite");
    $url = invitationUrl();

    // Still signed in as the admin — exactly how this is tested by hand.
    $this->get($url)->assertInertia(fn (AssertableInertia $page) => $page
        ->component('auth/reset-password')
        ->where('email', $supplier->email)
    );

    // The link belongs to the supplier, so the admin's session is ended
    // rather than the page being refused.
    $this->assertGuest();
});

it('leaves the session alone when the token is rubbish', function () {
    // Otherwise any link could be passed around to sign people out.
    $this->actingAs($this->admin)->get('/reset-password/not-a-real-token');

    $this->assertAuthenticatedAs($this->admin);
});

it('does not use the password broker table', function () {
    Mail::fake();
    $supplier = invitedSupplier();

    $this->actingAs($this->admin)->post("/suppliers/{$supplier->id}/invite");

    // A row here means the broker is back and the link is dead again.
    expect(DB::table('password_reset_tokens')->count())->toBe(0);
});

it('keeps an invitation link alive overnight', function () {
    Mail::fake();
    config(['auth.invite_expire_hours' => 24]);
    $supplier = invitedSupplier();

    $this->actingAs($this->admin)->post("/suppliers/{$supplier->id}/invite");
    $url = invitationUrl();
    auth()->logout();

    // An invitation may sit unread; an hour, as a reset uses, is not enough.
    $this->travel(12)->hours();

    $this->get($url)->assertInertia(fn (AssertableInertia $page) => $page
        ->where('email', $supplier->email)
    );
});

it('expires an invitation link after its window', function () {
    Mail::fake();
    config(['auth.invite_expire_hours' => 24]);
    $supplier = invitedSupplier();

    $this->actingAs($this->admin)->post("/suppliers/{$supplier->id}/invite");
    $url = invitationUrl();
    auth()->logout();

    $this->travel(25)->hours();

    $this->get($url)->assertInertia(fn (AssertableInertia $page) => $page
        ->where('email', null)
    );
});

/**
 * Both token shapes have to work. The array is what the OTP reset and the
 * invitation write now; a bare email string is what any token minted before
 * this change still holds, and stranding someone mid-reset across a deploy
 * would be a poor trade for tidiness.
 */
it('still accepts a token stored in the older string shape', function () {
    $user = User::factory()->create(['email' => 'legacy@example.test']);
    $token = Str::random(60);
    Cache::put("password_reset_{$token}", $user->email, now()->addMinutes(60));

    $this->get("/reset-password/{$token}")->assertInertia(fn (AssertableInertia $page) => $page
        ->where('email', $user->email)
        // No purpose recorded, so it is treated as an ordinary reset.
        ->where('purpose', 'reset')
    );

    $this->post('/reset-password', [
        'token' => $token,
        'email' => $user->email,
        'password' => 'Legacy#2026x',
        'password_confirmation' => 'Legacy#2026x',
    ])->assertRedirect(route('login'));
});

it('words the page as a reset when it is not an invitation', function () {
    $user = User::factory()->create(['email' => 'reset@example.test']);
    $token = Str::random(60);
    Cache::put("password_reset_{$token}", ['email' => $user->email, 'purpose' => 'reset'], now()->addMinutes(60));

    $this->get("/reset-password/{$token}")->assertInertia(fn (AssertableInertia $page) => $page
        ->where('purpose', 'reset')
    );

    $source = file_get_contents(resource_path('js/pages/auth/reset-password.tsx'));
    expect(str_contains($source, 'Set your password'))->toBeTrue('no wording for a first-time setup');
    expect(str_contains($source, "'Reset Password'"))->toBeTrue('the reset wording was lost');
});

it('throttles a second invitation within a minute', function () {
    Mail::fake();
    $supplier = invitedSupplier();

    $this->actingAs($this->admin)->post("/suppliers/{$supplier->id}/invite");
    $this->actingAs($this->admin)
        ->post("/suppliers/{$supplier->id}/invite")
        ->assertSessionHas('error');

    Mail::assertSent(SupplierInvitationMail::class, 1);

    // Past the window it goes out again.
    $this->travel(61)->seconds();
    $this->actingAs($this->admin)
        ->post("/suppliers/{$supplier->id}/invite")
        ->assertSessionHas('success');

    Mail::assertSent(SupplierInvitationMail::class, 2);
});
