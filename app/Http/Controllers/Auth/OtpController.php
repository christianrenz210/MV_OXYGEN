<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\PendingRegistration;
use App\Models\Otp;
use App\Services\OtpService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Str;
use App\Mail\OtpVerificationMail;
use Inertia\Inertia;
use Inertia\Response;

class OtpController extends Controller
{
    protected $otpService;

    public function __construct(OtpService $otpService)
    {
        $this->otpService = $otpService;
    }

    /**
     * Generate and send OTP to user email
     */
    public function send(Request $request)
    {
        $request->validate([
            'user_id' => 'required|exists:users,id'
        ]);

        $user = User::findOrFail($request->user_id);
        
        // Generate 6-digit OTP
        $otp = str_pad(random_int(0, 999999), 6, '0', STR_PAD_LEFT);
        
        // Store OTP in cache for 10 minutes
        Cache::put("otp_{$user->id}", $otp, 600);
        session([
            "otp_{$user->id}" => $otp,
            'pending_otp_user_id' => $user->id,
        ]);
        
        // Send OTP email
        try {
            Mail::to($user->email)->send(new OtpVerificationMail($otp, $user));

            \Log::info('Registration OTP sent successfully', [
                'email' => $user->email,
                'user_id' => $user->id,
                'mail_config' => [
                    'mailer' => config('mail.default'),
                    'host' => config('mail.mailers.smtp.host'),
                    'port' => config('mail.mailers.smtp.port'),
                ]
            ]);

            return response()->json([
                'message' => 'OTP sent successfully',
                'otp_code' => app()->environment('local') ? $otp : null // Show OTP in local env for testing
            ]);
        } catch (\Exception $e) {
            // Log the error for debugging
            \Log::error('OTP Email Error: ' . $e->getMessage());
            
            return response()->json([
                'message' => 'OTP generated (email delivery failed)',
                'otp_code' => app()->environment('local') ? $otp : null, // Only expose OTP locally
                'error' => app()->environment('local') ? $e->getMessage() : null
            ], 200); // Return 200 instead of 500 to allow OTP verification to proceed
        }
    }

    /**
     * Verify OTP and authenticate user
     */
    public function verify(Request $request)
    {
        // A sign-up waiting for its code: the account is created now.
        $registration = app(PendingRegistration::class);
        if ($registration->current()) {
            $request->validate(['otp' => 'required|string|size:6']);

            if (! $registration->codeMatches($request->otp)) {
                return back()->withErrors(['otp' => 'Invalid or expired OTP code']);
            }

            $user = $registration->complete();

            Auth::login($user);
            $request->session()->regenerate();

            return app(\App\Services\FinishSignIn::class)->finish($user, $request, 'registered and verified their email', newAccount: true);
        }

        // Recover the pending user when the verification page was refreshed
        // and its client-side user_id prop is no longer available.
        $request->merge([
            'user_id' => $request->input('user_id') ?: $request->session()->get('pending_otp_user_id'),
        ]);

        $request->validate([
            'otp' => 'required|string|size:6',
            'user_id' => 'required|exists:users,id'
        ]);

        $user = User::findOrFail($request->user_id);
        $cachedOtp = Cache::get("otp_{$user->id}")
            ?? $request->session()->get("otp_{$user->id}");

        if (!$cachedOtp || $cachedOtp !== $request->otp) {
            return back()->withErrors(['otp' => 'Invalid or expired OTP code']);
        }

        // Clear OTP from cache
        Cache::forget("otp_{$user->id}");
        $request->session()->forget(["otp_{$user->id}", 'pending_otp_user_id']);

        // Mark user as verified and login
        $firstSignIn = $user->last_login_at === null;
        $user->email_verified_at = now();
        // Recorded on both login paths, so last_login_at means the same thing
        // whichever way an account signs in.
        $user->last_login_at = now();
        $user->save();

        Auth::login($user);

        // A new session id for the signed-in session, as the other login
        // path does; then warn any other device this account is active on.
        $request->session()->regenerate();
        app(\App\Services\LoginAlerts::class)->recordLogin($user, $request);
        \App\Services\FinishSignIn::greet($request, $user, $firstSignIn);

        // Redirect based on user role
        if ($user->role === 'admin') {
            return redirect()->route('dashboard');
        } else {
            return redirect()->route('user.dashboard');
        }
    }

    /**
     * Resend OTP
     */
    public function resend(Request $request)
    {
        $registration = app(PendingRegistration::class);
        if ($email = $registration->email()) {
            try {
                Mail::to($email)->send(new OtpVerificationMail($registration->newCode(), (object) [
                    'name' => $registration->current()['data']['first_name'] ?? 'Customer',
                    'email' => $email,
                ]));
            } catch (\Throwable $e) {
                \Log::error('Registration code could not be resent: ' . $e->getMessage());

                return back()->withErrors(['otp' => 'We could not send a new code right now. Please try again in a minute.']);
            }

            return back()->with('status', 'A new code has been sent to your email.');
        }

        return $this->send($request);
    }

    /**
     * Send password reset OTP to user email
     */
    public function sendPasswordResetOtp(Request $request)
    {
        $request->validate([
            'email' => 'required|email|exists:users,email'
        ]);

        $user = $this->otpService->getUserByEmail($request->email);

        if (!$user) {
            return back()->withErrors(['email' => 'No account found with this email address.']);
        }

        try {
            $otp = $this->otpService->generateAndSendOtp($user);

            return Inertia::render('auth/forgot-password-otp', [
                'email' => $request->email,
                'success' => 'OTP has been sent to your email address. Please check your inbox.',
                'expires_at' => $otp->expires_at->format('Y-m-d H:i:s')
            ]);
        } catch (\Exception $e) {
            \Log::error('Password Reset OTP Error: ' . $e->getMessage(), [
                'email' => $request->email,
                'trace' => $e->getTraceAsString(),
            ]);

            return back()->withErrors(['email' => 'Failed to send OTP. Please try again later.']);
        }
    }

    /**
     * Verify password reset OTP
     */
    public function verifyPasswordResetOtp(Request $request)
    {
        $request->validate([
            'email' => 'required|email',
            'otp' => 'required|string|size:6'
        ]);

        $otp = $this->otpService->validateOtp($request->email, $request->otp);

        if (!$otp) {
            return back()->withErrors(['otp' => 'Invalid or expired OTP code.']);
        }

        // Mark OTP as used
        $this->otpService->markOtpAsUsed($otp);

        // Generate a token for password reset
        $token = Str::random(60);

        // Store the token in cache with the email. The payload carries a
        // purpose because supplier invitations use this same mechanism and
        // the reset page words itself differently for them.
        Cache::put("password_reset_{$token}", [
            'email' => $request->email,
            'purpose' => 'reset',
        ], now()->addMinutes(60));

        // Redirect to password reset form with token
        return redirect()->route('password.reset', ['token' => $token]);
    }
}
