<?php

use App\Models\Activity;
use App\Models\Customer;
use App\Models\User;
use Illuminate\Support\Facades\DB;

/**
 * Admin → Settings → Restore Backup, uploaded in chunks (Vercel caps a
 * request body at 4.5 MB, so a whole file in one POST is refused) and run
 * whole in one transaction, with a safety backup of the database taken
 * before anything is touched. Tested on SQLite, the test database; the
 * PostgreSQL dialect of the live site is checked by the same header rule.
 */

beforeEach(function () {
    $this->admin = User::factory()->create(['role' => 'admin', 'name' => 'Admin Owner']);
    Customer::create(['name' => "Ma'am O'Neil \ Test", 'contact_number' => '+639171234567', 'address' => 'Bago', 'status' => 'active', 'join_date' => now()]);
});

/** The dump of the test database, as the restore UI would send it. */
function backupDump(): string
{
    return test()->actingAs(test()->admin)->get('/admin/backup')->getContent();
}

it('restores a chunked upload into the same rows, with a safety backup left behind', function () {
    $sql = backupDump();
    $countsBefore = collect(['users', 'customers', 'migrations', 'tank_types'])->mapWithKeys(fn ($t) => [$t => DB::table($t)->count()])->all();
    $first = strlen($sql) > 3 ? substr($sql, 0, intdiv(strlen($sql), 3)) : $sql;
    $second = substr($sql, strlen($first));

    $start = $this->actingAs($this->admin)->postJson('/admin/restore/start', [])->assertOk()->json();
    expect($start['token'])->toBeString();

    $this->postJson('/admin/restore/chunk', ['token' => $start['token'], 'index' => 0, 'total' => 2, 'data' => base64_encode($first)])->assertOk();
    $this->postJson('/admin/restore/chunk', ['token' => $start['token'], 'index' => 1, 'total' => 2, 'data' => base64_encode($second)])->assertOk();

    $this->postJson('/admin/restore/commit', ['token' => $start['token']])->assertOk()->json();

    foreach ($countsBefore as $table => $count) {
        expect(DB::table($table)->count())->toBe($count, "row count of {$table}");
    }
    expect(DB::table('customers')->where('contact_number', '+639171234567')->value('name'))->toBe("Ma'am O'Neil \ Test");

    // The safety backup is there and gzips back into the old database.
    $gz = app(\App\Services\DatabaseRestore::class)->safety($start['token']);
    expect($gz)->not->toBeNull()
        ->and(gzuncompress($gz))->toContain("Ma''am O''Neil");

    expect(Activity::where('action', 'database_restore')->sole()->description)->toContain('Admin Owner restored the database');
});

it('runs a file that is not what it says it is', function () {
    $start = $this->actingAs($this->admin)->postJson('/admin/restore/start', [])->assertOk()->json();

    $bogus = base64_encode("DROP TABLE users;\nDROP TABLE customers;");
    $this->postJson('/admin/restore/chunk', ['token' => $start['token'], 'index' => 0, 'total' => 1, 'data' => $bogus])->assertOk();

    $this->postJson('/admin/restore/commit', ['token' => $start['token']])
        ->assertStatus(422)
        ->json();

    expect(DB::table('users')->count())->toBe(1)
        ->and(DB::table('customers')->count())->toBe(1);
});

it('refuses a backup written for another database engine', function () {
    $start = $this->actingAs($this->admin)->postJson('/admin/restore/start', [])->assertOk()->json();

    $mysql = "-- MV Oxygen Trading database backup\n-- Database: mv_oxygen (mysql)\nCREATE TABLE \"users\" (id integer);";
    $this->postJson('/admin/restore/chunk', ['token' => $start['token'], 'index' => 0, 'total' => 1, 'data' => base64_encode($mysql)])->assertOk();

    $this->postJson('/admin/restore/commit', ['token' => $start['token']])->assertStatus(422);
});

it('refuses a chunk that skips ahead or arrives twice', function () {
    $start = $this->actingAs($this->admin)->postJson('/admin/restore/start', [])->assertOk()->json();

    $this->postJson('/admin/restore/chunk', ['token' => $start['token'], 'index' => 1, 'total' => 3, 'data' => base64_encode('x')])->assertStatus(422);
    $this->postJson('/admin/restore/chunk', ['token' => $start['token'], 'index' => 0, 'total' => 3, 'data' => base64_encode('x')])->assertOk();
    $this->postJson('/admin/restore/chunk', ['token' => $start['token'], 'index' => 0, 'total' => 3, 'data' => base64_encode('x')])->assertStatus(422);
});

it('sends the safety backup back as a download', function () {
    $start = $this->actingAs($this->admin)->postJson('/admin/restore/start', [])->assertOk()->json();

    $this->get('/admin/restore/safety/' . $start['token'])
        ->assertOk()
        ->assertHeader('Content-Type', 'application/gzip');
    expect(gzuncompress($this->get('/admin/restore/safety/' . $start['token'])->getContent()))->toContain('CREATE TABLE "customers"');
});

it('is for the admin only', function () {
    $this->actingAs(User::factory()->create(['role' => 'user']))->postJson('/admin/restore/start', [])->assertForbidden();
    auth()->logout();
    $this->postJson('/admin/restore/start', [])->assertUnauthorized();
});

