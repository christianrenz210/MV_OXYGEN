<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\LoginRequest;
use App\Models\Activity;
use App\Services\LoginAlerts;
use App\Services\TwoFactor;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Route;
use Inertia\Inertia;
use Inertia\Response;

class AuthenticatedSessionController extends Controller
{
    /**
     * Show the login page.
     */
    public function create(Request $request): Response
    {
        return Inertia::render('auth/login', [
            'canResetPassword' => Route::has('password.request'),
            'status' => $request->session()->get('status'),
            'error' => $request->session()->get('error'),
            'recaptchaSiteKey' => config('services.recaptcha.site_key'),
        ]);
    }

    /**
     * Handle an incoming authentication request.
     *
     * Password first. Then a code, for customers who have two-factor login
     * switched on (the default) and always for the admin — unless this device
     * was trusted with "Don't ask again". Cashier, rider and supplier sign in
     * with the password alone.
     */
    public function store(LoginRequest $request, TwoFactor $twoFactor): RedirectResponse|Response
    {
        $request->authenticate();

        $user = Auth::user();

        if (! $twoFactor->requiredFor($user) || $twoFactor->isTrusted($user, $request)) {
            $request->session()->regenerate();

            return $this->signedIn($user, $request, 'logged in successfully');
        }

        // Signed out again until the code is typed.
        Auth::guard('web')->logout();

        $sent = $twoFactor->sendCode($user, $request);
        $request->session()->put('login_otp_user_id', $user->id);

        return $this->codeScreen($user, $sent, 'A verification code has been sent to your email.');
    }

    /**
     * Everything a finished sign-in records, whichever way it arrived.
     */
    private function signedIn($user, Request $request, string $how, bool $othersSawCode = false): RedirectResponse
    {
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

        if ($user->role === 'cashier') {
            $request->session()->put('shift_start_time', now()->setTimezone('Asia/Manila')->format('Y-m-d H:i:s'));
        }

        // Signed in on another device too? That one is asked "Was this you?"
        // — unless it was just shown the login code for this very sign-in.
        if (! $othersSawCode) {
            app(LoginAlerts::class)->recordLogin($user, $request);
        }

        return redirect()->route($user->getDashboardRoute());
    }

    /** @param array{email: string, devices: bool} $sent */
    private function codeScreen($user, array $sent, string $message): Response
    {
        return Inertia::render('auth/login-otp', [
            'user_id' => (string) $user->id,
            'email' => TwoFactor::mask($sent['email']),
            'sent_to_devices' => $sent['devices'],
            'trust_days' => (int) config('two_factor.trust_days', 30),
            'otp_sent' => $sent['devices']
                ? 'A verification code has been sent to your email and to your other signed-in devices.'
                : $message,
        ]);
    }

    /**
     * Verify login OTP and complete authentication.
     */
    public function verifyLoginOtp(Request $request): RedirectResponse|Response
    {
        $request->validate([
            'otp' => 'required|string|size:6',
            'user_id' => 'required|exists:users,id',
        ]);

        $userId = $request->user_id;
        $cachedOtp = \Illuminate\Support\Facades\Cache::get("login_otp_{$userId}");

        if (!$cachedOtp || $cachedOtp !== $request->otp) {
            return back()->withErrors(['otp' => 'Invalid or expired OTP code. Please try again.']);
        }

        // Clear OTP
        \Illuminate\Support\Facades\Cache::forget("login_otp_{$userId}");
        $request->session()->forget('login_otp_user_id');

        // Now fully authenticate the user
        $user = \App\Models\User::findOrFail($userId);
        Auth::login($user, $request->boolean('remember'));

        $request->session()->regenerate();

        $twoFactor = app(TwoFactor::class);
        $othersSawCode = $twoFactor->markCodeUsed($user);

        if ($request->boolean('trust_device')) {
            $twoFactor->trust($user, $request);
        }

        return $this->signedIn($user, $request, 'logged in successfully (2FA verified)', $othersSawCode);
    }

    /**
     * Resend login OTP.
     */
    public function resendLoginOtp(Request $request): RedirectResponse|Response
    {
        $request->validate([
            'user_id' => 'required|exists:users,id',
        ]);

        $user = \App\Models\User::findOrFail($request->user_id);

        // Only for the sign-in actually waiting on this browser; otherwise
        // anyone could flood an account's inbox and devices with codes.
        if ((int) $request->session()->get('login_otp_user_id') !== $user->id) {
            return redirect()->route('login');
        }

        $sent = app(TwoFactor::class)->sendCode($user, $request);

        return $this->codeScreen($user, $sent, 'A new verification code has been sent to your email.');
    }

    /**
     * Destroy an authenticated session.
     */
    public function destroy(Request $request): RedirectResponse
    {
        // Log logout activity before logging out
        $user = Auth::user();
        if ($user) {
            Activity::create([
                'user_id' => $user->id,
                'action' => 'logout',
                'description' => "User {$user->name} logged out",
                'ip_address' => $request->ip(),
                'user_agent' => $request->userAgent(),
            ]);
        }

        Auth::guard('web')->logout();

        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return redirect('/');
    }
}
