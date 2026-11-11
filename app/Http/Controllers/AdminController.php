<?php

namespace App\Http\Controllers;

use App\Models\StoredImage;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Inertia\Inertia;
use Symfony\Component\Process\Process;
use Symfony\Component\Process\Exception\ProcessFailedException;
use App\Rules\PhilippineMobileNumber;

class AdminController extends Controller
{
    /**
     * Show admin settings page
     */
    public function settings()
    {
        return Inertia::render('admin/settings', [
            'breadcrumbs' => [
                ['title' => 'Dashboard', 'href' => '/dashboard'],
                ['title' => 'Admin Settings', 'href' => '/admin/settings']
            ],
            'security' => TwoFactorSettingsController::security(auth()->user()),
            'auth' => [
                'user' => auth()->user()
            ]
        ]);
    }

    /**
     * Update admin profile
     */
    public function updateProfile(Request $request)
    {
        $request->validate([
            'name' => ['required', 'string', 'max:255', new \App\Rules\PersonName()],
            // One account per number, like email; your own number is allowed.
            'phone' => ['nullable', 'string', 'max:20', new PhilippineMobileNumber(), \Illuminate\Validation\Rule::unique('users', 'phone')->ignore(auth()->id())],
            'address' => 'nullable|string|max:255',
        ], [
            'phone.unique' => 'This phone number is already used by another account.',
        ]);

        $user = auth()->user();
        $user->update([
            'name' => $request->name,
            'phone' => $request->phone,
            'address' => $request->address,
        ]);

        return redirect()->back()->with('success', 'Profile updated successfully!');
    }

    /**
     * Update admin profile image
     */
    public function updateProfileImage(Request $request)
    {
        $request->validate([
            'profile_image' => 'required|image|mimes:jpeg,png,jpg,gif|max:10240',
        ]);

        $user = auth()->user();

        \Log::info('Profile image upload attempt for user: ' . $user->id);

        if ($request->hasFile('profile_image')) {
            // In the database: the public disk is read-only on Vercel, so the
            // picture was never saved there.
            $old = $user->profile_image;
            $path = StoredImage::store($request->file('profile_image'));
            $user->update(['profile_image' => $path]);
            StoredImage::forget($old);

            \Log::info('Profile image uploaded successfully: ' . $path);
        }

        return redirect()->back()->with('success', 'Profile image updated successfully!');
    }

    /**
     * Download the whole database as one .sql file (App\Services\DatabaseBackup).
     *
     * Sent straight to the browser, not saved on the server first: files
     * written on Vercel do not last. Vercel also caps a response at 4.5 MB, so
     * a browser that accepts gzip gets it compressed (it still saves a .sql).
     */
    public function backup(Request $request, \App\Services\DatabaseBackup $backup)
    {
        try {
            $sql = $backup->sql();
        } catch (\Throwable $e) {
            \Log::error('Backup failed: ' . $e->getMessage());

            return back()->with('error', 'Failed to create backup: ' . $e->getMessage());
        }

        $counts = $backup->counts();
        \App\Models\Activity::create([
            'user_id' => $request->user()->id,
            'action' => 'database_backup',
            'description' => "{$request->user()->name} downloaded a database backup ({$counts['tables']} tables, {$counts['rows']} rows).",
            'type' => 'info',
        ]);

        $headers = [
            'Content-Type' => 'application/sql; charset=UTF-8',
            'Content-Disposition' => 'attachment; filename="' . $backup->filename() . '"',
            'Cache-Control' => 'no-store',
            'Vary' => 'Accept-Encoding',
            'X-Backup-Tables' => (string) $counts['tables'],
            'X-Backup-Rows' => (string) $counts['rows'],
        ];

        if (str_contains((string) $request->header('Accept-Encoding'), 'gzip')) {
            return response(gzencode($sql, 6), 200, $headers + ['Content-Encoding' => 'gzip']);
        }

        return response($sql, 200, $headers);
    }

    /**
     * Start a restore: back up the current database first (the safety copy,
     * kept in the cache and downloadable), and hand out the token the chunks
     * belong to. The file itself comes afterwards, in pieces — see restoreChunk.
     */
    public function restoreStart(Request $request, \App\Services\DatabaseRestore $restore)
    {
        $started = $restore->start();

        \App\Models\Activity::create([
            'user_id' => $request->user()->id,
            'action' => 'database_restore_started',
            'description' => "{$request->user()->name} began restoring a database backup. A safety backup was taken first ({$started['tables']} tables, {$started['rows']} rows).",
            'type' => 'warning',
        ]);

        return response()->json([
            'token' => $started['token'],
            'safety' => ['tables' => $started['tables'], 'rows' => $started['rows']],
            'chunk_size' => \App\Services\DatabaseRestore::CHUNK,
        ]);
    }

    /**
     * One piece of the .sql file (base64 of its raw bytes), in order. Vercel
     * caps a request body at 4.5 MB, so the file arrives in chunks of
     * DatabaseRestore::CHUNK instead of one POST.
     */
    public function restoreChunk(Request $request, \App\Services\DatabaseRestore $restore)
    {
        $data = $request->validate([
            'token' => 'required|string|max:64',
            'index' => 'required|integer|min:0',
            'total' => 'required|integer|min:1',
            'data' => 'required|string',
        ]);

        try {
            $received = $restore->addChunk($data['token'], (int) $data['index'], (int) $data['total'], $data['data']);
        } catch (\InvalidArgumentException|\RuntimeException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        return response()->json(['received' => $received]);
    }

    /**
     * Run the restore: assemble the uploaded file, check it is a backup this
     * system wrote for this database engine, and execute it whole in one
     * transaction. The safety backup stays downloadable whatever happens.
     */
    public function restoreCommit(Request $request, \App\Services\DatabaseRestore $restore)
    {
        $data = $request->validate(['token' => 'required|string|max:64']);

        try {
            $result = $restore->commit($data['token']);
        } catch (\Throwable $e) {
            \Log::error('Restore failed: ' . $e->getMessage());
            \App\Models\Activity::create([
                'user_id' => $request->user()->id,
                'action' => 'database_restore_failed',
                'description' => "{$request->user()->name}'s database restore failed: {$e->getMessage()}",
                'type' => 'error',
            ]);

            return response()->json(['message' => $e->getMessage()], 422);
        }

        \App\Models\Activity::create([
            'user_id' => $request->user()->id,
            'action' => 'database_restore',
            'description' => "{$request->user()->name} restored the database from a backup ({$result['tables']} tables, {$result['rows']} rows, {$result['statements']} statements).",
            'type' => 'warning',
        ]);

        return response()->json([
            'message' => 'Database restored successfully!',
            'tables' => $result['tables'],
            'rows' => $result['rows'],
            'statements' => $result['statements'],
            'safety_url' => route('admin.restore.safety', ['token' => $data['token']]),
        ]);
    }

    /**
     * The safety backup taken when the restore began, so a restore that went
     * wrong can be put back. gzipped (gzcompress), restored by any gzip tool.
     */
    public function restoreSafety(Request $request, string $token, \App\Services\DatabaseRestore $restore)
    {
        $gz = $restore->safety($token);
        if ($gz === null) {
            return back()->with('error', 'That safety backup has expired or does not exist.');
        }

        \App\Models\Activity::create([
            'user_id' => $request->user()->id,
            'action' => 'database_safety_backup_download',
            'description' => "{$request->user()->name} downloaded the safety backup taken before a restore.",
            'type' => 'info',
        ]);

        return response($gz, 200, [
            'Content-Type' => 'application/gzip',
            'Content-Disposition' => 'attachment; filename="' . $restore->safetyFilename($token) . '"',
            'Cache-Control' => 'no-store',
        ]);
    }
}
