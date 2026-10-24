<?php

namespace App\Services;

use App\Http\Controllers\Auth\RegisteredUserController;
use App\Models\Customer;
use App\Models\User;
use Illuminate\Auth\Events\Registered;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

/**
 * A sign-up waiting for its emailed code.
 *
 * Register used to create the account first and send the code after, so a
 * failure in between (or a code that never came) left an account nobody
 * could finish: registering again said "already registered" and logging in
 * did not work either. Now the form is kept in the session and the account
 * and its customer record are created only once the code is entered.
 *
 * An older account that was created that way but never verified can be
 * finished the same way: whoever enters the code sent to its address owns
 * the address, so their new details replace the old.
 */
class PendingRegistration
{
    public const SESSION = 'pending_registration';

    /** How long a started sign-up waits for its code before it must start over. */
    public const LIFETIME_MINUTES = 60;

    /** A customer account created by sign-up whose email was never verified. */
    public static function unfinishedAccount(string $email): ?User
    {
        return User::where('email', strtolower(trim($email)))
            ->whereNull('email_verified_at')
            ->whereNull('google_id')
            ->where('role', 'user')
            ->where('is_test_account', false)
            ->first();
    }

    /** Keep the validated form and return the code to email. */
    public function start(array $validated, ?User $existing = null): string
    {
        session([self::SESSION => [
            'data' => Arr::except($validated, ['password', 'password_confirmation', 'recaptcha_token']),
            'password' => Hash::make($validated['password']),
            'existing_user_id' => $existing?->id,
            'expires_at' => now()->addMinutes(self::LIFETIME_MINUTES)->getTimestamp(),
        ]]);

        return $this->newCode();
    }

    /** @return array<string, mixed>|null */
    public function current(): ?array
    {
        $pending = session(self::SESSION);

        if (! is_array($pending) || ($pending['expires_at'] ?? 0) < now()->getTimestamp()) {
            session()->forget(self::SESSION);

            return null;
        }

        return $pending;
    }

    public function email(): ?string
    {
        return $this->current()['data']['email'] ?? null;
    }

    /** A fresh code for the waiting sign-up; the previous one stops working. */
    public function newCode(): string
    {
        $otp = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);

        session([
            self::SESSION . '.otp' => $otp,
            self::SESSION . '.otp_expires_at' => now()->addMinutes((int) config('otp.expiry_minutes', 15))->getTimestamp(),
        ]);

        return $otp;
    }

    public function codeMatches(string $otp): bool
    {
        $pending = $this->current();

        return $pending
            && isset($pending['otp'])
            && ($pending['otp_expires_at'] ?? 0) >= now()->getTimestamp()
            && hash_equals((string) $pending['otp'], $otp);
    }

    public function cancel(): void
    {
        session()->forget(self::SESSION);
    }

    /**
     * The code was right: create the account (or finish the unverified one)
     * with its customer record, verified, in one step.
     */
    public function complete(): User
    {
        $pending = $this->current();
        abort_unless($pending, 419);

        $data = $pending['data'];
        $parts = [
            'first_name' => $data['first_name'],
            'middle_name' => $data['middle_name'] ?? null,
            'last_name' => $data['last_name'],
            'suffix' => $data['suffix'] ?? null,
        ];
        $name = collect($parts)->filter(fn ($part) => filled($part))->map(fn ($part) => trim($part))->implode(' ');

        $user = DB::transaction(function () use ($pending, $data, $parts, $name) {
            $existing = $pending['existing_user_id']
                ? User::whereKey($pending['existing_user_id'])->whereNull('email_verified_at')->first()
                : null;

            // Taken while the code was on its way (a Google sign-up in another tab).
            $taken = User::where('email', $data['email'])->when($existing, fn ($q) => $q->whereKeyNot($existing->id))->exists();
            if ($taken || ($pending['existing_user_id'] && ! $existing)) {
                throw ValidationException::withMessages(['otp' => 'This email has just been registered another way. Please log in instead.']);
            }

            $attributes = $parts + ['name' => $name, 'phone' => $data['phone'] ?? null];

            if ($existing) {
                // Customers are matched to their account by name: rename its
                // customer record with it, so earlier requests stay attached.
                $customer = $existing->name !== $name ? Customer::where('name', $existing->name)->first() : null;
                $customer?->update($parts);

                $user = $existing;
                $user->fill($attributes);
            } else {
                $user = new User($attributes + ['email' => $data['email'], 'role' => 'user']);
            }

            $user->forceFill([
                'password' => $pending['password'],
                'email_verified_at' => now(),
                'last_login_at' => now(),
            ])->save();

            RegisteredUserController::saveDefaultAddress($user, $data);

            return $user;
        });

        if (! $pending['existing_user_id']) {
            event(new Registered($user));
        }
        $this->cancel();

        return $user;
    }
}
