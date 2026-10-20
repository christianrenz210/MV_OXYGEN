<?php

namespace App\Http\Controllers;

use App\Models\Activity;
use App\Models\Notification;
use App\Models\StaffRequirement;
use App\Models\StoredImage;
use App\Models\User;
use App\Services\StaffRequirements;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\Response as HttpResponse;

/**
 * My Requirements: a cashier or delivery rider uploads their own documents
 * (the valid ID). An admin then checks and verifies them on Admin → Staff.
 */
class MyRequirementsController extends Controller
{
    public function __construct(private StaffRequirements $requirements)
    {
    }

    public function show(Request $request): Response
    {
        $staff = $this->staff($request);
        $checklist = $this->requirements->checklist(
            $staff,
            $staff->staffRequirements()->with('verifier:id,name')->get(),
            fn (StaffRequirement $doc) => route('my-requirements.file', $doc->id),
        );

        return Inertia::render('staff/my-requirements', [
            'role' => $staff->role,
            'requirements' => $checklist,
            'summary' => $this->requirements->summary($checklist),
        ]);
    }

    public function upload(Request $request, string $requirement): RedirectResponse
    {
        $staff = $this->staff($request);
        [$document, $replaced, $definition] = $this->requirements->store($staff, $requirement, $request);

        $kind = $document->document_type ? " ({$document->document_type})" : '';
        Activity::create([
            'user_id' => $staff->id,
            'action' => 'staff_requirement_uploaded',
            'description' => "{$staff->name} " . ($replaced ? 'replaced' : 'uploaded') . " their {$definition['label']}{$kind}",
            'type' => 'staff',
            'ip_address' => $request->ip(),
            'user_agent' => $request->userAgent(),
        ]);

        // The admins check it against the original, so tell them it is there.
        foreach (User::where('role', 'admin')->get(['id']) as $admin) {
            Notification::create([
                'user_id' => $admin->id,
                'type' => 'info',
                'title' => 'Staff Document Uploaded',
                'message' => "{$staff->name} uploaded their {$definition['label']}{$kind}. Check and verify it.",
                'link' => "/admin/staff/{$staff->id}",
                'read' => false,
            ]);
        }

        return back()->with('success', "{$definition['label']} uploaded. An admin will check and verify it.");
    }

    /** One of the signed-in staff member's own documents, never anyone else's. */
    public function file(Request $request, StaffRequirement $document): HttpResponse
    {
        $staff = $this->staff($request);
        abort_unless($document->user_id === $staff->id, 404);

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

    /** Cashiers and riders only: the roles Admin → Staff manages. */
    private function staff(Request $request): User
    {
        $user = $request->user();
        abort_unless($user && array_key_exists((string) $user->role, (array) config('staff.roles')), 403);

        return $user;
    }
}
