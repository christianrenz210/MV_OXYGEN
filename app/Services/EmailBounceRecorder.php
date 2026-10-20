<?php

namespace App\Services;

use App\Models\Customer;
use App\Models\EmailBounce;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

/**
 * What happens when a mail provider reports an address as undeliverable,
 * whichever provider it was (SendGrid or Brevo webhooks).
 *
 * The address is recorded, and an account still waiting on its verification
 * code is removed so its email and phone number are free for whoever really
 * owns them. The verification screen polls for this and says so at once.
 */
class EmailBounceRecorder
{
    public function record(string $email, string $event, ?string $reason = null): void
    {
        $email = strtolower(trim($email));
        if ($email === '') {
            return;
        }

        DB::transaction(function () use ($email, $event, $reason) {
            // Only an account that never proved it owns the address. A verified
            // customer whose mailbox later fills up or closes keeps their account.
            $pending = User::where('email', $email)
                ->whereNull('email_verified_at')
                ->where('role', 'user')
                ->where('is_test_account', false)
                ->first();

            EmailBounce::create([
                'email' => $email,
                'event' => mb_substr($event, 0, 32),
                'reason' => $reason !== null ? mb_substr($reason, 0, 1000) : null,
                'user_id' => $pending?->id,
            ]);

            if ($pending) {
                $this->cancelSignUp($pending);
            }
        });
    }

    /**
     * Remove the never-verified account and the customer record sign-up made
     * for it. A customer record with any rental history is a business record
     * and is left alone.
     */
    private function cancelSignUp(User $user): void
    {
        $customer = Customer::where('name', $user->name)
            ->where('account_source', Customer::SOURCE_ONLINE)
            ->where('created_at', '>=', $user->created_at->copy()->subMinutes(5))
            ->first();

        if ($customer && $customer->rentalRequests()->doesntExist()) {
            $customer->delete();
        }

        Log::info('Sign-up cancelled: verification email bounced', ['user_id' => $user->id]);

        $user->delete();
    }
}
