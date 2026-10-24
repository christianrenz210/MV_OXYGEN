<?php

use App\Http\Controllers\Auth\AuthenticatedSessionController;
use App\Http\Controllers\Auth\ConfirmablePasswordController;
use App\Http\Controllers\Auth\EmailVerificationNotificationController;
use App\Http\Controllers\Auth\EmailVerificationPromptController;
use App\Http\Controllers\Auth\GoogleAuthController;
use App\Http\Controllers\Auth\NewPasswordController;
use App\Http\Controllers\Auth\OtpController;
use App\Http\Controllers\Auth\PasswordResetLinkController;
use App\Http\Controllers\Auth\RegisteredUserController;
use App\Http\Controllers\Auth\VerifyEmailController;
use Illuminate\Support\Facades\Route;
use Inertia\Inertia;

Route::middleware('guest')->group(function () {
    Route::get('register', [RegisteredUserController::class, 'create'])
        ->name('register');

    Route::post('register', [RegisteredUserController::class, 'store']);

    // Contact step: is the email / number already taken? Throttled against sweeping.
    Route::post('register/check-contact', [RegisteredUserController::class, 'checkContact'])
        ->middleware('throttle:20,1')
        ->name('register.check-contact');

    // Verification screen: did the code bounce (the address does not exist)?
    Route::get('register/email-status', [RegisteredUserController::class, 'emailStatus'])
        ->middleware('throttle:40,1')
        ->name('register.email-status');

    Route::get('login', [AuthenticatedSessionController::class, 'create'])
        ->name('login');

    Route::post('login', [AuthenticatedSessionController::class, 'store']);

    Route::post('login/verify-otp', [AuthenticatedSessionController::class, 'verifyLoginOtp'])
        ->name('login.verify-otp');

    Route::post('login/resend-otp', [AuthenticatedSessionController::class, 'resendLoginOtp'])
        ->name('login.resend-otp');

    // Continue with Google (customers only).
    Route::get('auth/google/redirect', [GoogleAuthController::class, 'redirect'])
        ->middleware('throttle:20,1')
        ->name('google.redirect');
    Route::get('auth/google/callback', [GoogleAuthController::class, 'callback'])
        ->middleware('throttle:20,1')
        ->name('google.callback');
    Route::get('auth/google/complete', [GoogleAuthController::class, 'showComplete'])
        ->name('google.complete');
    Route::post('auth/google/complete', [GoogleAuthController::class, 'complete'])
        ->middleware('throttle:10,1');
    Route::delete('auth/google/complete', [GoogleAuthController::class, 'cancel'])
        ->name('google.cancel');

    Route::get('forgot-password', [PasswordResetLinkController::class, 'create'])
        ->name('password.request');

    Route::post('forgot-password', [OtpController::class, 'sendPasswordResetOtp'])
        ->name('password.otp.send');

    Route::post('password-otp-verify', [OtpController::class, 'verifyPasswordResetOtp'])
        ->name('password.otp.verify');

    // OTP Routes
    Route::get('email-verification-otp', function() {
        $registering = app(\App\Services\PendingRegistration::class)->email();
        if (! $registering && ! session('pending_otp_user_id')) {
            // Nothing waiting for a code (it expired, or was finished): start over.
            return redirect()->route('register');
        }

        return Inertia::render('auth/email-verification-otp', [
            'user_id' => session('pending_otp_user_id'),
            // A sign-up waiting for its code: no account exists until it is entered.
            'registering' => $registering !== null,
            'email' => $registering,
            'test_otp_code' => session('otp_code'),
            'status' => session('status'),
            'otp_error' => session('otp_error'),
            // Shown on screen, so it can never contradict what the server enforces.
            'expiryMinutes' => (int) config('otp.expiry_minutes'),
            'resendCooldownSeconds' => (int) config('otp.resend_cooldown_seconds'),
        ]);
    })->name('email.verification.otp');
    
    Route::post('otp/verify', [OtpController::class, 'verify'])->name('otp.verify');
    // The on-screen countdown only stops honest mistakes; this is what actually
    // limits how often new codes can be requested.
    Route::post('otp/resend', [OtpController::class, 'resend'])
        ->middleware('throttle:otp-resend')
        ->name('otp.resend');
});

/*
 * Setting a password is deliberately outside the guest group.
 *
 * These links are followed from an email, often in a browser where somebody
 * is already signed in -- the admin checking a supplier invitation, or a
 * supplier whose own session is still open. Behind 'guest' that request is
 * bounced to a dashboard with no explanation and the link looks broken, so
 * the controller signs the current user out instead and lets them continue.
 */
Route::get('reset-password/{token}', [NewPasswordController::class, 'create'])
    ->name('password.reset');

Route::post('reset-password', [NewPasswordController::class, 'store'])
    ->name('password.store');

Route::middleware('auth')->group(function () {
    Route::get('verify-email', EmailVerificationPromptController::class)
        ->name('verification.notice');

    Route::get('verify-email/{id}/{hash}', VerifyEmailController::class)
        ->middleware(['signed', 'throttle:6,1'])
        ->name('verification.verify');

    Route::post('email/verification-notification', [EmailVerificationNotificationController::class, 'store'])
        ->middleware('throttle:6,1')
        ->name('verification.send');

    Route::get('confirm-password', [ConfirmablePasswordController::class, 'show'])
        ->name('password.confirm');

    Route::post('confirm-password', [ConfirmablePasswordController::class, 'store']);

    Route::post('logout', [AuthenticatedSessionController::class, 'destroy'])
        ->name('logout');
});
