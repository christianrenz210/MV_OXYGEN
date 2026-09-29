<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Auth\Events\PasswordReset;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\Rules;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class NewPasswordController extends Controller
{
    /**
     * Show the password reset page.
     */
    public function create(Request $request): Response
    {
        $payload = $this->tokenPayload($request->route('token'));

        // The link belongs to one account, so whoever is signed in here is
        // the wrong person — typically the admin who sent a supplier their
        // invitation and clicked it to check. Sign them out and carry on
        // rather than bouncing them to a dashboard, which made the link look
        // broken.
        //
        // Only for a token that actually resolves, so a bogus link cannot be
        // passed around to sign people out.
        if ($payload['email'] && Auth::check()) {
            Auth::logout();
            $request->session()->regenerate();
        }

        return Inertia::render('auth/reset-password', [
            'email' => $payload['email'],
            'token' => $request->route('token'),
            // Drives the wording: a supplier following an invitation is
            // setting a password for the first time, not resetting one.
            'purpose' => $payload['purpose'],
        ]);
    }

    /**
     * Read a reset token out of the cache.
     *
     * Tokens are stored in two shapes. The OTP reset flow and supplier
     * invitations now store ['email' => ..., 'purpose' => ...]; a bare email
     * string is the older shape, and any token minted before this change
     * still holds one, so both are accepted rather than stranding someone
     * mid-reset across a deploy.
     */
    private function tokenPayload(?string $token): array
    {
        $cached = $token ? Cache::get("password_reset_{$token}") : null;

        if (is_array($cached)) {
            return [
                'email' => $cached['email'] ?? null,
                'purpose' => $cached['purpose'] ?? 'reset',
            ];
        }

        return ['email' => $cached, 'purpose' => 'reset'];
    }

    /**
     * Handle an incoming new password request.
     *
     * @throws \Illuminate\Validation\ValidationException
     */
    public function store(Request $request): RedirectResponse
    {
        $request->validate([
            'token' => 'required',
            'email' => 'required|email',
            'password' => ['required', 'confirmed', Rules\Password::defaults()],
        ]);

        $payload = $this->tokenPayload($request->token);

        if (! $payload['email'] || $payload['email'] !== $request->email) {
            throw ValidationException::withMessages([
                'email' => ['Invalid or expired reset token.'],
            ]);
        }

        // Find the user by email
        $user = User::where('email', $request->email)->first();

        if (!$user) {
            throw ValidationException::withMessages([
                'email' => ['User not found.'],
            ]);
        }

        // Update the user's password
        $user->forceFill([
            'password' => Hash::make($request->password),
            'remember_token' => Str::random(60),
        ])->save();

        // A new password lifts the hold from "No, it wasn't me".
        \App\Services\LoginAlerts::clearHold($user);

        event(new PasswordReset($user));

        // Clear the token from cache
        Cache::forget("password_reset_{$request->token}");

        return redirect()->route('login')->with(
            'status',
            $payload['purpose'] === 'invitation'
                ? 'Your password is set. You can sign in now.'
                : 'Your password has been reset successfully.'
        );
    }
}
