<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Models\Notification;
use App\Models\User;
use App\Rules\PersonName;
use App\Rules\PhilippineMobileNumber;
use App\Services\FinishSignIn;
use App\Services\LoginAlerts;
use Illuminate\Auth\Events\Registered;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Inertia\Inertia;
use Inertia\Response;
use Laravel\Socialite\Facades\Socialite;
use Throwable;

/**
 * Continue with Google, for customers only.
 *
 * A Google account is matched to a user by its Google id first, then by
 * email. A matching customer is linked and signed in; a staff account is
 * refused (staff keep the password login and the admin keeps the emailed
 * code); nobody yet goes to "Complete your account", which creates the
 * customer once Terms & Privacy are accepted. Google has already checked the
 * password and its own 2-step verification, so no emailed code is asked.
 */
class GoogleAuthController extends Controller
{
    /** Where the Google details wait while the new customer completes the form. */
    public const PENDING = 'google_signup';

    public const PENDING_MINUTES = 15;

    /** Which page the button was on: "login" or "register". */
    public const INTENT = 'google_intent';

    /** Register shows "No account found for …" with this email. */
    public const NO_ACCOUNT = 'google_no_account';

    /** The button shows, and the routes answer, only once both keys are set. */
    public static function enabled(): bool
    {
        return filled(config('services.google.client_id')) && filled(config('services.google.client_secret'));
    }

    public function redirect(Request $request): RedirectResponse
    {
        abort_unless(self::enabled(), 404);

        // Signing in with no account goes to Register with a warning;
        // signing up goes straight to Complete your account.
        $request->session()->put(self::INTENT, $request->query('intent') === 'register' ? 'register' : 'login');

        return Socialite::driver('google')->redirect();
    }

    public function callback(Request $request): RedirectResponse
    {
        abort_unless(self::enabled(), 404);

        $intent = $request->session()->pull(self::INTENT, 'login');

        // "Cancel" on Google's screen comes back with ?error=access_denied.
        if ($request->filled('error')) {
            return $this->refuse('Google sign-in was cancelled. Please try again.');
        }

        try {
            $google = Socialite::driver('google')->user();
        } catch (Throwable $e) {
            // A stale or forged state, or Google refusing the code.
            Log::warning('Google sign-in failed: ' . $e->getMessage());

            return $this->refuse('Google sign-in did not complete. Please try again.');
        }

        $email = Str::lower(trim((string) $google->getEmail()));
        $raw = (array) $google->getRaw();
        $verified = filter_var($raw['email_verified'] ?? $raw['verified_email'] ?? false, FILTER_VALIDATE_BOOLEAN);

        if ($email === '' || ! $verified) {
            return $this->refuse('Your Google account\'s email address is not verified, so it cannot be used to sign in here.');
        }

        $user = User::where('google_id', $google->getId())->first()
            ?? User::where('email', $email)->first();

        if (! $user) {
            $request->session()->put(self::PENDING, [
                'google_id' => (string) $google->getId(),
                'email' => $email,
                'first_name' => (string) ($raw['given_name'] ?? ''),
                'last_name' => (string) ($raw['family_name'] ?? ''),
                'name' => (string) $google->getName(),
                'avatar' => $google->getAvatar(),
                'expires_at' => now()->addMinutes(self::PENDING_MINUTES)->getTimestamp(),
            ]);

            // From the Login page they thought they had an account: Complete
            // says so, and they finish there in the same steps as Sign up.
            return $intent === 'login'
                ? redirect()->route('google.complete')->with(self::NO_ACCOUNT, $email)
                : redirect()->route('google.complete');
        }

        if ($refused = $this->refusalFor($user, $email)) {
            return $this->refuse($refused);
        }

        // One email is one Google account; never quietly swap the link.
        if ($user->google_id && $user->google_id !== (string) $google->getId()) {
            return $this->refuse('This account is linked to a different Google account.');
        }

        $user->forceFill([
            'google_id' => (string) $google->getId(),
            'google_avatar' => $google->getAvatar(),
            // Google has proved the email belongs to them.
            'email_verified_at' => $user->email_verified_at ?? now(),
        ])->save();

        $this->alertSignIn($user, $request);

        return $this->signIn($user, $request);
    }

    /** "Complete your account": a first-time Google customer. */
    public function showComplete(Request $request): Response|RedirectResponse
    {
        $pending = $this->pending($request);
        if (! $pending) {
            return $this->refuse('Your Google sign-in has expired. Please continue with Google again.');
        }

        return Inertia::render('auth/google-complete', [
            'email' => $pending['email'],
            'firstName' => $pending['first_name'] ?: Str::before($pending['name'], ' '),
            'lastName' => $pending['last_name'] ?: Str::after($pending['name'], ' '),
            'avatar' => $pending['avatar'],
            // The default delivery address, as on the password sign-up.
            'barangays' => config('address.barangays'),
            'streetSuggestions' => RegisteredUserController::streetSuggestions(),
            // Came from "Continue with Google" on Login with no account yet.
            'noAccount' => (bool) $request->session()->get(self::NO_ACCOUNT),
        ]);
    }

    public function complete(Request $request): RedirectResponse
    {
        $pending = $this->pending($request);
        if (! $pending) {
            return $this->refuse('Your Google sign-in has expired. Please continue with Google again.');
        }

        $validated = $request->validate([
            'first_name' => ['required', 'string', 'max:100', new PersonName()],
            'middle_name' => ['nullable', 'string', 'max:100', new PersonName()],
            'last_name' => ['required', 'string', 'max:100', new PersonName()],
            'suffix' => ['nullable', 'string', \Illuminate\Validation\Rule::in(PersonName::SUFFIXES)],
            'phone' => ['nullable', 'string', 'max:20', new PhilippineMobileNumber(), \Illuminate\Validation\Rule::unique('users', 'phone')],
            'accept_terms' => 'accepted',
            // Asked here too: a Google sign-up skipped the address step, so
            // "Use Saved Address" stayed empty on its first order.
            'barangay' => ['required', 'string', \Illuminate\Validation\Rule::in((array) config('address.barangays'))],
            'street' => ['required', 'string', 'max:150', new \App\Rules\AddressPart(\App\Rules\AddressPart::STREET)],
            'house_no' => ['nullable', 'string', 'max:100', new \App\Rules\AddressPart(\App\Rules\AddressPart::HOUSE)],
        ], [
            'barangay.required' => 'Please choose your barangay.',
            'barangay.in' => 'Please choose a barangay from the list.',
            'street.required' => 'Please enter your street.',
            'phone.unique' => 'This phone number is already used by another account.',
            'first_name.required' => 'Please enter your first name.',
            'last_name.required' => 'Please enter your last name.',
            'accept_terms.accepted' => 'Please agree to the Terms & Conditions and Privacy Notice.',
        ]);

        // Taken in the meantime (registered with a password in another tab)?
        if (User::where('email', $pending['email'])->orWhere('google_id', $pending['google_id'])->exists()) {
            $request->session()->forget(self::PENDING);

            return $this->refuse('An account with this email already exists. Continue with Google again to sign in.');
        }

        // The same name assembly as the password registration.
        $fullName = collect([
            $validated['first_name'],
            $validated['middle_name'] ?? null,
            $validated['last_name'],
            $validated['suffix'] ?? null,
        ])->filter(fn ($part) => filled($part))
          ->map(fn ($part) => trim($part))
          ->implode(' ');

        // One step: a failure part-way must not leave an unlinked,
        // unverified account behind with this email.
        $user = DB::transaction(function () use ($fullName, $validated, $pending) {
            $user = User::create([
                'name' => $fullName,
                'first_name' => $validated['first_name'],
                'middle_name' => $validated['middle_name'] ?? null,
                'last_name' => $validated['last_name'],
                'suffix' => $validated['suffix'] ?? null,
                'email' => $pending['email'],
                'phone' => $validated['phone'] ?? null,
                // Never used to sign in; Forgot Password sets a real one if wanted.
                'password' => Hash::make(Str::random(48)),
                'role' => 'user',
            ]);
            $user->forceFill([
                'google_id' => $pending['google_id'],
                'google_avatar' => $pending['avatar'],
                'email_verified_at' => now(),
            ])->save();

            return $user;
        });

        RegisteredUserController::saveDefaultAddress($user, $validated);

        event(new Registered($user));
        $request->session()->forget(self::PENDING);

        return $this->signIn($user, $request);
    }

    /** "Cancel" on Complete your account: nothing is created. */
    public function cancel(Request $request): RedirectResponse
    {
        $request->session()->forget(self::PENDING);

        return redirect()->route('login');
    }

    private function signIn(User $user, Request $request): RedirectResponse
    {
        Auth::login($user);
        $request->session()->regenerate();

        return app(FinishSignIn::class)->finish($user, $request, 'logged in with Google');
    }

    /**
     * Google asks for no emailed code, so the owner is told of every Google
     * sign-in: in the bell, and by email (NotificationMailer).
     */
    private function alertSignIn(User $user, Request $request): void
    {
        Notification::create([
            'user_id' => $user->id,
            'type' => 'warning',
            'title' => 'New sign-in with Google',
            'message' => 'Your account was signed in with Google on '
                . LoginAlerts::deviceLabel($request->userAgent())
                . ($request->ip() ? " ({$request->ip()})" : '')
                . ' at ' . now()->setTimezone('Asia/Manila')->format('M j, Y g:i A') . '.'
                . ' If this was not you, change your Google password now and contact MV Oxygen Trading.',
            'read' => false,
        ]);
    }

    /** Why this account may not use Google, or null when it may. */
    private function refusalFor(User $user, string $email): ?string
    {
        // Same messages as the password login.
        if ($user->status === 'archived') {
            return 'Your account has been archived. Please contact the administrator.';
        }
        if ($user->status === 'inactive') {
            return 'Your account is inactive. Please contact the administrator.';
        }
        if (! $user->isCustomer()) {
            return "{$email} is a staff account. Staff accounts can't use Google sign-in — please log in with your email and password.";
        }

        return null;
    }

    /** @return array<string, mixed>|null */
    private function pending(Request $request): ?array
    {
        $pending = $request->session()->get(self::PENDING);

        if (! is_array($pending) || ($pending['expires_at'] ?? 0) < now()->getTimestamp()) {
            $request->session()->forget(self::PENDING);

            return null;
        }

        return $pending;
    }

    private function refuse(string $message): RedirectResponse
    {
        return redirect()->route('login')->with('error', $message);
    }
}
