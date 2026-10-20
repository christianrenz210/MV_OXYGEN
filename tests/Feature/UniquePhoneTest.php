<?php

use App\Models\Customer;
use App\Models\User;
use Illuminate\Database\QueryException;

/**
 * A phone number belongs to one account, like an email does — checked by
 * every form that sets one, and held by a unique index underneath them.
 */

it('lets a customer change their number in Settings, and keeps it on their customer record', function () {
    $user = User::factory()->create(['role' => 'user', 'name' => 'Lia Santos', 'phone' => '+639171111111', 'email_verified_at' => now()]);
    $customer = Customer::create([
        'name' => 'Lia Santos', 'contact_number' => '+639171111111', 'status' => 'active',
        'total_rentals' => 0, 'join_date' => now(), 'address' => 'Bago',
    ]);

    $this->actingAs($user)->post('/user/settings/profile', ['name' => 'Lia Santos', 'contact_number' => '+639172222222'])
        ->assertRedirect();

    expect($user->fresh()->phone)->toBe('+639172222222');
    expect($customer->fresh()->contact_number)->toBe('+639172222222');
});

it('keeps the number when Settings sends it blank', function () {
    $user = User::factory()->create(['role' => 'user', 'phone' => '+639171111111', 'email_verified_at' => now()]);

    $this->actingAs($user)->post('/user/settings/profile', ['name' => $user->name, 'contact_number' => '']);

    expect($user->fresh()->phone)->toBe('+639171111111');
});

it('refuses a number another account holds, in Settings and the admin profile', function () {
    User::factory()->create(['phone' => '+639173333333']);
    $customer = User::factory()->create(['role' => 'user', 'phone' => '+639171111111', 'email_verified_at' => now()]);
    $admin = User::factory()->create(['role' => 'admin', 'phone' => '+639174444444']);

    $this->actingAs($customer)->post('/user/settings/profile', ['name' => $customer->name, 'contact_number' => '+639173333333'])
        ->assertSessionHasErrors(['contact_number' => 'This phone number is already used by another account.']);
    expect($customer->fresh()->phone)->toBe('+639171111111');

    $this->actingAs($admin)->post('/admin/settings/profile', ['name' => $admin->name, 'email' => $admin->email, 'phone' => '+639173333333'])
        ->assertSessionHasErrors('phone');

    // Saving your own number again is fine.
    $this->actingAs($admin)->post('/admin/settings/profile', ['name' => $admin->name, 'email' => $admin->email, 'phone' => '+639174444444'])
        ->assertSessionHasNoErrors();
});

it('refuses an online customer added by staff with a number already in use', function () {
    User::factory()->create(['phone' => '+639173333333']);
    $admin = User::factory()->create(['role' => 'admin']);

    $this->actingAs($admin)->post('/customer', [
        'account_source' => 'online',
        'first_name' => 'New', 'last_name' => 'Person', 'email' => 'new.person@example.com',
        'password' => 'password1', 'password_confirmation' => 'password1',
        'contact_number' => '+639173333333', 'municipality' => 'General Tinio',
    ])->assertSessionHasErrors('contact_number');

    expect(User::where('email', 'new.person@example.com')->exists())->toBeFalse();
});

it('is held by the database too, so no code path can slip a duplicate in', function () {
    User::factory()->create(['phone' => '+639175555555']);

    expect(fn () => User::factory()->create(['phone' => '+639175555555']))->toThrow(QueryException::class);

    // No number at all is not a number: any count of accounts may have none.
    User::factory()->count(2)->create(['phone' => null]);
    expect(User::whereNull('phone')->count())->toBe(2);
});
