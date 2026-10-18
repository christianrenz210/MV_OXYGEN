<?php

namespace App\Services;

use App\Mail\OtpVerificationMail;
use App\Models\LoginCodeRequest;
use App\Models\Notification;
use App\Models\TrustedDevice;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Cookie;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;

/**
 * Two-factor login: who needs a code, where it goes, and trusted devices.
 *
 * Customers have a switch (default ON). The admin always needs a code, sent
 * to ADMIN_2FA_EMAIL because the admin account's own address cannot receive
 * mail. Cashier, rider and supplier sign in with a password alone.
 * Console-provisioned test accounts also use passwords only, including admin.
 *
 * The code goes to email and, when the account is signed in elsewhere, to
 * those devices too (a pop-up with "Not me"), as Facebook does.
 */
class TwoFactor
{
    public function requiredFor(User $user): bool
    {
        if ($user->is_test_account) {
            return false;
        }

        if ($user->isAdmin()) {
            if (! $this->adminCodeEmail()) {
                // Sending the code to an address that cannot receive it would
                // lock the admin out of the site. Let them in and say so.
                Log::warning('Admin signed in without a login code: ADMIN_2FA_EMAIL is not set.', ['user_id' => $user->id]);

                return false;
            }

            return true;
        }

        if (app(LoginAlerts::class)->appliesTo($user)) {
            return (bool) $user->two_factor_enabled;
        }

        return false;
    }

    /** The customer's own email; for the admin, the separate code inbox. */
    public function codeRecipient(User $user): string
    {
        return $user->isAdmin() ? (string) $this->adminCodeEmail() : $user->email;
    }

    /**
     * Send a fresh code: to email, and to the account's other signed-in
     * devices if there are any. Returns who it was sent to.
     *
     * @return array{email: string, devices: bool, sent: bool, resend_available_at: int}
     */
    public function sendCode(User $user, Request $request): array
    {
        $recipient = $this->codeRecipient($user);
        $cooldown = max(1, (int) config('otp.resend_cooldown_seconds', 60));
        $cooldownKey = "login_otp_resend_{$user->id}";
        $resendAt = now()->getTimestamp() + $cooldown;

        // Atomically reserve the send, including the initial login request.
        // Refreshing or signing in again must not bypass the resend cooldown.
        if (! Cache::add($cooldownKey, $resendAt, $cooldown)) {
            return [
                'email' => $recipient,
                'devices' => false,
                'sent' => false,
                'resend_available_at' => (int) Cache::get($cooldownKey, $resendAt),
            ];
        }

        $minutes = (int) config('two_factor.code_minutes', 10);
        $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);

        Cache::put("login_otp_{$user->id}", $code, $minutes * 60);

        try {
            Mail::to($recipient)->send(new OtpVerificationMail($code, $user));
        } catch (\Throwable $e) {
            Log::error('Login code email failed: ' . $e->getMessage(), ['user_id' => $user->id]);
        }

        // A resend replaces the code, so the old one stops being shown.
        LoginCodeRequest::where('user_id', $user->id)
            ->where('status', LoginCodeRequest::STATUS_PENDING)
            ->update(['status' => LoginCodeRequest::STATUS_REPLACED]);

        $devices = LoginAlerts::hasOtherLiveSession($user, $request->session()->getId());

        if ($devices) {
            LoginCodeRequest::create([
                'user_id' => $user->id,
                'code_encrypted' => Crypt::encryptString($code),
                'session_id' => $request->session()->getId(),
                'ip_address' => $request->ip(),
                'user_agent' => Str::limit((string) $request->userAgent(), 1000, ''),
                'status' => LoginCodeRequest::STATUS_PENDING,
                'expires_at' => now()->addMinutes($minutes),
            ]);

            // The bell keeps a record; the code itself is only in the pop-up.
            Notification::create([
                'user_id' => $user->id,
                'type' => 'warning',
                'title' => 'Someone is signing in to your account',
                'message' => LoginAlerts::deviceLabel($request->userAgent())
                    . ($request->ip() ? " ({$request->ip()})" : '')
                    . ' asked for a login code. If it was not you, press "Not me" on the pop-up.',
                'read' => false,
            ]);
        }

        return ['email' => $recipient, 'devices' => $devices, 'sent' => true, 'resend_available_at' => $resendAt];
    }

    /** The code waiting on another device that this device should show. */
    public function pendingCodeFor(User $user, string $sessionId): ?LoginCodeRequest
    {
        return LoginCodeRequest::where('user_id', $user->id)
            ->where('status', LoginCodeRequest::STATUS_PENDING)
            ->where('session_id', '!=', $sessionId)
            ->where('expires_at', '>', now())
            ->latest('id')
            ->first();
    }

    /**
     * The code was typed correctly. Returns whether other devices were shown
     * it — if so, they are not asked "Was this you?" about the same sign-in.
     */
    public function markCodeUsed(User $user): bool
    {
        return LoginCodeRequest::where('user_id', $user->id)
            ->where('status', LoginCodeRequest::STATUS_PENDING)
            ->update(['status' => LoginCodeRequest::STATUS_USED]) > 0;
    }

    /** "Not me": the code dies, so the waiting device cannot finish. */
    public function denyCode(LoginCodeRequest $codeRequest, Request $request): void
    {
        Cache::forget("login_otp_{$codeRequest->user_id}");

        LoginCodeRequest::where('user_id', $codeRequest->user_id)
            ->where('status', LoginCodeRequest::STATUS_PENDING)
            ->update(['status' => LoginCodeRequest::STATUS_DENIED]);

        app(LoginAlerts::class)->secureAccount(
            $codeRequest->user,
            $request,
            'a login code requested from ' . LoginAlerts::deviceLabel($codeRequest->user_agent)
                . ($codeRequest->ip_address ? " ({$codeRequest->ip_address})" : '')
        );
    }

    public function isTrusted(User $user, Request $request): bool
    {
        $value = (string) $request->cookie(config('two_factor.trusted_cookie'));

        if (! str_contains($value, '|')) {
            return false;
        }

        [$id, $token] = explode('|', $value, 2);

        $device = TrustedDevice::where('id', (int) $id)
            ->where('user_id', $user->id)
            ->where('expires_at', '>', now())
            ->first();

        if (! $device || ! hash_equals($device->token_hash, hash('sha256', $token))) {
            return false;
        }

        $device->forceFill(['last_used_at' => now()])->save();

        return true;
    }

    /** "Don't ask again on this device for 30 days." */
    public function trust(User $user, Request $request): void
    {
        $days = (int) config('two_factor.trust_days', 30);
        $token = Str::random(64);

        $device = TrustedDevice::create([
            'user_id' => $user->id,
            'token_hash' => hash('sha256', $token),
            'ip_address' => $request->ip(),
            'user_agent' => Str::limit((string) $request->userAgent(), 1000, ''),
            'last_used_at' => now(),
            'expires_at' => now()->addDays($days),
        ]);

        Cookie::queue(Cookie::make(
            config('two_factor.trusted_cookie'),
            "{$device->id}|{$token}",
            $days * 24 * 60,
            '/',
            null,
            $request->isSecure(),
            true,
            false,
            'lax'
        ));
    }

    public static function forgetDevices(User $user): int
    {
        return TrustedDevice::where('user_id', $user->id)->delete();
    }

    public static function trustedCount(User $user): int
    {
        return TrustedDevice::where('user_id', $user->id)->where('expires_at', '>', now())->count();
    }

    /** "ma•••@gmail.com" */
    public static function mask(?string $email): string
    {
        if (! $email || ! str_contains($email, '@')) {
            return '';
        }

        [$name, $domain] = explode('@', $email, 2);

        return Str::substr($name, 0, 2) . '•••@' . $domain;
    }

    private function adminCodeEmail(): ?string
    {
        $email = trim((string) config('two_factor.admin_code_email'));

        return filter_var($email, FILTER_VALIDATE_EMAIL) ? $email : null;
    }
}
