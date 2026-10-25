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
     * Restore database from backup file
     */
    public function restore(Request $request)
    {
        try {
            $request->validate([
                'backup_file' => 'required|file|mimes:sql',
            ]);

            $file = $request->file('backup_file');
            $sqlContent = file_get_contents($file->getPathname());

            \Log::info("Starting database restore from backup file");

            // Split SQL into individual statements
            $statements = $this->splitSqlStatements($sqlContent);

            DB::beginTransaction();

            foreach ($statements as $statement) {
                $statement = trim($statement);
                if (empty($statement) || strpos($statement, '--') === 0) {
                    continue;
                }

                try {
                    DB::statement($statement);
                } catch (\Exception $e) {
                    \Log::warning("Statement failed: " . $statement . " - Error: " . $e->getMessage());
                }
            }

            DB::commit();

            \Log::info("Database restored successfully");

            return back()->with('success', 'Database restored successfully!');

        } catch (\Exception $e) {
            DB::rollBack();
            \Log::error("Restore exception: " . $e->getMessage());
            return back()->with('error', 'Failed to restore database: ' . $e->getMessage());
        }
    }

    /**
     * Split SQL content into individual statements
     */
    private function splitSqlStatements($sql)
    {
        $statements = [];
        $currentStatement = '';
        $delimiter = ';';
        $inString = false;
        $stringChar = '';
        $escaped = false;

        for ($i = 0; $i < strlen($sql); $i++) {
            $char = $sql[$i];

            if ($escaped) {
                $currentStatement .= $char;
                $escaped = false;
                continue;
            }

            if ($char === '\\') {
                $currentStatement .= $char;
                $escaped = true;
                continue;
            }

            if ($inString) {
                $currentStatement .= $char;
                if ($char === $stringChar) {
                    $inString = false;
                }
                continue;
            }

            if ($char === '"' || $char === "'") {
                $inString = true;
                $stringChar = $char;
                $currentStatement .= $char;
                continue;
            }

            if ($char === $delimiter) {
                $statements[] = $currentStatement;
                $currentStatement = '';
                continue;
            }

            $currentStatement .= $char;
        }

        if (!empty($currentStatement)) {
            $statements[] = $currentStatement;
        }

        return $statements;
    }
}
