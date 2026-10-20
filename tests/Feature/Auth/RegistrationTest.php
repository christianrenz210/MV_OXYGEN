<?php

use App\Models\Customer;
use App\Models\User;

test('registration screen can be rendered', function () {
    $response = $this->get('/register');

    $response->assertStatus(200);
});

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

    $response->assertStatus(200);

    // Registration does not sign anyone in: the account is unusable until the
    // emailed code is entered, so the response is the verification screen.
    $this->assertGuest();

    $user = User::where('email', 'test@example.com')->first();
    expect($user)->not->toBeNull();
    expect($user->hasVerifiedEmail())->toBeFalse();
});

test('the assembled name is stored alongside the parts', function () {
    $this->post('/register', [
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
    $this->post('/register', [
        'first_name' => 'Maria',
        'last_name' => 'Reyes',
        'email' => 'maria@example.com',
        'phone' => '+639171234568',
        'password' => 'password1',
        'password_confirmation' => 'password1',
        'barangay' => 'Pias',
        'street' => 'Mabini St',
        'house_no' => 'Blk 2 Lot 5',
    ])->assertOk();

    $customer = Customer::where('name', 'Maria Reyes')->sole();
    expect($customer->barangay)->toBe('Pias');
    expect($customer->street)->toBe('Mabini St');
    expect($customer->house_no)->toBe('Blk 2 Lot 5');
    expect($customer->municipality)->toBe('General Tinio');
    expect($customer->account_source)->toBe('online');
    expect($customer->contact_number)->toBe('+639171234568');

    // Once verified, the rental form starts on this address.
    $user = User::where('email', 'maria@example.com')->sole();
    $user->forceFill(['email_verified_at' => now()])->save();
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
