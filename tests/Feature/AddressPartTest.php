<?php

use App\Models\Customer;
use App\Models\User;
use App\Rules\AddressPart;

it('accepts real house numbers, streets and addresses', function (string $value, string $part) {
    expect(AddressPart::problem($value, $part))->toBeNull();
})->with([
    ['12', AddressPart::HOUSE], ['#12', AddressPart::HOUSE], ['Blk 1 Lot 23', AddressPart::HOUSE],
    ['Lot 5-A', AddressPart::HOUSE], ['Phase 2 Blk 4 Lot 7', AddressPart::HOUSE], ['Purok 3', AddressPart::HOUSE],
    ['Rizal Street', AddressPart::STREET], ['Camia-A', AddressPart::STREET], ['Mabini St.', AddressPart::STREET],
    ['Sto. Niño', AddressPart::STREET], ['Brgy Rd', AddressPart::STREET],
    ['5, Mabini St, Pias, General Tinio, Nueva Ecija', AddressPart::LINE],
]);

it('refuses keyboard mashing and stray symbols', function (string $value, string $part) {
    expect(AddressPart::problem($value, $part))->not->toBeNull();
})->with([
    ['wksnsskksa', AddressPart::HOUSE], ['asdfgh', AddressPart::HOUSE], ['sksksk', AddressPart::HOUSE],
    ['qwrtyp', AddressPart::HOUSE], ['aaaa', AddressPart::HOUSE],
    ['wksnsskksa', AddressPart::STREET], ['zxcvb', AddressPart::STREET], ['Rizal <script>', AddressPart::STREET], ['1', AddressPart::STREET],
    ['wksnsskksa Camia-A, Rio Chico, General Tinio, Nueva Ecija', AddressPart::LINE],
]);

it('every barangay passes as an address', function () {
    foreach ((array) config('address.barangays') as $barangay) {
        expect(AddressPart::problem($barangay, AddressPart::LINE))->toBeNull();
    }
});

it('refuses a mashed house no. on Settings and keeps the saved address', function () {
    $customer = Customer::create(['name' => 'Diego Santos', 'contact_number' => '+639171234567',
        'address' => '12 Rizal St, Bago', 'status' => 'active', 'join_date' => now()]);
    $user = User::factory()->create(['role' => 'user', 'name' => 'Diego Santos', 'customer_id' => $customer->id]);

    $this->actingAs($user)->post('/user/settings/profile', [
        'name' => 'Diego Santos', 'barangay' => 'Rio Chico', 'street' => 'Camia-A', 'house_no' => 'wksnsskksa',
    ])->assertSessionHasErrors('house_no');

    expect($customer->fresh()->street)->toBeNull();
});

it('refuses a mashed street at sign-up', function () {
    $this->post('/register', [
        'first_name' => 'Ana', 'last_name' => 'Reyes', 'email' => 'ana.reyes@example.com',
        'password' => 'StrongTest123', 'password_confirmation' => 'StrongTest123', 'accept_terms' => true,
        'barangay' => 'Rio Chico', 'street' => 'wksnsskksa',
    ])->assertSessionHasErrors('street');
});
