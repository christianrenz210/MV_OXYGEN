<?php

require_once __DIR__ . '/vendor/autoload.php';

$app = require_once __DIR__ . '/bootstrap/app.php';

$kernel = $app->make(Illuminate\Contracts\Console\Kernel::class);

$kernel->bootstrap();

use Illuminate\Support\Facades\Hash;

$email = $argv[1] ?? 'rider@mvoxygen.com';
$password = $argv[2] ?? 'rider123';

$existing = App\Models\User::where('email', $email)->first();
if ($existing) {
    echo 'A user with email ' . $email . ' already exists.' . PHP_EOL;
    echo 'Login: ' . $email . ' / ' . $password . PHP_EOL;
    exit(1);
}

$rider = App\Models\User::create([
    'name' => 'Delivery Rider',
    'email' => $email,
    'password' => Hash::make($password),
    'phone' => '0999 000 0000',
    'role' => 'rider',
]);

$rider->email_verified_at = now();
$rider->is_active = true;
$rider->status = 'active';
$rider->save();

echo 'Created delivery rider user:' . PHP_EOL;
echo 'Name: ' . $rider->name . PHP_EOL;
echo 'Email: ' . $email . PHP_EOL;
echo 'Password: ' . $password . PHP_EOL;
echo 'Role: ' . $rider->role . PHP_EOL;
echo 'Dashboard route: ' . $rider->getDashboardRoute() . PHP_EOL;
