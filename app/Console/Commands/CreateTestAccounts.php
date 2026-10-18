<?php

namespace App\Console\Commands;

use App\Models\Customer;
use App\Models\User;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\File;
use RuntimeException;
use Throwable;

class CreateTestAccounts extends Command
{
    protected $signature = 'test-accounts:create {--credentials= : Local JSON file for the generated passwords}';

    protected $description = 'Create four separate, verified test accounts with an explicit OTP exemption';

    public function handle(): int
    {
        $path = $this->option('credentials') ?: storage_path('app/private/test-account-credentials.json');
        File::ensureDirectoryExists(dirname($path));

        // Never overwrite existing credentials or reset an existing account.
        $file = @fopen($path, 'x');
        if ($file === false) {
            $this->error('Cannot create credentials file. Choose a new writable file path.');

            return self::FAILURE;
        }
        @chmod($path, 0600);

        try {
            DB::transaction(function () use ($file) {
                $accounts = [];
                foreach (['user' => 'User', 'cashier' => 'Cashier', 'rider' => 'Rider', 'admin' => 'Admin'] as $role => $label) {
                    $email = "test.{$role}@mvoxygen.test";
                    if (User::where('email', $email)->exists()) {
                        throw new RuntimeException("{$email} already exists. No accounts were changed.");
                    }

                    // These accounts are explicitly provisioned for testing;
                    // all four share the simple test-only password requested.
                    $password = 'password123';
                    $user = new User;
                    $user->forceFill([
                        'name' => "Test {$label}",
                        'first_name' => 'Test',
                        'last_name' => $label,
                        'email' => $email,
                        'password' => Hash::make($password),
                        'role' => $role,
                        'status' => 'active',
                        'is_active' => true,
                        'email_verified_at' => now(),
                        'two_factor_enabled' => false,
                        'is_test_account' => true,
                    ])->save();

                    if ($role === 'user') {
                        $customer = Customer::create([
                            'name' => $user->name,
                            'first_name' => 'Test',
                            'last_name' => $label,
                            'account_source' => Customer::SOURCE_ONLINE,
                            'contact_number' => '',
                            'address' => 'Test account - update the address before requesting delivery',
                            'status' => 'active',
                            'total_rentals' => 0,
                            'join_date' => now()->toDateString(),
                        ]);
                        $user->forceFill(['customer_id' => $customer->id])->save();
                    }

                    $accounts[] = ['role' => $role, 'email' => $email, 'password' => $password];
                }

                $json = json_encode($accounts, JSON_PRETTY_PRINT | JSON_THROW_ON_ERROR) . PHP_EOL;
                if (fwrite($file, $json) !== strlen($json) || ! fflush($file)) {
                    throw new RuntimeException('Could not save the credentials. No accounts were created.');
                }
            });
        } catch (Throwable $exception) {
            fclose($file);
            File::delete($path);
            $this->error($exception->getMessage());

            return self::FAILURE;
        }

        fclose($file);
        $this->info('Created test user, cashier, rider, and admin accounts. Existing accounts were not changed.');
        $this->line("Credentials saved to: {$path}");

        return self::SUCCESS;
    }
}
