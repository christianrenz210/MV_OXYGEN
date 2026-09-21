<?php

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
    ])->assertSessionHasErrors('password');

    // Under eight characters.
    $this->post('/register', [
        'first_name' => 'Test',
        'last_name' => 'User',
        'email' => 'short@example.com',
        'password' => 'pass1',
        'password_confirmation' => 'pass1',
    ])->assertSessionHasErrors('password');

    // Spaces are rejected, which is what the field says.
    $this->post('/register', [
        'first_name' => 'Test',
        'last_name' => 'User',
        'email' => 'spaced@example.com',
        'password' => 'pass word1',
        'password_confirmation' => 'pass word1',
    ])->assertSessionHasErrors('password');

    expect(User::whereIn('email', ['weak@example.com', 'short@example.com', 'spaced@example.com'])->count())
        ->toBe(0);
});
