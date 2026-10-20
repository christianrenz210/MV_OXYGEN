<?php

namespace App\Services;

use App\Models\StaffRequirement;
use App\Models\StoredImage;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Validation\Rule;

/**
 * A staff member's requirements checklist: every document their role needs
 * (config/staff.php), with what is on file and whether it still holds.
 *
 * Status per item: missing, expired, expiring (within the configured days),
 * pending (on file, not yet checked by an admin) or verified.
 */
class StaffRequirements
{
    public const MISSING = 'missing';
    public const EXPIRED = 'expired';
    public const EXPIRING = 'expiring';
    public const PENDING = 'pending';
    public const VERIFIED = 'verified';

    /** The requirement definitions that apply to a role, keyed by requirement. */
    public static function forRole(string $role): array
    {
        return array_filter(
            (array) config('staff.requirements', []),
            fn (array $definition) => in_array($role, $definition['roles'] ?? [], true),
        );
    }

    /**
     * Check an upload for one requirement and keep it, replacing any earlier
     * document (whose file is dropped). Staff upload their own; the new one
     * waits for an admin to verify it.
     *
     * @return array{0: StaffRequirement, 1: bool, 2: array} the document, whether it replaced one, the definition
     */
    public function store(User $staff, string $key, Request $request): array
    {
        $definition = self::forRole((string) $staff->role)[$key] ?? abort(404);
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
        $existing = StaffRequirement::where('user_id', $staff->id)->where('requirement', $key)->first();
        $notes = trim((string) ($validated['notes'] ?? ''));

        $document = StaffRequirement::updateOrCreate(
            ['user_id' => $staff->id, 'requirement' => $key],
            [
                'file_path' => StoredImage::store($file),
                'file_name' => mb_substr($file->getClientOriginalName(), 0, 255),
                'mime' => $file->getMimeType(),
                'expires_at' => $validated['expires_at'] ?? null,
                'document_type' => $validated['document_type'] ?? null,
                'notes' => $notes === '' ? null : $notes,
                // A new document has not been looked at yet.
                'verified_at' => null,
                'verified_by' => null,
            ],
        );
        if ($existing) {
            StoredImage::forget($existing->file_path);
        }

        return [$document, (bool) $existing, $definition];
    }

    /**
     * @param  Collection<int, StaffRequirement>|null  $onFile  preloaded uploads, to avoid a query per staff
     * @param  \Closure(StaffRequirement): string|null  $fileUrl  where the document opens; the admin route by default
     * @return list<array<string, mixed>>
     */
    public function checklist(User $user, ?Collection $onFile = null, ?\Closure $fileUrl = null): array
    {
        $fileUrl ??= fn (StaffRequirement $doc) => route('admin.staff.requirements.file', [$user->id, $doc->id]);
        $onFile ??= $user->staffRequirements()->get();
        $byKey = $onFile->keyBy('requirement');
        $today = CarbonImmutable::now('Asia/Manila')->startOfDay();
        $soon = $today->addDays((int) config('staff.expiring_within_days', 30));

        $items = [];
        foreach (self::forRole((string) $user->role) as $key => $definition) {
            /** @var StaffRequirement|null $doc */
            $doc = $byKey->get($key);

            $status = match (true) {
                $doc === null => self::MISSING,
                $doc->expires_at !== null && $doc->expires_at->lt($today) => self::EXPIRED,
                $doc->expires_at !== null && $doc->expires_at->lte($soon) => self::EXPIRING,
                $doc->verified_at === null => self::PENDING,
                default => self::VERIFIED,
            };

            $items[] = [
                'key' => $key,
                'label' => $definition['label'],
                'hint' => $definition['hint'] ?? null,
                'required' => (bool) ($definition['required'] ?? false),
                'expires' => (bool) ($definition['expires'] ?? false),
                // The kinds of document accepted, when there is a choice.
                'types' => array_values((array) ($definition['types'] ?? [])),
                'status' => $status,
                'document' => $doc ? [
                    'id' => $doc->id,
                    'document_type' => $doc->document_type,
                    'file_name' => $doc->file_name,
                    'mime' => $doc->mime,
                    'is_image' => str_starts_with((string) $doc->mime, 'image/'),
                    'expires_at' => $doc->expires_at?->toDateString(),
                    'verified_at' => $doc->verified_at?->timezone('Asia/Manila')->format('M j, Y g:i A'),
                    'verified_by' => $doc->verifier?->name,
                    'uploaded_at' => $doc->updated_at?->timezone('Asia/Manila')->format('M j, Y g:i A'),
                    'notes' => $doc->notes,
                    'url' => $fileUrl($doc),
                ] : null,
            ];
        }

        return $items;
    }

    /**
     * Counts for a row on the Staff list: required items on file and still
     * valid, out of all required items, plus what needs attention.
     */
    public function summary(array $checklist): array
    {
        $required = array_values(array_filter($checklist, fn ($i) => $i['required']));
        $onFile = array_filter($required, fn ($i) => in_array($i['status'], [self::PENDING, self::VERIFIED, self::EXPIRING], true));

        $labels = fn (string $status) => array_values(array_map(
            fn ($i) => $i['label'],
            array_filter($checklist, fn ($i) => $i['status'] === $status && ($i['required'] || $status !== self::MISSING)),
        ));

        return [
            'required_total' => count($required),
            'required_on_file' => count($onFile),
            'complete' => count($required) > 0 && count($onFile) === count($required),
            'missing' => $labels(self::MISSING),
            'expired' => $labels(self::EXPIRED),
            'expiring' => $labels(self::EXPIRING),
            'pending' => $labels(self::PENDING),
        ];
    }
}
