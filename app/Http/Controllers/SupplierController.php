<?php

namespace App\Http\Controllers;

use App\Mail\SupplierInvitationMail;
use App\Models\Supplier;
use App\Rules\PhilippineMobileNumber;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;
use Illuminate\Validation\Rule;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class SupplierController extends Controller
{
    /**
     * Display a listing of suppliers.
     */
    public function index(Request $request): Response
    {
        // Archived suppliers are kept, not deleted, so they are hidden rather
        // than removed — the list can be switched to show them.
        $showArchived = $request->boolean('archived');

        $suppliers = Supplier::query()
            // Every column except the GCash QR, which is a base64 data URI the
            // cards never draw. Shipping it would put a whole image into every
            // row of every page load of this list.
            ->select(['id', 'user_id', 'supplier_code', 'status', 'status_reason',
                'name', 'plant_name', 'address', 'contact_person', 'contact_number',
                'gcash_name', 'gcash_number', 'payment_methods', 'email', 'notes',
                'is_active', 'created_at', 'updated_at'])
            // portal_state reads the linked account; without this it is one
            // query per card.
            ->with('user:id,last_login_at')
            ->when(! $showArchived, fn ($q) => $q->visible())
            ->when($showArchived, fn ($q) => $q->where('status', Supplier::STATUS_ARCHIVED))
            ->orderBy('created_at', 'desc')
            ->get();

        return Inertia::render('suppliers/index', [
            'suppliers' => $suppliers,
            'showArchived' => $showArchived,
            'archivedCount' => Supplier::where('status', Supplier::STATUS_ARCHIVED)->count(),
            'statusReasons' => Supplier::STATUS_REASONS,
            'auth' => [
                'user' => auth()->user()
            ]
        ]);
    }

    /**
     * A read-only view of one supplier.
     *
     * The panelists asked for a View action on the supplier cards; there was
     * no detail route at all before this, only index/create/edit.
     */
    public function show(Supplier $supplier): Response
    {
        $supplier->load(['products' => fn ($q) => $q->orderBy('product_name')]);

        return Inertia::render('suppliers/show', [
            'supplier' => $supplier,
            'hasPortalAccess' => $supplier->hasPortalAccess(),
            'auth' => [
                'user' => auth()->user()
            ]
        ]);
    }

    /**
     * Show the form for creating a new supplier.
     */
    public function create(): Response
    {
        return Inertia::render('suppliers/create', [
            'paymentMethods' => Supplier::PAYMENT_METHODS,
            'auth' => [
                'user' => auth()->user()
            ]
        ]);
    }

    /**
     * Store a newly created supplier in storage.
     */
    public function store(Request $request)
    {
        // The forms post '' for untouched optional fields, and 'nullable' only
        // skips real nulls — so blank them out before the rules run.
        foreach (['gcash_name', 'gcash_number', 'gcash_qr'] as $optional) {
            if ($request->input($optional) === '') {
                $request->merge([$optional => null]);
            }
        }

        // Validate the request data
        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'plant_name' => 'nullable|string|max:255',
            'address' => 'required|string|max:255',
            'contact_person' => 'required|string|max:255',
            'contact_number' => ['required', 'string', 'max:20', new PhilippineMobileNumber()],
            // The email identifies the company, not a login. A portal account
            // is provisioned separately through invite(), so this is no longer
            // checked against the users table.
            'email' => 'required|email|unique:suppliers,email',
            'notes' => 'nullable|string',
        ] + $this->paymentRules($request), [
            'email.required' => 'Email address is required.',
            'email.email' => 'Please enter a valid email address.',
            'email.unique' => 'Another supplier already uses this email address.',
        ]);

        try {
            // No password, and no user account. Recording a supplier and
            // giving them a login are separate decisions; the form used to
            // force both at once.
            $supplier = Supplier::create([
                'name' => $validated['name'],
                'plant_name' => $validated['plant_name'] ?? null,
                'address' => $validated['address'],
                'contact_person' => $validated['contact_person'],
                'contact_number' => $validated['contact_number'],
                'gcash_name' => $validated['gcash_name'] ?? null,
                'gcash_number' => $validated['gcash_number'] ?? null,
                'gcash_qr' => $validated['gcash_qr'] ?? null,
                'payment_methods' => $validated['payment_methods'],
                'email' => $validated['email'],
                'notes' => $validated['notes'] ?? null,
                // A new supplier is always active; status moves only through
                // Deactivate or Archive.
                'status' => Supplier::STATUS_ACTIVE,
            ]);

            return redirect()->route('suppliers.index')
                ->with('success', "Supplier added as {$supplier->supplier_code}. Use Invite to give them portal access.");
        } catch (\Exception $e) {
            return redirect()->back()
                ->withInput()
                ->withErrors(['error' => 'Failed to create supplier. Please try again.']);
        }
    }

    /**
     * Show the form for editing the specified supplier.
     */
    public function edit(Supplier $supplier): Response
    {
        return Inertia::render('suppliers/edit', [
            'paymentMethods' => Supplier::PAYMENT_METHODS,
            'supplier' => $supplier,
            'auth' => [
                'user' => auth()->user()
            ]
        ]);
    }

    /**
     * Update the specified supplier in storage.
     */
    public function update(Request $request, Supplier $supplier)
    {
        // The forms post '' for untouched optional fields, and 'nullable' only
        // skips real nulls — so blank them out before the rules run.
        foreach (['gcash_name', 'gcash_number', 'gcash_qr'] as $optional) {
            if ($request->input($optional) === '') {
                $request->merge([$optional => null]);
            }
        }

        $request->validate([
            'name' => 'required|string|max:255',
            'plant_name' => 'nullable|string|max:255',
            'address' => 'required|string|max:255',
            'contact_person' => 'required|string|max:255',
            'contact_number' => ['required', 'string', 'max:20', new PhilippineMobileNumber()],
            'email' => 'nullable|email|max:255',
            'notes' => 'nullable|string',
        ] + $this->paymentRules($request));

        // Only the company details. This used to be $request->all(), which now
        // that status and supplier_code are fillable would let the edit form
        // archive a supplier or rewrite their code without going through the
        // actions that record why.
        $supplier->update($request->only([
            'name', 'plant_name', 'address', 'contact_person', 'contact_number',
            'gcash_name', 'gcash_number', 'gcash_qr', 'email', 'notes',
            'payment_methods',
        ]));

        return redirect()->route('suppliers.index')->with('success', 'Supplier updated successfully.');
    }

    /**
     * Validation for how a supplier is paid.
     *
     * GCash details are demanded only when GCash is one of the methods, and
     * rejected outright when it is not — the form hides the fields, so a value
     * arriving without GCash selected did not come from the form.
     */
    private function paymentRules(Request $request): array
    {
        $acceptsGcash = in_array('gcash', (array) $request->input('payment_methods', []), true);

        return [
            'payment_methods' => ['required', 'array', 'min:1'],
            'payment_methods.*' => [Rule::in(array_keys(Supplier::PAYMENT_METHODS))],
            'gcash_name' => $acceptsGcash
                ? ['required', 'string', 'max:255']
                : ['nullable', 'prohibited'],
            'gcash_number' => $acceptsGcash
                ? ['required', 'string', 'max:20', new PhilippineMobileNumber()]
                : ['nullable', 'prohibited'],
            // The QR is a data URI, not a path; cap it so a huge image cannot
            // be stored. Optional even on GCash: not every supplier has one.
            'gcash_qr' => $acceptsGcash
                ? ['nullable', 'string', 'max:600000']
                : ['nullable', 'prohibited'],
        ];
    }

    /**
     * Take a supplier out of service, keeping everything they own.
     *
     * This replaces a hard delete. supplier_products.supplier_id cascades, so
     * the old destroy() silently wiped a supplier's entire product catalogue
     * and its history along with the row — the panelists flagged it Must Fix.
     */
    public function archive(Request $request, Supplier $supplier)
    {
        $this->authoriseStaff();

        $validated = $request->validate([
            'reason' => 'required|string|max:255',
        ], [
            'reason.required' => 'Select a reason for archiving this supplier.',
        ]);

        $previousStatus = $supplier->status;

        $supplier->update([
            'status' => Supplier::STATUS_ARCHIVED,
            'status_reason' => $validated['reason'],
        ]);

        // A supplier who cannot be ordered from should not be able to sign in
        // either, but the account is suspended rather than deleted so that
        // restoring the supplier restores their access with it.
        if ($supplier->user) {
            $supplier->user->update(['status' => 'archived', 'is_active' => false]);
        }

        $this->logStatusChange($supplier, $previousStatus, Supplier::STATUS_ARCHIVED, $validated['reason']);

        return redirect()->route('suppliers.index')
            ->with('success', "{$supplier->name} archived. Their products and order history are kept.");
    }

    /**
     * Put an archived supplier back into service.
     */
    public function restore(Supplier $supplier)
    {
        $this->authoriseStaff();

        if (! $supplier->isArchived()) {
            return redirect()->back()->with('error', 'That supplier is not archived.');
        }

        $supplier->update([
            'status' => Supplier::STATUS_ACTIVE,
            'status_reason' => null,
        ]);

        if ($supplier->user) {
            $supplier->user->update(['status' => 'active', 'is_active' => true]);
        }

        $this->logStatusChange($supplier, Supplier::STATUS_ARCHIVED, Supplier::STATUS_ACTIVE, 'Restored');

        return redirect()->route('suppliers.index')
            ->with('success', "{$supplier->name} restored.");
    }

    /**
     * Give a supplier access to the portal.
     *
     * Creating the supplier no longer creates an account, so this is where a
     * login comes from. The admin never picks the password: the account is
     * made with a random one and the supplier sets their own through the
     * standard reset link, which is already wired up for the login screen.
     */
    public function invite(Supplier $supplier)
    {
        $this->authoriseStaff();

        // Already has an account: send the link again rather than refusing.
        // The account is created before the email goes out, so a mail failure
        // would otherwise leave the supplier with a login they cannot reach
        // and an Invite button that declines to help.
        if ($supplier->hasPortalAccess()) {
            return $this->sendInvitation($supplier, $supplier->user, isResend: true);
        }

        if ($supplier->isArchived()) {
            return redirect()->back()->with('error', 'An archived supplier cannot be invited.');
        }

        if (! $supplier->email) {
            return redirect()->back()->with('error', 'Add an email address before inviting this supplier.');
        }

        if ($existing = \App\Models\User::where('email', $supplier->email)->first()) {
            // One address, one account. Say whose it is, otherwise the refusal
            // looks like the invite simply failed.
            return redirect()->back()->with(
                'error',
                "{$supplier->email} is already used by another account ({$existing->role}). "
                . "Give this supplier their own email address, then invite them."
            );
        }

        DB::transaction(function () use ($supplier) {
            $user = \App\Models\User::create([
                'name' => $supplier->name,
                'email' => $supplier->email,
                // Never used. The supplier sets their own via the reset link;
                // this only stops the column being empty.
                'password' => Hash::make(Str::password(32)),
                'role' => 'supplier',
                'status' => 'active',
                'email_verified_at' => now(),
            ]);

            $supplier->update(['user_id' => $user->id]);
        });

        \App\Models\Activity::create([
            'user_id' => auth()->id(),
            'action' => 'supplier_invited',
            'description' => auth()->user()?->name . " invited {$supplier->name} ({$supplier->supplier_code}) to the supplier portal.",
            'type' => 'info',
            'ip_address' => request()->ip(),
            'user_agent' => request()->userAgent(),
        ]);

        return $this->sendInvitation($supplier, $supplier->user, isResend: false);
    }

    /**
     * Mint a set-password link and email it with the invitation.
     *
     * The token is built the way this application actually builds them —
     * a random string whose payload lives in the cache, exactly as
     * OtpController::verifyPasswordResetOtp does — because that is the only
     * thing NewPasswordController reads. An earlier version used Laravel's
     * password broker, which writes to the password_reset_tokens table that
     * nothing here ever looks at, so every invitation link was dead on
     * arrival.
     *
     * The payload carries a purpose so the page it opens can say it is
     * setting a password up rather than resetting one.
     */
    private function sendInvitation(Supplier $supplier, \App\Models\User $user, bool $isResend)
    {
        $throttleKey = "supplier_invite_sent_{$supplier->id}";

        if (Cache::has($throttleKey)) {
            return redirect()->back()->with(
                'error',
                'A link was sent to ' . $user->email . ' less than a minute ago. '
                . 'Wait a moment before sending another.'
            );
        }

        $expiresInHours = (int) config('auth.invite_expire_hours', 24);

        try {
            $token = Str::random(60);

            Cache::put("password_reset_{$token}", [
                'email' => $user->email,
                'purpose' => 'invitation',
            ], now()->addHours($expiresInHours));

            Mail::to($user->email)->send(new SupplierInvitationMail(
                supplier: $supplier,
                setPasswordUrl: route('password.reset', ['token' => $token]),
                expiresInHours: $expiresInHours,
                isResend: $isResend,
            ));

            Cache::put($throttleKey, true, now()->addSeconds(60));
        } catch (\Throwable $e) {
            Log::error('Supplier invitation email failed', [
                'supplier_id' => $supplier->id,
                'email' => $user->email,
                'error' => $e->getMessage(),
            ]);

            // The account exists either way, so say so — otherwise this reads
            // as though nothing happened and the admin tries again forever.
            return redirect()->back()->with(
                'error',
                "The portal account for {$supplier->name} exists, but the email could not be sent: "
                . $e->getMessage() . ' Press the button again, or ask them to use Forgot password.'
            );
        }

        return redirect()->back()->with(
            'success',
            $isResend
                ? "Portal link sent again to {$user->email}."
                : "Invitation sent to {$user->email}. They choose their own password from the link."
        );
    }

    /**
     * Record a supplier moving between statuses.
     *
     * Same shape as CustomerController::logStatusChange, so both read the same
     * way in the activity log.
     */
    private function logStatusChange(Supplier $supplier, string $from, string $to, string $reason): void
    {
        \App\Models\Activity::create([
            'user_id' => auth()->id(),
            'action' => 'supplier_status_changed',
            'description' => (auth()->user()?->name ?? 'Staff')
                . " changed {$supplier->name} ({$supplier->supplier_code}) from {$from} to {$to}. Reason: {$reason}",
            'type' => $to === Supplier::STATUS_ARCHIVED ? 'warning' : 'info',
            'ip_address' => request()->ip(),
            'user_agent' => request()->userAgent(),
        ]);
    }

    /**
     * Every route sits in one flat auth group and the project has no role
     * middleware, so endpoints that should be staff-only check for themselves.
     */
    private function authoriseStaff(): void
    {
        if (! auth()->user()?->isStaff()) {
            abort(403);
        }
    }
}
