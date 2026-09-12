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
        ]);
    }

    /**
     * Handle an incoming registration request.
     *
     * @throws \Illuminate\Validation\ValidationException
     */
    public function store(Request $request): Response
    {
        $request->validate([
            'name' => 'required|string|max:255',
            'email' => 'required|string|lowercase|email|max:255|unique:'.User::class,
            'phone' => ['nullable', 'string', 'max:20', new PhilippineMobileNumber()],
            'password' => ['required', 'confirmed', 'regex:/^\S+$/', Rules\Password::defaults()],
            'recaptcha_token' => app()->environment('local', 'testing') ? 'nullable|string' : 'required|string',
        ], [
            'password.regex' => 'Password must not contain spaces.',
        ]);

        // reCAPTCHA verification is temporarily bypassed for all environments

        $user = User::create([
            'name' => $request->name,
            'email' => $request->email,
            'phone' => $request->phone,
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
            'user_id' => $user->id
        ]);
    }
}
