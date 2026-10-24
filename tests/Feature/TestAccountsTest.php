<?php

use App\Http\Controllers\TwoFactorSettingsController;
use App\Models\Customer;
use App\Models\User;
use App\Services\TwoFactor;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;

beforeEach(function () {
    Mail::fake();
    config(['two_factor.admin_code_email' => 'owner@example.com']);
    $this->credentialsPath = storage_path('framework/testing/test-accounts-' . Str::uuid() . '.json');
});

afterEach(function () {
    File::delete($this->credentialsPath);
});

it('creates four separate verified accounts with the requested test password and a linked customer', function () {
    $realAdmin = User::factory()->create(['role' => 'admin']);
    $originalAdmin = $realAdmin->fresh()->getAttributes();

    $this->artisan('test-accounts:create', ['--credentials' => $this->credentialsPath])->assertSuccessful();
    $credentials = json_decode(File::get($this->credentialsPath), true);

    expect($credentials)->toHaveCount(4)
        ->and(array_unique(array_column($credentials, 'password')))->toBe(['password123'])
        ->and(User::where('is_test_account', true)->count())->toBe(4)
        ->and($realAdmin->fresh()->getAttributes())->toBe($originalAdmin)
        ->and(app(TwoFactor::class)->requiredFor($realAdmin->fresh()))->toBeTrue();

    foreach ($credentials as $account) {
        $user = User::where('email', $account['email'])->firstOrFail();
        expect($user->role)->toBe($account['role'])
            ->and($user->hasVerifiedEmail())->toBeTrue()
            ->and(Hash::check($account['password'], $user->password))->toBeTrue();
    }

    $customerUser = User::where('email', 'test.user@mvoxygen.test')->firstOrFail();
    expect($customerUser->customer)->not->toBeNull()
        ->and($customerUser->customer->account_source)->toBe(Customer::SOURCE_ONLINE);
    Mail::assertNothingSent();
});

it('allows every provisioned test role to log in without OTP', function (string $role) {
    $this->artisan('test-accounts:create', ['--credentials' => $this->credentialsPath])->assertSuccessful();
    $credentials = collect(json_decode(File::get($this->credentialsPath), true))->firstWhere('role', $role);
    $user = User::where('email', $credentials['email'])->firstOrFail();

    $this->post('/login', ['email' => $credentials['email'], 'password' => $credentials['password']])
        ->assertRedirect(route($user->getDashboardRoute()));
    $this->assertAuthenticatedAs($user);
    Mail::assertNothingSent();
    expect(TwoFactorSettingsController::security($user)['twoFactorEnabled'])->toBeFalse();
})->with(['user', 'cashier', 'rider', 'admin']);

it('rolls back provisioning if an email belongs to an existing account', function () {
    $existing = User::factory()->create(['email' => 'test.admin@mvoxygen.test', 'role' => 'admin']);
    $original = $existing->fresh()->getAttributes();

    $this->artisan('test-accounts:create', ['--credentials' => $this->credentialsPath])->assertFailed();

    expect(User::count())->toBe(1)
        ->and(Customer::count())->toBe(0)
        ->and($existing->fresh()->getAttributes())->toBe($original)
        ->and(File::exists($this->credentialsPath))->toBeFalse();
});

it('does not overwrite an existing credentials file', function () {
    File::ensureDirectoryExists(dirname($this->credentialsPath));
    File::put($this->credentialsPath, 'existing credentials');
    $this->artisan('test-accounts:create', ['--credentials' => $this->credentialsPath])->assertFailed();
    expect(File::get($this->credentialsPath))->toBe('existing credentials')
        ->and(User::count())->toBe(0);
});

it('does not grant the exemption by a test email or public registration input', function () {
    $this->post('/register', [
        'first_name' => 'Test', 'last_name' => 'User',
        'email' => 'test.user@mvoxygen.test',
        'password' => 'StrongTest123!', 'password_confirmation' => 'StrongTest123!',
        'is_test_account' => true, 'two_factor_enabled' => false,
        'barangay' => 'Bago', 'street' => 'Rizal St',
    ])->assertRedirect('/email-verification-otp');
    $this->post('/otp/verify', ['otp' => session(\App\Services\PendingRegistration::SESSION . '.otp')]);

    $user = User::where('email', 'test.user@mvoxygen.test')->firstOrFail();
    expect($user->is_test_account)->toBeFalse()
        ->and(app(TwoFactor::class)->requiredFor($user))->toBeTrue()
        ->and($user->isFillable('is_test_account'))->toBeFalse();
});

it('still rejects a wrong test-account password', function () {
    $this->artisan('test-accounts:create', ['--credentials' => $this->credentialsPath])->assertSuccessful();
    $this->post('/login', ['email' => 'test.admin@mvoxygen.test', 'password' => 'wrong-password'])
        ->assertSessionHasErrors('email');
    $this->assertGuest();
});
