<?php

namespace App\Http\Controllers;

use App\Models\Activity;
use App\Models\CashierShift;
use App\Models\DeliveryTask;
use App\Models\StaffProfile;
use App\Models\StaffRequirement;
use App\Models\StoredImage;
use App\Models\User;
use App\Rules\PhilippineMobileNumber;
use App\Services\DeliveryDispatch;
use App\Services\StaffRequirements;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Password;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\Response as HttpResponse;

/**
 * Admin → Staff: the cashiers and delivery riders, all on one page, with
 * their details, pre-employment requirements and what they are doing.
 *
 * Until this existed there was no screen for staff at all — accounts could
 * only be made from the console — so an admin could not see who worked the
 * till or rode the deliveries, let alone check their papers.
 */
class StaffController extends Controller
{
    public function __construct(private StaffRequirements $requirements)
    {
    }

    public function index(): Response
    {
        $roles = array_keys((array) config('staff.roles'));

        $staff = User::whereIn('role', $roles)
            ->with(['staffProfile', 'staffRequirements'])
            ->orderByRaw("case when status = 'archived' then 1 else 0 end")
            ->orderBy('role')
            ->orderBy('name')
            ->get();

        $ids = $staff->pluck('id');
        $openShifts = CashierShift::whereNull('ended_at')->whereIn('user_id', $ids)->get()->keyBy('user_id');
        $lastShifts = CashierShift::whereIn('user_id', $ids)->selectRaw('user_id, max(started_at) as last_started')
            ->groupBy('user_id')->pluck('last_started', 'user_id');

        $today = DeliveryDispatch::today()->toDateString();
        $taskStats = DeliveryTask::whereIn('rider_id', $ids)
            ->selectRaw('rider_id')
            ->selectRaw('sum(case when date(scheduled_date) = ? then 1 else 0 end) as today_total', [$today])
            ->selectRaw('sum(case when date(scheduled_date) = ? and status = ? then 1 else 0 end) as today_done', [$today, DeliveryTask::STATUS_COMPLETED])
            ->selectRaw('sum(case when status = ? then 1 else 0 end) as in_progress', [DeliveryTask::STATUS_IN_PROGRESS])
            ->selectRaw('sum(case when status = ? then 1 else 0 end) as completed', [DeliveryTask::STATUS_COMPLETED])
            ->groupBy('rider_id')->get()->keyBy('rider_id');

        $rows = $staff->map(function (User $user) use ($openShifts, $lastShifts, $taskStats) {
            $summary = $this->requirements->summary($this->requirements->checklist($user, $user->staffRequirements));
            $open = $openShifts->get($user->id);
            $tasks = $taskStats->get($user->id);

            return $this->card($user) + [
                'requirements' => $summary,
                'activity' => $user->role === 'cashier'
                    ? [
                        'on_duty' => $open !== null,
                        'shift_code' => $open?->code,
                        'shift_since' => $open?->started_at?->timezone('Asia/Manila')->format('g:i A'),
                        'last_shift' => isset($lastShifts[$user->id])
                            ? \Carbon\Carbon::parse($lastShifts[$user->id])->timezone('Asia/Manila')->format('M j, Y')
                            : null,
                    ]
                    : [
                        'on_duty' => (int) ($tasks->in_progress ?? 0) > 0,
                        'today_total' => (int) ($tasks->today_total ?? 0),
                        'today_done' => (int) ($tasks->today_done ?? 0),
                        'in_progress' => (int) ($tasks->in_progress ?? 0),
                        'completed' => (int) ($tasks->completed ?? 0),
                    ],
            ];
        })->values();

        $active = $rows->where('status', '!=', 'archived');

        return Inertia::render('admin/staff/index', [
            'staff' => $rows,
            'roles' => config('staff.roles'),
            'stats' => [
                'total' => $active->count(),
                'cashiers' => $active->where('role', 'cashier')->count(),
                'riders' => $active->where('role', 'rider')->count(),
                'on_duty' => $active->filter(fn ($r) => $r['activity']['on_duty'])->count(),
                'incomplete' => $active->filter(fn ($r) => ! $r['requirements']['complete'])->count(),
            ],
            'breadcrumbs' => [
                ['title' => 'Dashboard', 'href' => '/dashboard'],
                ['title' => 'Staff', 'href' => '/admin/staff'],
            ],
        ]);
    }

    public function show(User $staff): Response
    {
        $this->ensureStaff($staff);
        $staff->load(['staffProfile', 'staffRequirements.verifier']);
        $profile = $staff->staffProfile;

        return Inertia::render('admin/staff/show', [
            'staff' => $this->card($staff) + [
                'first_name' => $staff->first_name,
                'middle_name' => $staff->middle_name,
                'last_name' => $staff->last_name,
                'suffix' => $staff->suffix,
                'profile' => [
                    'address' => $profile?->address,
                    'birthdate' => $profile?->birthdate?->toDateString(),
                    'date_hired' => $profile?->date_hired?->toDateString(),
                    'emergency_contact_name' => $profile?->emergency_contact_name,
                    'emergency_contact_number' => $profile?->emergency_contact_number,
                    'sss_no' => $profile?->sss_no,
                    'philhealth_no' => $profile?->philhealth_no,
                    'pagibig_no' => $profile?->pagibig_no,
                    'tin_no' => $profile?->tin_no,
                    'license_no' => $profile?->license_no,
                    'license_expiry' => $profile?->license_expiry?->toDateString(),
                    'vehicle_type' => $profile?->vehicle_type,
                    'plate_no' => $profile?->plate_no,
                    'notes' => $profile?->notes,
                ],
            ],
            'requirements' => $this->requirements->checklist($staff, $staff->staffRequirements),
            'activity' => $staff->role === 'cashier' ? $this->cashierActivity($staff) : $this->riderActivity($staff),
            'breadcrumbs' => [
                ['title' => 'Dashboard', 'href' => '/dashboard'],
                ['title' => 'Staff', 'href' => '/admin/staff'],
                ['title' => $staff->name, 'href' => "/admin/staff/{$staff->id}"],
            ],
        ]);
    }

    /** Add Staff: a cashier or rider account, ready to sign in. */
    public function store(Request $request): RedirectResponse
    {
        $validated = $request->validate($this->nameRules() + [
            'email' => ['required', 'string', 'lowercase', 'email', 'max:255', Rule::unique('users', 'email')],
            'phone' => ['nullable', 'string', 'max:20', new PhilippineMobileNumber(), Rule::unique('users', 'phone')],
            'role' => ['required', Rule::in(array_keys((array) config('staff.roles')))],
            'password' => ['required', 'confirmed', 'regex:/^\S+$/', Password::min(8)->letters()->numbers()],
            'date_hired' => ['nullable', 'date'],
        ], $this->messages());

        $user = User::create([
            'name' => $this->composeName($validated),
            'first_name' => trim($validated['first_name']),
            'middle_name' => $this->clean($validated['middle_name'] ?? null),
            'last_name' => trim($validated['last_name']),
            'suffix' => $this->clean($validated['suffix'] ?? null),
            'email' => $validated['email'],
            'phone' => $validated['phone'] ?? null,
            'password' => Hash::make($validated['password']),
            'role' => $validated['role'],
            'status' => 'active',
        ]);
        // Made by an admin who knows them: no emailed code to prove the address.
        $user->forceFill(['email_verified_at' => now()])->save();

        StaffProfile::create(['user_id' => $user->id, 'date_hired' => $validated['date_hired'] ?? null]);

        $this->log('staff_created', "Added {$this->roleLabel($user)} {$user->name} ({$user->email})", $user);

        return redirect()->route('admin.staff.show', $user)->with('success', "{$user->name} was added. They can now sign in with the password you set.");
    }

    public function update(Request $request, User $staff): RedirectResponse
    {
        $this->ensureStaff($staff);

        $validated = $request->validate($this->nameRules() + [
            'email' => ['required', 'string', 'lowercase', 'email', 'max:255', Rule::unique('users', 'email')->ignore($staff->id)],
            'phone' => ['nullable', 'string', 'max:20', new PhilippineMobileNumber(), Rule::unique('users', 'phone')->ignore($staff->id)],
            'address' => ['nullable', 'string', 'max:255'],
            'birthdate' => ['nullable', 'date', 'before:today'],
            'date_hired' => ['nullable', 'date'],
            'emergency_contact_name' => ['nullable', 'string', 'max:150'],
            'emergency_contact_number' => ['nullable', 'string', 'max:20', new PhilippineMobileNumber()],
            'sss_no' => ['nullable', 'string', 'max:30', 'regex:/^[0-9\- ]+$/'],
            'philhealth_no' => ['nullable', 'string', 'max:30', 'regex:/^[0-9\- ]+$/'],
            'pagibig_no' => ['nullable', 'string', 'max:30', 'regex:/^[0-9\- ]+$/'],
            'tin_no' => ['nullable', 'string', 'max:30', 'regex:/^[0-9\- ]+$/'],
            'license_no' => ['nullable', 'string', 'max:40'],
            'license_expiry' => ['nullable', 'date'],
            'vehicle_type' => ['nullable', 'string', 'max:60'],
            'plate_no' => ['nullable', 'string', 'max:20'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ], $this->messages());

        $staff->update([
            'name' => $this->composeName($validated),
            'first_name' => trim($validated['first_name']),
            'middle_name' => $this->clean($validated['middle_name'] ?? null),
            'last_name' => trim($validated['last_name']),
            'suffix' => $this->clean($validated['suffix'] ?? null),
            'email' => $validated['email'],
            'phone' => $validated['phone'] ?? null,
        ]);

        $profileFields = collect($validated)->only([
            'address', 'birthdate', 'date_hired', 'emergency_contact_name', 'emergency_contact_number',
            'sss_no', 'philhealth_no', 'pagibig_no', 'tin_no', 'notes',
        ]);
        // The licence and vehicle belong to riders only.
        if ($staff->role === 'rider') {
            $profileFields = $profileFields->merge(collect($validated)->only(['license_no', 'license_expiry', 'vehicle_type', 'plate_no']));
        }
        StaffProfile::updateOrCreate(['user_id' => $staff->id], $profileFields->map(fn ($v) => $this->clean($v))->all());

        $this->log('staff_updated', "Updated the details of {$this->roleLabel($staff)} {$staff->name}", $staff);

        return back()->with('success', 'Staff details saved.');
    }

    public function archive(Request $request, User $staff): RedirectResponse
    {
        $this->ensureStaff($staff);
        $reason = $request->validate(['reason' => ['required', 'string', 'max:255']], [
            'reason.required' => 'Give a reason for archiving this staff account.',
        ])['reason'];

        $staff->update(['status' => 'archived']);
        $this->log('staff_archived', "Archived {$this->roleLabel($staff)} {$staff->name} — reason: {$reason}", $staff);

        return back()->with('success', "{$staff->name} is archived and can no longer sign in.");
    }

    public function restore(User $staff): RedirectResponse
    {
        $this->ensureStaff($staff);
        $staff->update(['status' => 'active']);
        $this->log('staff_restored', "Restored {$this->roleLabel($staff)} {$staff->name}", $staff);

        return back()->with('success', "{$staff->name} can sign in again.");
    }

    /** Put a document on file for one requirement, replacing any earlier one. */
    public function uploadRequirement(Request $request, User $staff, string $requirement): RedirectResponse
    {
        $this->ensureStaff($staff);
        $definition = StaffRequirements::forRole($staff->role)[$requirement] ?? abort(404);

        $types = array_values((array) ($definition['types'] ?? []));

        $validated = $request->validate([
            'file' => ['required', 'file', 'mimes:jpg,jpeg,png,webp,pdf', 'max:10240'],
            'expires_at' => [Rule::requiredIf((bool) ($definition['expires'] ?? false)), 'nullable', 'date'],
            // Which ID it is, from the list, when the requirement offers one.
            'document_type' => $types ? ['required', Rule::in($types)] : ['prohibited'],
            'notes' => ['nullable', 'string', 'max:500'],
        ], [
            'file.required' => 'Choose the scanned document or a photo of it.',
            'file.mimes' => 'Upload a JPG, PNG, WEBP or PDF file.',
            'file.max' => 'The file must be 10 MB or smaller.',
            'expires_at.required' => "Enter the date this {$definition['label']} is valid until.",
            'document_type.required' => 'Choose which ID this is.',
            'document_type.in' => 'Choose an ID from the list.',
        ]);

        $file = $request->file('file');
        $existing = StaffRequirement::where('user_id', $staff->id)->where('requirement', $requirement)->first();

        StaffRequirement::updateOrCreate(
            ['user_id' => $staff->id, 'requirement' => $requirement],
            [
                'file_path' => StoredImage::store($file),
                'file_name' => mb_substr($file->getClientOriginalName(), 0, 255),
                'mime' => $file->getMimeType(),
                'expires_at' => $validated['expires_at'] ?? null,
                'document_type' => $validated['document_type'] ?? null,
                'notes' => $this->clean($validated['notes'] ?? null),
                // A new document has not been looked at yet.
                'verified_at' => null,
                'verified_by' => null,
            ],
        );
        if ($existing) {
            StoredImage::forget($existing->file_path);
        }

        $kind = isset($validated['document_type']) ? " ({$validated['document_type']})" : '';
        $this->log('staff_requirement_uploaded', ($existing ? 'Replaced' : 'Added') . " the {$definition['label']}{$kind} of {$staff->name}", $staff);

        return back()->with('success', "{$definition['label']} saved.");
    }

    /** An admin has checked the document against the original: mark it, or take the mark back. */
    public function toggleVerified(User $staff, StaffRequirement $document): RedirectResponse
    {
        $this->ensureOwns($staff, $document);
        $label = $this->requirementLabel($staff, $document);

        if ($document->verified_at) {
            $document->update(['verified_at' => null, 'verified_by' => null]);
            $this->log('staff_requirement_unverified', "Unmarked the {$label} of {$staff->name} as verified", $staff);

            return back()->with('success', "{$label} is no longer marked as verified.");
        }

        $document->update(['verified_at' => now(), 'verified_by' => auth()->id()]);
        $this->log('staff_requirement_verified', "Verified the {$label} of {$staff->name}", $staff);

        return back()->with('success', "{$label} verified.");
    }

    public function deleteRequirement(User $staff, StaffRequirement $document): RedirectResponse
    {
        $this->ensureOwns($staff, $document);
        $label = $this->requirementLabel($staff, $document);

        StoredImage::forget($document->file_path);
        $document->delete();
        $this->log('staff_requirement_removed', "Removed the {$label} of {$staff->name}", $staff);

        return back()->with('success', "{$label} removed.");
    }

    /**
     * The document itself, for admins only. These are IDs and clearances, so
     * they never go through the public /storage route and are not cached.
     */
    public function file(User $staff, StaffRequirement $document): HttpResponse
    {
        $this->ensureOwns($staff, $document);
        $stored = StoredImage::forPath($document->file_path);
        abort_unless($stored, 404);

        $name = str_replace(['"', "\r", "\n"], '', (string) ($document->file_name ?: 'document'));

        return response(base64_decode($stored->data), 200, [
            'Content-Type' => $stored->mime,
            'Content-Disposition' => 'inline; filename="' . $name . '"',
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    // ------------------------------------------------------------------

    /** What every view of a staff member shows. */
    private function card(User $user): array
    {
        return [
            'id' => $user->id,
            'code' => 'STF-' . str_pad((string) $user->id, 4, '0', STR_PAD_LEFT),
            'name' => $user->name,
            'email' => $user->email,
            'phone' => $user->phone,
            'role' => $user->role,
            'role_label' => $this->roleLabel($user),
            'status' => $user->status ?: 'active',
            'profile_image' => $user->profile_image,
            'date_hired' => $user->staffProfile?->date_hired?->toDateString(),
            'joined' => $user->created_at?->timezone('Asia/Manila')->format('M j, Y'),
        ];
    }

    private function cashierActivity(User $user): array
    {
        $shifts = CashierShift::where('user_id', $user->id)->latest('started_at')->limit(15)->get();

        return [
            'type' => 'cashier',
            'total_shifts' => CashierShift::where('user_id', $user->id)->count(),
            'open_shift' => $shifts->first(fn ($s) => $s->ended_at === null)?->code,
            'shifts' => $shifts->map(fn (CashierShift $s) => [
                'code' => $s->code,
                'started_at' => $s->started_at->timezone('Asia/Manila')->format('M j, Y g:i A'),
                'ended_at' => $s->ended_at?->timezone('Asia/Manila')->format('g:i A'),
                'opening_cash' => (float) $s->opening_cash,
                'counted_cash' => $s->counted_cash !== null ? (float) $s->counted_cash : null,
                'difference' => $s->difference !== null ? (float) $s->difference : null,
                'start_selfie' => $s->start_selfie,
            ])->values(),
        ];
    }

    private function riderActivity(User $user): array
    {
        $tasks = DeliveryTask::where('rider_id', $user->id)
            ->with('rentalRequest.customer:id,name')
            ->latest('scheduled_date')->latest('id')
            ->limit(15)->get();

        return [
            'type' => 'rider',
            'completed' => DeliveryTask::where('rider_id', $user->id)->where('status', DeliveryTask::STATUS_COMPLETED)->count(),
            'failed' => DeliveryTask::where('rider_id', $user->id)->where('status', DeliveryTask::STATUS_FAILED)->count(),
            'open' => DeliveryTask::where('rider_id', $user->id)->open()->count(),
            'tasks' => $tasks->map(fn (DeliveryTask $t) => [
                'code' => $t->code,
                'type' => $t->type,
                'status' => $t->status,
                'scheduled_date' => $t->scheduled_date?->format('M j, Y'),
                'completed_at' => $t->completed_at?->timezone('Asia/Manila')->format('M j, Y g:i A'),
                'customer' => $t->rentalRequest?->customer?->name,
                'rental_request_id' => $t->rental_request_id,
            ])->values(),
        ];
    }

    private function ensureStaff(User $user): void
    {
        abort_unless(array_key_exists((string) $user->role, (array) config('staff.roles')), 404);
    }

    private function ensureOwns(User $staff, StaffRequirement $document): void
    {
        $this->ensureStaff($staff);
        abort_unless($document->user_id === $staff->id, 404);
    }

    private function requirementLabel(User $staff, StaffRequirement $document): string
    {
        return StaffRequirements::forRole($staff->role)[$document->requirement]['label'] ?? $document->requirement;
    }

    private function roleLabel(User $user): string
    {
        return (string) (config("staff.roles.{$user->role}") ?? ucfirst((string) $user->role));
    }

    private function nameRules(): array
    {
        return [
            'first_name' => ['required', 'string', 'max:100'],
            'middle_name' => ['nullable', 'string', 'max:100'],
            'last_name' => ['required', 'string', 'max:100'],
            'suffix' => ['nullable', 'string', 'max:20'],
        ];
    }

    private function messages(): array
    {
        return [
            'first_name.required' => 'Enter the first name.',
            'last_name.required' => 'Enter the last name.',
            'email.unique' => 'This email address is already used by another account.',
            'phone.unique' => 'This phone number is already used by another account.',
            'password.regex' => 'The password must not contain spaces.',
            'role.in' => 'Choose Cashier or Delivery Rider.',
            'sss_no.regex' => 'Use numbers and dashes only.',
            'philhealth_no.regex' => 'Use numbers and dashes only.',
            'pagibig_no.regex' => 'Use numbers and dashes only.',
            'tin_no.regex' => 'Use numbers and dashes only.',
        ];
    }

    /** Same assembly as sign-up: blank optional parts are skipped. */
    private function composeName(array $parts): string
    {
        return collect([$parts['first_name'] ?? null, $parts['middle_name'] ?? null, $parts['last_name'] ?? null, $parts['suffix'] ?? null])
            ->map(fn ($p) => $this->clean($p))
            ->filter()
            ->implode(' ');
    }

    private function clean(mixed $value): mixed
    {
        if (! is_string($value)) {
            return $value;
        }
        $value = trim($value);

        return $value === '' ? null : $value;
    }

    private function log(string $action, string $description, User $subject): void
    {
        Activity::create([
            'user_id' => auth()->id(),
            'action' => $action,
            'description' => $description,
            'type' => 'staff',
            'ip_address' => request()->ip(),
            'user_agent' => request()->userAgent(),
        ]);
    }
}
