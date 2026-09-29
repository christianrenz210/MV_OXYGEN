<?php

namespace App\Services;

use App\Models\Activity;
use App\Models\LoginAlert;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Warn a customer's other devices when the account signs in somewhere new.
 *
 * Sessions are stored in the database (SESSION_DRIVER=database, production
 * included), so at sign-in the sessions table shows whether the same account
 * is still active elsewhere. The new device is let in; the others are asked
 * "Was this you?".
 *
 * Customers only, by the owner's choice. Staff sign in without the email
 * code and are left as they were.
 */
class LoginAlerts
{
    /** An alert nobody answered stops being shown after this long. */
    public const EXPIRES_AFTER_HOURS = 24;

    public function appliesTo(User $user): bool
    {
        // Everyone who lands on the customer dashboard: roles 'user' and 'customer'.
        return $user->getDashboardRoute() === 'user.dashboard';
    }

    /**
     * Call once the customer is fully signed in — after the email code, and
     * after the session id has been regenerated, so the stored id is the one
     * this device keeps.
     *
     * Not hooked to Laravel's Login event on purpose: the password step logs
     * a customer in and straight back out while the code is emailed, and that
     * would raise an alert for a sign-in that never finished.
     */
    public function recordLogin(User $user, Request $request): ?LoginAlert
    {
        if (! $this->appliesTo($user)) {
            return null;
        }

        $sessionId = $request->session()->getId();

        if (! self::hasOtherLiveSession($user, $sessionId)) {
            return null;
        }

        return LoginAlert::create([
            'user_id' => $user->id,
            'session_id' => $sessionId,
            'ip_address' => $request->ip(),
            'user_agent' => Str::limit((string) $request->userAgent(), 1000, ''),
            'status' => LoginAlert::STATUS_PENDING,
        ]);
    }

    /** Is the account signed in, and recently active, in a session other than this one? */
    public static function hasOtherLiveSession(User $user, string $exceptSessionId): bool
    {
        return DB::table('sessions')
            ->where('user_id', $user->id)
            ->where('id', '!=', $exceptSessionId)
            ->where('last_activity', '>=', now()->subMinutes((int) config('session.lifetime', 120))->getTimestamp())
            ->exists();
    }

    /** The newest unanswered alert this device should be asked about. */
    public function pendingFor(User $user, string $sessionId): ?LoginAlert
    {
        if (! $this->appliesTo($user)) {
            return null;
        }

        return LoginAlert::where('user_id', $user->id)
            ->where('status', LoginAlert::STATUS_PENDING)
            ->where('session_id', '!=', $sessionId)
            ->where('created_at', '>=', now()->subHours(self::EXPIRES_AFTER_HOURS))
            ->latest('id')
            ->first();
    }

    /** May this device answer the alert? Its owner, and not the device it is about. */
    public function canAnswer(LoginAlert $alert, User $user, string $sessionId): bool
    {
        return $alert->user_id === $user->id
            && $alert->session_id !== $sessionId
            && $alert->status === LoginAlert::STATUS_PENDING;
    }

    public function confirm(LoginAlert $alert): void
    {
        // Every pending alert for the account: one answer closes them all.
        LoginAlert::where('user_id', $alert->user_id)
            ->where('status', LoginAlert::STATUS_PENDING)
            ->update(['status' => LoginAlert::STATUS_CONFIRMED, 'responded_at' => now()]);
    }

    /**
     * "No, it wasn't me."
     *
     * Signs out every other device, stops their "remember me" cookies working,
     * and holds the account until the password is changed — otherwise whoever
     * signed in could simply do it again with the same password. This device
     * stays signed in to set the new one.
     */
    public function deny(LoginAlert $alert, Request $request): int
    {
        return $this->secureAccount(
            $alert->user,
            $request,
            'a sign-in from ' . self::deviceLabel($alert->user_agent)
                . ($alert->ip_address ? " ({$alert->ip_address})" : '')
        );
    }

    /**
     * Everything "No, it wasn't me" does, whichever prompt it came from — the
     * after-login alert or a login code shown on another device.
     *
     * Every other session goes, their "remember me" cookies and trusted
     * devices stop working, and the account is held until the password is
     * changed. The device that answered stays signed in to set it.
     */
    public function secureAccount(User $user, Request $request, string $what): int
    {
        $current = $request->session()->getId();

        return DB::transaction(function () use ($user, $current, $request, $what) {
            $signedOut = DB::table('sessions')
                ->where('user_id', $user->id)
                ->where('id', '!=', $current)
                ->delete();

            $user->forceFill([
                'remember_token' => Str::random(60),
                'password_change_required_at' => now(),
            ])->saveQuietly();

            TwoFactor::forgetDevices($user);

            LoginAlert::where('user_id', $user->id)
                ->where('status', LoginAlert::STATUS_PENDING)
                ->update(['status' => LoginAlert::STATUS_DENIED, 'responded_at' => now()]);

            Activity::create([
                'user_id' => $user->id,
                'action' => 'login_denied',
                'description' => "{$user->name} did not recognise {$what}; {$signedOut} other session(s) signed out and a new password required.",
                'type' => 'warning',
                'ip_address' => $request->ip(),
                'user_agent' => $request->userAgent(),
            ]);

            return $signedOut;
        });
    }

    /**
     * Called wherever a password is set: the hold is lifted, and devices
     * trusted under the old password have to prove themselves again.
     */
    public static function clearHold(User $user): void
    {
        if ($user->password_change_required_at) {
            $user->forceFill(['password_change_required_at' => null])->saveQuietly();
        }

        TwoFactor::forgetDevices($user);
    }

    /** "Chrome on Android", "Safari on iPhone" — enough for a person to recognise. */
    public static function deviceLabel(?string $userAgent): string
    {
        $ua = (string) $userAgent;

        $browser = match (true) {
            str_contains($ua, 'Edg/') => 'Edge',
            str_contains($ua, 'OPR/') || str_contains($ua, 'Opera') => 'Opera',
            str_contains($ua, 'SamsungBrowser') => 'Samsung Internet',
            str_contains($ua, 'Firefox/') || str_contains($ua, 'FxiOS') => 'Firefox',
            str_contains($ua, 'Chrome/') || str_contains($ua, 'CriOS') => 'Chrome',
            str_contains($ua, 'Safari/') => 'Safari',
            default => 'A browser',
        };

        $os = match (true) {
            str_contains($ua, 'iPhone') => 'iPhone',
            str_contains($ua, 'iPad') => 'iPad',
            str_contains($ua, 'Android') => 'Android',
            str_contains($ua, 'Windows') => 'Windows',
            str_contains($ua, 'Mac OS X') || str_contains($ua, 'Macintosh') => 'Mac',
            str_contains($ua, 'Linux') => 'Linux',
            default => null,
        };

        return $os ? "{$browser} on {$os}" : $browser;
    }
}
