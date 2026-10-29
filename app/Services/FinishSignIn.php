<?php

namespace App\Services;

use App\Models\Activity;
use App\Models\User;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;

/**
 * Everything a finished sign-in records, whichever way it arrived: password,
 * password + emailed code, or Continue with Google. Call it once the user is
 * logged in and the session id has been regenerated.
 */
class FinishSignIn
{
    public function __construct(private LoginAlerts $alerts)
    {
    }

    /**
     * @param  string  $how  How they signed in, for the activity log ("logged in with Google").
     * @param  bool  $othersSawCode  The other devices were just shown this sign-in's code, so they are not asked "Was this you?".
     * @param  bool  $newAccount  The account was just created (sign-up), so it is greeted as new.
     */
    public function finish(User $user, Request $request, string $how, bool $othersSawCode = false, bool $newAccount = false): RedirectResponse
    {
        // Never signed in before: "Welcome New User"; otherwise "Welcome Back User".
        // last_login_at was not always written, so an earlier login entry counts too.
        self::greet($request, $user, $newAccount || ($user->last_login_at === null
            && ! Activity::where('user_id', $user->id)->where('action', 'login')->exists()));

        // users.last_login_at has existed since the first migration but
        // nothing ever wrote to it. The supplier list needs it to tell an
        // account that was invited from one that has actually been used.
        $user->forceFill(['last_login_at' => now()])->saveQuietly();

        Activity::create([
            'user_id' => $user->id,
            'action' => 'login',
            'description' => "{$user->role} {$user->name} {$how}",
            'ip_address' => $request->ip(),
            'user_agent' => $request->userAgent(),
        ]);

        // Staff browsers are never refused by "Philippines only" / "Block VPN".
        if (! $user->isCustomer()) {
            \App\Models\StaffDevice::remember(\App\Support\DeviceId::of($request), $user);
        }

        if ($user->role === 'cashier') {
            $request->session()->put('shift_start_time', now()->setTimezone('Asia/Manila')->format('Y-m-d H:i:s'));
        }

        // Signed in on another device too? That one is asked "Was this you?"
        // — unless it was just shown the login code for this very sign-in.
        if (! $othersSawCode) {
            $this->alerts->recordLogin($user, $request);
        }

        // A customer sent to sign in from "Rent Now" goes back to that tank's
        // request form. Only a customer page: anything else, and every staff
        // sign-in, lands on the dashboard as before.
        $intended = (string) $request->session()->pull('url.intended');
        if ($user->isCustomer() && str_starts_with((string) parse_url($intended, PHP_URL_PATH), '/user/')) {
            return redirect()->to($intended);
        }

        return redirect()->route($user->getDashboardRoute());
    }

    /** The welcome modal shown on the first page after signing in (welcome-modal.tsx). */
    public static function greet(Request $request, User $user, bool $newAccount): void
    {
        $request->session()->flash('welcome', ['new' => $newAccount, 'name' => $user->name]);
    }
}
