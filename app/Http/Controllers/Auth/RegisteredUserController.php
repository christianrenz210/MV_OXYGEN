<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Auth\Events\Registered;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Validation\Rules;
use Inertia\Inertia;
use Inertia\Response;
use App\Http\Controllers\Auth\OtpController;
use App\Rules\PhilippineMobileNumber;

class RegisteredUserController extends Controller
{
    /**
     * Show the registration page.
     */
    public function create(): Response
    {
        return Inertia::render('auth/register', [
            'recaptchaSiteKey' => config('services.recaptcha.site_key'),
            'googleEnabled' => GoogleAuthController::enabled(),
            // Came from "Continue with Google" on Login with no account yet.
            'googleNoAccount' => session(GoogleAuthController::NO_ACCOUNT),
        ]);
    }

    /**
     * Handle an incoming registration request.
     *
     * @throws \Illuminate\Validation\ValidationException
     */
    public function store(Request $request): Response
    {
        $validated = $request->validate([
            'first_name' => 'required|string|max:100',
            'middle_name' => 'nullable|string|max:100',
            'last_name' => 'required|string|max:100',
            'suffix' => 'nullable|string|max:20',
            'email' => 'required|string|lowercase|email|max:255|unique:'.User::class,
            'phone' => ['nullable', 'string', 'max:20', new PhilippineMobileNumber()],
            // The rules the form promises: 8+ characters, letters and numbers,
            // no spaces. Password::defaults() alone is only a length check, so
            // the form would otherwise be advertising rules nothing enforced.
            'password' => [
                'required', 'confirmed', 'regex:/^\S+$/',
                Rules\Password::defaults()->min(8)->letters()->numbers(),
            ],
            'recaptcha_token' => app()->environment('local', 'testing') ? 'nullable|string' : 'required|string',
        ], [
            'password.regex' => 'Password must not contain spaces.',
            'first_name.required' => 'Please enter your first name.',
            'last_name.required' => 'Please enter your last name.',
        ]);

        // reCAPTCHA verification is temporarily bypassed for all environments

        // Assemble the display name from the parts, skipping the optional ones
        // that were left blank so we never store double spaces.
        $fullName = collect([
            $validated['first_name'],
            $validated['middle_name'] ?? null,
            $validated['last_name'],
            $validated['suffix'] ?? null,
        ])->filter(fn ($part) => filled($part))
          ->map(fn ($part) => trim($part))
          ->implode(' ');

        $user = User::create([
            'name' => $fullName,
            'first_name' => $validated['first_name'],
            'middle_name' => $validated['middle_name'] ?? null,
            'last_name' => $validated['last_name'],
            'suffix' => $validated['suffix'] ?? null,
            'email' => $validated['email'],
            'phone' => $validated['phone'] ?? null,
            'password' => Hash::make($request->password),
            'role' => 'user',
        ]);

        event(new Registered($user));

        // Send OTP for email verification
        $otpController = app()->make(OtpController::class);
        $otpRequest = new Request(['user_id' => $user->id]);
        $otpResponse = $otpController->send($otpRequest);

        return Inertia::render('auth/email-verification-otp', [
            'otp_sent' => 'Please check your email for verification code.',
            'otp_code' => $otpResponse->getData(true)['otp_code'] ?? null,
            'user_id' => $user->id,
            // Same values the named route passes, so the screen shows what the
            // server actually enforces however the customer got here.
            'expiryMinutes' => (int) config('otp.expiry_minutes'),
            'resendCooldownSeconds' => (int) config('otp.resend_cooldown_seconds'),
        ]);
    }
}
