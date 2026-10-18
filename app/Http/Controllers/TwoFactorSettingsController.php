<?php

namespace App\Http\Controllers;

use App\Models\Activity;
use App\Services\LoginAlerts;
use App\Services\TwoFactor;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;

/**
 * Settings → Security: the two-factor switch and trusted devices.
 */
class TwoFactorSettingsController extends Controller
{
    /**
     * The customer's ON/OFF switch. Asks for the current password either way,
     * as Facebook does — whoever has an unlocked phone should not be able to
     * quietly switch the protection off. The admin has no switch.
     */
    public function update(Request $request): RedirectResponse
    {
        $user = $request->user();

        if ($user->is_test_account || ! app(LoginAlerts::class)->appliesTo($user)) {
            abort(403);
        }

        $validated = $request->validate([
            'enabled' => ['required', 'boolean'],
            'password' => ['required', 'current_password'],
        ], [
            'password.current_password' => 'That password is not correct.',
        ]);

        $enabled = (bool) $validated['enabled'];
        $user->forceFill(['two_factor_enabled' => $enabled])->save();
        TwoFactor::forgetDevices($user);

        Activity::create([
            'user_id' => $user->id,
            'action' => $enabled ? 'two_factor_enabled' : 'two_factor_disabled',
            'description' => "{$user->name} turned two-factor login " . ($enabled ? 'on' : 'off'),
            'type' => $enabled ? 'success' : 'warning',
            'ip_address' => $request->ip(),
            'user_agent' => $request->userAgent(),
        ]);

        return back()->with('success', $enabled
            ? 'Two-factor login is on. You will be asked for a code from your email when signing in.'
            : 'Two-factor login is off. You will sign in with your password only.');
    }

    /** "Forget all devices": every trusted browser is asked for a code again. */
    public function forgetDevices(Request $request): RedirectResponse
    {
        $user = $request->user();

        if (! (app(LoginAlerts::class)->appliesTo($user) || $user->isAdmin())) {
            abort(403);
        }

        $count = TwoFactor::forgetDevices($user);

        return back()->with('success', $count === 1
            ? '1 trusted device forgotten. It will be asked for a code next time.'
            : "{$count} trusted devices forgotten. They will be asked for a code next time.");
    }

    /** Shared by both settings pages. */
    public static function security($user): array
    {
        return [
            'testAccount' => (bool) $user->is_test_account,
            'twoFactorEnabled' => ! $user->is_test_account && ($user->isAdmin() || (bool) $user->two_factor_enabled),
            'alwaysOn' => ! $user->is_test_account && $user->isAdmin(),
            'codeEmail' => TwoFactor::mask(app(TwoFactor::class)->codeRecipient($user)) ?: null,
            'trustedDevices' => TwoFactor::trustedCount($user),
            'trustDays' => (int) config('two_factor.trust_days', 30),
        ];
    }
}
