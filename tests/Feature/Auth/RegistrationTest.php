<?php

use App\Mail\OtpVerificationMail;
use App\Models\Customer;
use App\Models\User;
use App\Services\PendingRegistration;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;

beforeEach(fn () => Mail::fake());

test('registration screen can be rendered', function () {
    $response = $this->get('/register');

    $response->assertStatus(200);
});

/** Register, then enter the emailed code: the way an account is made. */
function registerAndVerify(array $form): \Illuminate\Testing\TestResponse
{
    test()->post('/register', $form)->assertRedirect('/email-verification-otp');

    return test()->post('/otp/verify', ['otp' => session(PendingRegistration::SESSION . '.otp')]);
}

test('new users can register', function () {
    $response = $this->post('/register', [
        'first_name' => 'Test',
        'last_name' => 'User',
        'email' => 'test@example.com',
        'password' => 'password1',
        'password_confirmation' => 'password1',
        'barangay' => 'Bago',
        'street' => 'Rizal St',
    ]);

    // Nothing is created yet: the account waits for the emailed code.
    $response->assertRedirect('/email-verification-otp');
    $this->assertGuest();
    expect(User::where('email', 'test@example.com')->exists())->toBeFalse();
    Mail::assertSent(OtpVerificationMail::class, fn ($mail) => $mail->hasTo('test@example.com'));

    $this->get('/email-verification-otp')->assertInertia(fn ($page) => $page
        ->component('auth/email-verification-otp')
        ->where('registering', true)
        ->where('email', 'test@example.com')
    );

    // The right code creates the account, verified, and signs it in.
    $this->post('/otp/verify', ['otp' => session(PendingRegistration::SESSION . '.otp')])
        ->assertRedirect('/user/dashboard');

    $user = User::where('email', 'test@example.com')->sole();
    expect($user->hasVerifiedEmail())->toBeTrue();
    expect(Hash::check('password1', $user->password))->toBeTrue();
    $this->assertAuthenticatedAs($user);
    expect(session(PendingRegistration::SESSION))->toBeNull();
    // The first page greets the new account by name.
    expect(session('welcome'))->toBe(['new' => true, 'name' => 'Test User']);
});

test('a wrong code creates nothing', function () {
    $this->post('/register', [
        'first_name' => 'Test', 'last_name' => 'User', 'email' => 'wrong@example.com',
        'password' => 'password1', 'password_confirmation' => 'password1',
        'barangay' => 'Bago', 'street' => 'Rizal St',
    ]);
    $code = session(PendingRegistration::SESSION . '.otp');

    $this->post('/otp/verify', ['otp' => $code === '000000' ? '111111' : '000000'])->assertSessionHasErrors('otp');

    $this->assertGuest();
    expect(User::where('email', 'wrong@example.com')->exists())->toBeFalse();
    expect(Customer::count())->toBe(0);
});

test('when the code cannot be sent, nothing is created and the form says so', function () {
    Mail::shouldReceive('to')->andThrow(new RuntimeException('SMTP down'));

    $this->from('/register')->post('/register', [
        'first_name' => 'Test', 'last_name' => 'User', 'email' => 'nomail@example.com',
        'password' => 'password1', 'password_confirmation' => 'password1',
        'barangay' => 'Bago', 'street' => 'Rizal St',
    ])->assertRedirect('/register')->assertSessionHasErrors('email');

    expect(User::where('email', 'nomail@example.com')->exists())->toBeFalse();
    expect(session(PendingRegistration::SESSION))->toBeNull();
});

test('an older sign-up that was never verified can be finished by registering again', function () {
    // Made the old way: the account first, then a code that was never entered.
    $old = User::factory()->create([
        'email' => 'stuck@example.com', 'name' => 'Old Name', 'first_name' => 'Old', 'last_name' => 'Name',
        'role' => 'user', 'email_verified_at' => null, 'phone' => '+639171234500',
    ]);
    Customer::create([
        'first_name' => 'Old', 'last_name' => 'Name', 'contact_number' => '+639171234500',
        'barangay' => 'Pias', 'street' => 'Old St', 'status' => 'active', 'total_rentals' => 0, 'join_date' => now(),
    ]);

    $this->postJson('/register/check-contact', ['email' => 'stuck@example.com', 'phone' => '+639171234500'])
        ->assertExactJson(['email' => null, 'phone' => null]);

    registerAndVerify([
        'first_name' => 'Arky', 'last_name' => 'Takashi', 'email' => 'stuck@example.com', 'phone' => '+639171234500',
        'password' => 'newpass12', 'password_confirmation' => 'newpass12',
        'barangay' => 'Bago', 'street' => 'Rizal St',
    ])->assertRedirect('/user/dashboard');

    $user = User::where('email', 'stuck@example.com')->sole();
    expect($user->id)->toBe($old->id)
        ->and($user->name)->toBe('Arky Takashi')
        ->and($user->hasVerifiedEmail())->toBeTrue()
        ->and(Hash::check('newpass12', $user->password))->toBeTrue();
    // Its customer record followed the new name; an address it had is kept.
    $customer = Customer::sole();
    expect($customer->name)->toBe('Arky Takashi')->and($customer->street)->toBe('Old St');
    $this->assertAuthenticatedAs($user);
});

test('a verified account is still refused as already registered', function () {
    User::factory()->create(['email' => 'done@example.com', 'email_verified_at' => now()]);

    $this->post('/register', [
        'first_name' => 'Test', 'last_name' => 'User', 'email' => 'done@example.com',
        'password' => 'password1', 'password_confirmation' => 'password1',
        'barangay' => 'Bago', 'street' => 'Rizal St',
    ])->assertSessionHasErrors(['email' => 'This email address is already registered.']);
});

test('the assembled name is stored alongside the parts', function () {
    registerAndVerify([
        'first_name' => 'Juan',
        'middle_name' => 'Santos',
        'last_name' => 'Dela Cruz',
        'suffix' => 'Jr.',
        'email' => 'juan@example.com',
        'password' => 'password1',
        'password_confirmation' => 'password1',
        'barangay' => 'Bago',
        'street' => 'Rizal St',
    ]);

    $user = User::where('email', 'juan@example.com')->first();

    expect($user->first_name)->toBe('Juan');
    expect($user->middle_name)->toBe('Santos');
    expect($user->last_name)->toBe('Dela Cruz');
    expect($user->suffix)->toBe('Jr.');

    // Customers are matched to their user account by this exact string.
    expect($user->name)->toBe('Juan Santos Dela Cruz Jr.');
});

test('first name and last name are required', function () {
    $response = $this->post('/register', [
        'email' => 'nameless@example.com',
        'password' => 'password1',
        'password_confirmation' => 'password1',
        'barangay' => 'Bago',
        'street' => 'Rizal St',
    ]);

    $response->assertSessionHasErrors(['first_name', 'last_name']);
    expect(User::where('email', 'nameless@example.com')->exists())->toBeFalse();
});

test('the password rules the form advertises are enforced', function () {
    // Letters only, no digit.
    $this->post('/register', [
        'first_name' => 'Test',
        'last_name' => 'User',
        'email' => 'weak@example.com',
        'password' => 'passwordd',
        'password_confirmation' => 'passwordd',
        'barangay' => 'Bago',
        'street' => 'Rizal St',
    ])->assertSessionHasErrors('password');

    // Under eight characters.
    $this->post('/register', [
        'first_name' => 'Test',
        'last_name' => 'User',
        'email' => 'short@example.com',
        'password' => 'pass1',
        'password_confirmation' => 'pass1',
        'barangay' => 'Bago',
        'street' => 'Rizal St',
    ])->assertSessionHasErrors('password');

    // Spaces are rejected, which is what the field says.
    $this->post('/register', [
        'first_name' => 'Test',
        'last_name' => 'User',
        'email' => 'spaced@example.com',
        'password' => 'pass word1',
        'password_confirmation' => 'pass word1',
        'barangay' => 'Bago',
        'street' => 'Rizal St',
    ])->assertSessionHasErrors('password');

    expect(User::whereIn('email', ['weak@example.com', 'short@example.com', 'spaced@example.com'])->count())
        ->toBe(0);
});

test('the sign-up address becomes the saved delivery address', function () {
    registerAndVerify([
        'first_name' => 'Maria',
        'last_name' => 'Reyes',
        'email' => 'maria@example.com',
        'phone' => '+639171234568',
        'password' => 'password1',
        'password_confirmation' => 'password1',
        'barangay' => 'Pias',
        'street' => 'Mabini St',
        'house_no' => 'Blk 2 Lot 5',
    ])->assertRedirect('/user/dashboard');

    $customer = Customer::where('name', 'Maria Reyes')->sole();
    expect($customer->barangay)->toBe('Pias');
    expect($customer->street)->toBe('Mabini St');
    expect($customer->house_no)->toBe('Blk 2 Lot 5');
    expect($customer->municipality)->toBe('General Tinio');
    expect($customer->account_source)->toBe('online');
    expect($customer->contact_number)->toBe('+639171234568');

    // The rental form starts on this address.
    $user = User::where('email', 'maria@example.com')->sole();
    $this->actingAs($user)->get('/user/rentals/create')->assertInertia(fn ($page) => $page
        ->where('profile.saved_address', 'Blk 2 Lot 5, Mabini St, Pias, General Tinio, Nueva Ecija')
    );
});

test('a barangay and street are required, and only a listed barangay', function () {
    $base = [
        'first_name' => 'No', 'last_name' => 'Address', 'email' => 'noaddr@example.com',
        'password' => 'password1', 'password_confirmation' => 'password1',
    ];

    $this->post('/register', $base)->assertSessionHasErrors(['barangay', 'street']);
    $this->post('/register', $base + ['barangay' => 'Manila', 'street' => 'Taft Ave'])->assertSessionHasErrors('barangay');

    expect(User::where('email', 'noaddr@example.com')->exists())->toBeFalse();
});

test('streets already saved in a barangay are suggested, names never', function () {
    Customer::create([
        'name' => 'Ana Cruz', 'contact_number' => '+639171111111', 'street' => 'Luna St', 'barangay' => 'Bago',
        'status' => 'active', 'total_rentals' => 0, 'join_date' => now(),
    ]);

    $this->get('/register')->assertInertia(fn ($page) => $page
        ->where('streetSuggestions.Bago', ['Luna St'])
        ->where('streetSuggestions.Pias', [])
        ->has('barangays', 13)
    );
});

test('a phone number already on another account is refused', function () {
    User::factory()->create(['phone' => '+639171234567']);

    $this->post('/register', [
        'first_name' => 'Second', 'last_name' => 'Person', 'email' => 'second@example.com',
        'phone' => '+639171234567',
        'password' => 'password1', 'password_confirmation' => 'password1',
        'barangay' => 'Bago', 'street' => 'Rizal St',
    ])->assertSessionHasErrors(['phone' => 'This phone number is already used by another account.']);

    expect(User::where('email', 'second@example.com')->exists())->toBeFalse();
});

test('the contact step can ask whether the email or number is taken', function () {
    User::factory()->create(['email' => 'taken@example.com', 'phone' => '+639171234567']);

    $this->postJson('/register/check-contact', ['email' => 'TAKEN@example.com', 'phone' => '+639171234567'])
        ->assertOk()
        ->assertJson([
            'email' => 'This email address is already registered.',
            'phone' => 'This phone number is already used by another account.',
        ]);

    $this->postJson('/register/check-contact', ['email' => 'free@example.com', 'phone' => '+639999999999'])
        ->assertOk()
        ->assertExactJson(['email' => null, 'phone' => null]);
});
