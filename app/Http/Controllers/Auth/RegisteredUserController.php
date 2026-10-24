<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Models\Customer;
use App\Models\User;
use Illuminate\Auth\Events\Registered;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules;
use Inertia\Inertia;
use Inertia\Response;
use App\Http\Controllers\Auth\OtpController;
use App\Rules\PersonName;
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
            'barangays' => config('address.barangays'),
            'streetSuggestions' => self::streetSuggestions(),
        ]);
    }

    /**
     * The Contact step's Next button: is this email or number already taken?
     *
     * Lets the form say so on that step instead of only after the last one.
     * It reveals nothing the final submit would not; the route is throttled
     * so it cannot be used to sweep for registered addresses.
     */
    public function checkContact(Request $request): \Illuminate\Http\JsonResponse
    {
        $email = strtolower(trim((string) $request->input('email', '')));
        $phone = trim((string) $request->input('phone', ''));

        return response()->json([
            'email' => match (true) {
                $email === '' => null,
                User::where('email', $email)->exists() => 'This email address is already registered.',
                \App\Models\EmailBounce::isDead($email) => 'This email address does not exist or cannot receive mail. Please use an email you can open.',
                default => null,
            },
            'phone' => $phone !== '' && User::where('phone', $phone)->exists()
                ? 'This phone number is already used by another account.'
                : null,
        ]);
    }

    /**
     * The verification screen asks this while it waits: did the code bounce?
     *
     * Answers yes / no only — never the address — for the sign-up it was
     * shown for. A bounce removes that account (SendGridWebhookController),
     * so the record is kept by user id to still answer afterwards.
     */
    public function emailStatus(Request $request): \Illuminate\Http\JsonResponse
    {
        $userId = (int) $request->query('user_id');

        $bounced = $userId > 0 && \App\Models\EmailBounce::where('user_id', $userId)->exists();

        return response()->json([
            'bounced' => $bounced,
            'message' => $bounced
                ? 'This email address does not exist or cannot receive mail, so the code could not be delivered. Your sign-up was cancelled — please register again with an email you can open.'
                : null,
        ]);
    }

    /**
     * Streets to suggest for each barangay: the owner's list from
     * config/address.php plus those customers have already saved there.
     * Street names only — never who lives on them.
     *
     * @return array<string, list<string>>
     */
    public static function streetSuggestions(): array
    {
        $known = (array) config('address.streets', []);

        $saved = Customer::query()
            ->whereNotNull('barangay')->whereNotNull('street')->where('street', '!=', '')
            ->select('barangay', 'street')->distinct()->get()
            ->groupBy('barangay')
            ->map(fn ($rows) => $rows->pluck('street')->all());

        $out = [];
        foreach ((array) config('address.barangays', []) as $barangay) {
            $streets = array_values(array_unique(array_map('trim', array_merge($known[$barangay] ?? [], $saved[$barangay] ?? []))));
            sort($streets);
            $out[$barangay] = $streets;
        }

        return $out;
    }

    /**
     * Handle an incoming registration request.
     *
     * @throws \Illuminate\Validation\ValidationException
     */
    public function store(Request $request): Response
    {
        $validated = $request->validate([
            'first_name' => ['required', 'string', 'max:100', new PersonName()],
            'middle_name' => ['nullable', 'string', 'max:100', new PersonName()],
            'last_name' => ['required', 'string', 'max:100', new PersonName()],
            'suffix' => ['nullable', 'string', Rule::in(PersonName::SUFFIXES)],
            'email' => [
                'required', 'string', 'lowercase', 'email', 'max:255', 'unique:'.User::class,
                // Mail to it has already bounced as undeliverable: the code would never arrive.
                function (string $attribute, mixed $value, \Closure $fail) {
                    if (\App\Models\EmailBounce::isDead($value)) {
                        $fail('This email address does not exist or cannot receive mail. Please use an email you can open.');
                    }
                },
            ],
            // One account per number: the number identifies the customer to the
            // rider and the till. Checked here, not by a unique index, because
            // production already holds one older pair sharing a number.
            'phone' => ['nullable', 'string', 'max:20', new PhilippineMobileNumber(), Rule::unique('users', 'phone')],
            // The rules the form promises: 8+ characters, letters and numbers,
            // no spaces. Password::defaults() alone is only a length check, so
            // the form would otherwise be advertising rules nothing enforced.
            'password' => [
                'required', 'confirmed', 'regex:/^\S+$/',
                Rules\Password::defaults()->min(8)->letters()->numbers(),
            ],
            'recaptcha_token' => app()->environment('local', 'testing') ? 'nullable|string' : 'required|string',
            // Default delivery address, so the first order needs no typing.
            'barangay' => ['required', 'string', Rule::in((array) config('address.barangays'))],
            'street' => 'required|string|max:150',
            'house_no' => 'nullable|string|max:100',
        ], [
            'barangay.required' => 'Please choose your barangay.',
            'barangay.in' => 'Please choose a barangay from the list.',
            'street.required' => 'Please enter your street.',
            'password.regex' => 'Password must not contain spaces.',
            'email.unique' => 'This email address is already registered.',
            'phone.unique' => 'This phone number is already used by another account.',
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

        self::saveDefaultAddress($user, $validated);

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

    /**
     * Give the new account its customer record, carrying the address it
     * signed up with. Rental requests read this as "Use my saved address",
     * so the first order starts with it filled in.
     *
     * Customers are matched to users on the composed name. If a record with
     * that name already exists (a walk-in registered at the counter), its
     * address is filled only where it has none, never overwritten.
     */
    public static function saveDefaultAddress(User $user, array $validated): void
    {
        $address = [
            'house_no' => filled($validated['house_no'] ?? null) ? trim($validated['house_no']) : null,
            'street' => trim($validated['street']),
            'barangay' => $validated['barangay'],
            'municipality' => config('address.municipality'),
            'province' => config('address.province'),
        ];

        $customer = Customer::where('name', $user->name)->first();

        if ($customer) {
            if (! $customer->street && ! $customer->barangay) {
                $customer->update($address);
            }

            return;
        }

        Customer::create($address + [
            'first_name' => $user->first_name,
            'middle_name' => $user->middle_name,
            'last_name' => $user->last_name,
            'suffix' => $user->suffix,
            'contact_number' => $user->phone ?? '',
            'account_source' => Customer::SOURCE_ONLINE,
            'status' => 'active',
            'total_rentals' => 0,
            'join_date' => now(),
        ]);
    }
}
