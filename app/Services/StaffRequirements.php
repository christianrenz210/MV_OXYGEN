<?php

namespace App\Services;

use App\Models\StaffRequirement;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;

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
     * @param  Collection<int, StaffRequirement>|null  $onFile  preloaded uploads, to avoid a query per staff
     * @return list<array<string, mixed>>
     */
    public function checklist(User $user, ?Collection $onFile = null): array
    {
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
                    'url' => route('admin.staff.requirements.file', [$user->id, $doc->id]),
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
