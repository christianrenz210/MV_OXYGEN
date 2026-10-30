<?php

use App\Http\Controllers\Auth\GoogleAuthController;
use App\Mail\NotificationMail;
use App\Models\Activity;
use App\Models\Notification;
use App\Models\User;
use Illuminate\Support\Facades\Mail;
use Inertia\Testing\AssertableInertia;
use Laravel\Socialite\Contracts\Provider;
use Laravel\Socialite\Facades\Socialite;
use Laravel\Socialite\Two\InvalidStateException;
use Laravel\Socialite\Two\User as GoogleUser;

/**
 * Continue with Google — customers only; no emailed code afterwards.
 */

beforeEach(function () {
    config(['services.google.client_id' => 'test-client', 'services.google.client_secret' => 'test-secret']);
});

function googleAccount(array $overrides = []): GoogleUser
{
    $raw = array_merge([
        'sub' => 'g-1001',
        'email' => 'ana.reyes@gmail.com',
        'email_verified' => true,
        'name' => 'Ana Reyes',
        'given_name' => 'Ana',
        'family_name' => 'Reyes',
        'picture' => 'https://lh3.googleusercontent.com/a/ana',
    ], $overrides);

    return (new GoogleUser)->setRaw($raw)->map([
        'id' => $raw['sub'], 'name' => $raw['name'], 'email' => $raw['email'], 'avatar' => $raw['picture'],
    ]);
}

/** Google answers the callback with this account (or throws). */
function googleReturns(GoogleUser|Throwable $answer): void
{
    $provider = Mockery::mock(Provider::class);
    $answer instanceof Throwable
        ? $provider->shouldReceive('user')->andThrow($answer)
        : $provider->shouldReceive('user')->andReturn($answer);
    Socialite::shouldReceive('driver')->with('google')->andReturn($provider);
}

/** Google comes back to the site after the button on the given page was used. */
function googleCallbackFrom(string $intent = 'register')
{
    return test()->withSession([GoogleAuthController::INTENT => $intent])->get('/auth/google/callback?code=x');
}

function completeForm(array $overrides = []): array
{
    return array_merge(['first_name' => 'Ana', 'last_name' => 'Reyes', 'phone' => '+639171234567', 'accept_terms' => true,
        'barangay' => config('address.barangays')[0], 'street' => 'Rizal Street', 'house_no' => 'Blk 2'], $overrides);
}

it('sends the customer to Google', function () {
    $this->get('/auth/google/redirect')->assertRedirectContains('accounts.google.com');
});

it('hides the button and the routes until the keys are set', function () {
    config(['services.google.client_id' => null]);

    expect(GoogleAuthController::enabled())->toBeFalse();
    $this->get('/login')->assertInertia(fn (AssertableInertia $page) => $page->where('googleEnabled', false));
    $this->get('/register')->assertInertia(fn (AssertableInertia $page) => $page->where('googleEnabled', false));
    $this->get('/auth/google/redirect')->assertNotFound();

    config(['services.google.client_id' => 'test-client']);
    $this->get('/login')->assertInertia(fn (AssertableInertia $page) => $page->where('googleEnabled', true));
});

it('goes back to Login when the customer cancels at Google or Google fails', function () {
    $this->get('/auth/google/callback?error=access_denied')
        ->assertRedirect('/login')->assertSessionHas('error', 'Google sign-in was cancelled. Please try again.');

    googleReturns(new InvalidStateException());
    $this->get('/auth/google/callback?code=x&state=y')
        ->assertRedirect('/login')->assertSessionHas('error', 'Google sign-in did not complete. Please try again.');

    $this->assertGuest();
});

it('refuses a Google email that is not verified', function () {
    googleReturns(googleAccount(['email_verified' => false]));

    $this->get('/auth/google/callback?code=x')->assertRedirect('/login')->assertSessionHas('error');
    $this->assertGuest();
    expect(User::count())->toBe(0);
});

it('asks a new customer to complete their account, and creates nothing yet', function () {
    googleReturns(googleAccount());

    googleCallbackFrom('register')->assertRedirect('/auth/google/complete');
    expect(User::count())->toBe(0);

    $this->get('/auth/google/complete')->assertInertia(fn (AssertableInertia $page) => $page
        ->component('auth/google-complete')
        ->where('email', 'ana.reyes@gmail.com')
        ->where('firstName', 'Ana')
        ->where('lastName', 'Reyes')
    );
});

it('creates a verified customer on Complete and signs them in without a code', function () {
    googleReturns(googleAccount());
    googleCallbackFrom('register');

    // The page cannot change the email that Google verified.
    $this->post('/auth/google/complete', completeForm(['email' => 'someone.else@example.com', 'middle_name' => 'Cruz']))
        ->assertRedirect('/user/dashboard');

    $user = User::sole();
    expect($user->email)->toBe('ana.reyes@gmail.com')
        ->and($user->name)->toBe('Ana Cruz Reyes')
        ->and($user->role)->toBe('user')
        ->and($user->google_id)->toBe('g-1001')
        ->and($user->google_avatar)->toBe('https://lh3.googleusercontent.com/a/ana')
        ->and($user->email_verified_at)->not->toBeNull()
        ->and($user->phone)->toBe('+639171234567')
        ->and($user->last_login_at)->not->toBeNull();
    $this->assertAuthenticatedAs($user);
    expect(Activity::where('user_id', $user->id)->where('action', 'login')->value('description'))->toContain('logged in with Google');
    expect(session(GoogleAuthController::PENDING))->toBeNull();

    // The address asked on Complete is the saved one on the first order.
    $customer = \App\Models\Customer::where('name', 'Ana Cruz Reyes')->sole();
    expect($customer->street)->toBe('Rizal Street')->and($customer->barangay)->toBe(config('address.barangays')[0]);
});

it('needs the delivery address on Complete', function () {
    googleReturns(googleAccount());
    googleCallbackFrom('register');

    $this->post('/auth/google/complete', completeForm(['barangay' => '']))->assertSessionHasErrors('barangay');
    $this->post('/auth/google/complete', completeForm(['street' => '']))->assertSessionHasErrors('street');
    expect(User::count())->toBe(0);
});

it('keeps a long Google profile-picture URL', function () {
    // Custom photos come back over 1,000 characters; varchar(500) refused them.
    $avatar = 'https://lh3.googleusercontent.com/a-/' . str_repeat('x', 1100) . '=s96-c';
    googleReturns(googleAccount(['picture' => $avatar]));
    googleCallbackFrom('register');

    $this->post('/auth/google/complete', completeForm())->assertRedirect('/user/dashboard');

    expect(User::sole()->google_avatar)->toBe($avatar);
});

it('refuses numbers in the name on Complete', function () {
    googleReturns(googleAccount());
    googleCallbackFrom('register');

    $this->post('/auth/google/complete', completeForm(['first_name' => 'Daniel 23']))->assertSessionHasErrors('first_name');
    $this->post('/auth/google/complete', completeForm(['last_name' => 'Delos Reyes 23']))->assertSessionHasErrors('last_name');

    expect(User::count())->toBe(0);
});

it('takes only a listed suffix on Complete, so "n/a" never reaches the name', function () {
    googleReturns(googleAccount());
    googleCallbackFrom('register');

    foreach (['n/a', 'NA', 'none', 'asd'] as $notASuffix) {
        $this->post('/auth/google/complete', completeForm(['suffix' => $notASuffix]))->assertSessionHasErrors('suffix');
    }
    expect(User::count())->toBe(0);

    $this->post('/auth/google/complete', completeForm(['suffix' => '']))->assertRedirect('/user/dashboard');
    expect(User::sole()->suffix)->toBeNull()
        ->and(User::sole()->name)->not->toContain('n/a');
});

it('needs the terms ticked and a valid mobile number on Complete', function () {
    googleReturns(googleAccount());
    googleCallbackFrom('register');

    $this->post('/auth/google/complete', completeForm(['accept_terms' => false]))->assertSessionHasErrors('accept_terms');
    $this->post('/auth/google/complete', completeForm(['phone' => '09171234567']))->assertSessionHasErrors('phone');
    $this->post('/auth/google/complete', completeForm(['first_name' => '']))->assertSessionHasErrors('first_name');

    expect(User::count())->toBe(0);
    $this->assertGuest();
});

it('sends Complete back to Login when the Google details are missing or expired', function () {
    $this->get('/auth/google/complete')->assertRedirect('/login')->assertSessionHas('error');
    $this->post('/auth/google/complete', completeForm())->assertRedirect('/login');

    googleReturns(googleAccount());
    googleCallbackFrom('register');
    $this->travel(GoogleAuthController::PENDING_MINUTES + 1)->minutes();

    $this->post('/auth/google/complete', completeForm())->assertRedirect('/login');
    expect(User::count())->toBe(0);
});

it('sends someone with no account from Login straight to Complete, with a warning', function () {
    googleReturns(googleAccount());

    googleCallbackFrom('login')->assertRedirect('/auth/google/complete')->assertSessionHas(GoogleAuthController::NO_ACCOUNT, 'ana.reyes@gmail.com');
    expect(User::count())->toBe(0);

    // Not to Register's password steps: the stepped Complete page, saying why.
    $this->get('/auth/google/complete')->assertInertia(fn (AssertableInertia $page) => $page
        ->component('auth/google-complete')
        ->where('noAccount', true)
        ->where('email', 'ana.reyes@gmail.com')
    );
    $this->post('/auth/google/complete', completeForm())->assertRedirect('/user/dashboard');
    expect(User::sole()->google_id)->toBe('g-1001');
});

it('remembers which page the button was on', function () {
    $this->get('/auth/google/redirect?intent=register');
    expect(session(GoogleAuthController::INTENT))->toBe('register');

    $this->get('/auth/google/redirect?intent=anything-else');
    expect(session(GoogleAuthController::INTENT))->toBe('login');
});

it('creates nothing when Complete is cancelled', function () {
    googleReturns(googleAccount());
    googleCallbackFrom('register');

    $this->delete('/auth/google/complete')->assertRedirect('/login');
    $this->get('/auth/google/complete')->assertRedirect('/login');
    expect(User::count())->toBe(0);
});

it('links an existing customer by email and signs in with no code, even with two-factor on', function () {
    $customer = User::factory()->create(['role' => 'user', 'email' => 'ana.reyes@gmail.com', 'email_verified_at' => null]);
    $customer->forceFill(['two_factor_enabled' => true])->save();
    googleReturns(googleAccount());

    $this->get('/auth/google/callback?code=x')->assertRedirect('/user/dashboard');

    $customer->refresh();
    expect($customer->google_id)->toBe('g-1001')
        ->and($customer->email_verified_at)->not->toBeNull();
    $this->assertAuthenticatedAs($customer);
    expect(User::count())->toBe(1);
});

it('finds a returning Google customer by Google id after an email change', function () {
    $customer = User::factory()->create(['role' => 'customer', 'email' => 'new.address@example.com']);
    $customer->forceFill(['google_id' => 'g-1001'])->save();
    googleReturns(googleAccount());

    $this->get('/auth/google/callback?code=x')->assertRedirect('/user/dashboard');
    $this->assertAuthenticatedAs($customer);
});

it('tells the owner of every Google sign-in, in the bell and by email', function () {
    Mail::fake();
    $this->travelTo('2026-10-30 12:15:00');
    $customer = User::factory()->create(['role' => 'user', 'email' => 'ana.reyes@gmail.com']);
    googleReturns(googleAccount());

    $this->withHeader('User-Agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36')
        ->get('/auth/google/callback?code=x')->assertRedirect('/user/dashboard');

    $alert = Notification::where('user_id', $customer->id)->where('title', 'New sign-in with Google')->sole();
    expect($alert->message)->toContain('Chrome')->toContain('Oct 30, 2026 8:15 PM');
    Mail::assertSent(NotificationMail::class, fn (NotificationMail $m) => $m->hasTo('ana.reyes@gmail.com')
        && $m->notification->is($alert));
});

it('sends no sign-in alert when Google sign-in is refused', function () {
    Mail::fake();
    $customer = User::factory()->create(['role' => 'user', 'email' => 'ana.reyes@gmail.com']);
    $customer->forceFill(['google_id' => 'g-other'])->save();
    googleReturns(googleAccount());

    $this->get('/auth/google/callback?code=x')->assertRedirect('/login');

    expect(Notification::where('user_id', $customer->id)->exists())->toBeFalse();
    Mail::assertNothingSent();
});

it('refuses an email linked to a different Google account', function () {
    $customer = User::factory()->create(['role' => 'user', 'email' => 'ana.reyes@gmail.com']);
    $customer->forceFill(['google_id' => 'g-other'])->save();
    googleReturns(googleAccount());

    $this->get('/auth/google/callback?code=x')->assertRedirect('/login')->assertSessionHas('error');
    $this->assertGuest();
});

it('keeps staff on the password login', function (string $role) {
    $staff = User::factory()->create(['role' => $role, 'email' => 'ana.reyes@gmail.com']);
    googleReturns(googleAccount());

    $this->get('/auth/google/callback?code=x')
        ->assertRedirect('/login')
        ->assertSessionHas('error', "ana.reyes@gmail.com is a staff account. Staff accounts can't use Google sign-in — please log in with your email and password.");
    $this->assertGuest();
    expect($staff->fresh()->google_id)->toBeNull();
})->with(['admin', 'cashier', 'rider', 'supplier']);

it('refuses archived and inactive accounts with the password login\'s messages', function (string $status, string $message) {
    User::factory()->create(['role' => 'user', 'email' => 'ana.reyes@gmail.com', 'status' => $status]);
    googleReturns(googleAccount());

    $this->get('/auth/google/callback?code=x')->assertRedirect('/login')->assertSessionHas('error', $message);
    $this->assertGuest();
})->with([
    ['archived', 'Your account has been archived. Please contact the administrator.'],
    ['inactive', 'Your account is inactive. Please contact the administrator.'],
]);

it('will not make a second account if the email was taken while completing', function () {
    googleReturns(googleAccount());
    googleCallbackFrom('register');
    User::factory()->create(['role' => 'user', 'email' => 'ana.reyes@gmail.com']);

    $this->post('/auth/google/complete', completeForm())->assertRedirect('/login')->assertSessionHas('error');
    expect(User::count())->toBe(1);
    $this->assertGuest();
});

it('never sends the Google id to the page', function () {
    $customer = User::factory()->create(['role' => 'user']);
    $customer->forceFill(['google_id' => 'g-secret'])->save();

    expect($customer->fresh()->toArray())->not->toHaveKey('google_id');
});

it('shows the button on Login and Register and mentions Google in the Privacy Notice', function () {
    // On Login it follows the light / dark theme, beside the theme pill.
    expect(file_get_contents(resource_path('js/pages/auth/login.tsx')))->toContain('<GoogleButton themed />')->toContain('<ThemeToggle variant="pill"');
    expect(file_get_contents(resource_path('js/pages/auth/register.tsx')))->toContain('intent="register"');
    // The "no account yet" warning is on Complete, where that customer is sent.
    expect(file_get_contents(resource_path('js/pages/auth/google-complete.tsx')))->toContain("You don't have an account yet");
    expect(file_get_contents(resource_path('js/components/google-button.tsx')))->toContain('Continue with Google');
    expect(file_get_contents(resource_path('js/components/privacy-notice-content.tsx')))->toContain('If you continue with Google');
});

it('takes the Google sign-up through the same steps as Sign up, without a password', function () {
    $complete = file_get_contents(resource_path('js/pages/auth/google-complete.tsx'));
    $register = file_get_contents(resource_path('js/pages/auth/register.tsx'));

    expect($register)->toContain("const STEPS = ['Your Name', 'Contact', 'Address', 'Password', 'Finish']");
    // Sign up's steps less Password: Google signs this account in.
    expect($complete)
        ->toContain("const STEPS = ['Your Name', 'Contact', 'Address', 'Finish']")
        ->toContain('aria-label="Registration steps"')
        ->toContain("fetch('/register/check-contact'")
        ->toContain('Step {step + 1} of {STEPS.length}');
});
