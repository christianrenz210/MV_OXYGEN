<?php

use App\Models\User;

test('guests are redirected to the login page', function () {
    $this->get('/dashboard')->assertRedirect('/login');
});

test('staff can visit the admin dashboard', function () {
    $this->actingAs(User::factory()->create(['role' => 'admin']));

    $this->get('/dashboard')->assertOk();
});

test('customers are sent to their own dashboard', function () {
    $this->actingAs(User::factory()->create());

    $this->get('/dashboard')->assertRedirect('/user/dashboard');
});