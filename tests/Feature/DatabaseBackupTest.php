<?php

use App\Models\Activity;
use App\Models\Customer;
use App\Models\User;
use App\Services\DatabaseBackup;
use Illuminate\Support\Facades\DB;

/**
 * Admin → Settings → Database Backup: every table, structure and rows, as one
 * .sql download. Tested on SQLite (the test database); the live PostgreSQL
 * dialect is written by the same service from the pg catalog.
 */

beforeEach(function () {
    $this->admin = User::factory()->create(['role' => 'admin', 'name' => 'Admin Owner']);
    Customer::create(['name' => "Ma'am O'Neil \ Test", 'contact_number' => '+639171234567', 'address' => 'Bago', 'status' => 'active', 'join_date' => now()]);
    DB::table('cache')->insert(['key' => 'secret-cache', 'value' => 'x', 'expiration' => 0]);
});

it('downloads every table with its rows as one .sql file', function () {
    $response = $this->actingAs($this->admin)->get('/admin/backup');

    $response->assertOk()
        ->assertHeader('Content-Type', 'application/sql; charset=UTF-8')
        ->assertHeader('Cache-Control', 'no-store, private');
    expect($response->headers->get('Content-Disposition'))->toMatch('/^attachment; filename="mv-oxygen-backup_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.sql"$/');

    $sql = $response->getContent();
    expect($sql)
        ->toContain('-- MV Oxygen Trading database backup')
        ->toContain('CREATE TABLE "rental_requests"')
        ->toContain('CREATE TABLE "customers"')
        ->toContain('INSERT INTO "users"')
        ->toContain("Ma''am O''Neil")
        // Throwaway state is left out.
        ->not->toContain('CREATE TABLE "cache"')
        ->not->toContain('CREATE TABLE "sessions"')
        ->not->toContain('secret-cache');

    // Every other table is in it.
    $tables = collect(DB::select("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'"))
        ->pluck('name')->diff(DatabaseBackup::SKIPPED);
    foreach ($tables as $table) {
        expect($sql)->toContain('DROP TABLE IF EXISTS "' . $table . '"');
    }
    expect((int) $response->headers->get('X-Backup-Tables'))->toBe($tables->count());

    expect(Activity::where('action', 'database_backup')->sole()->description)->toContain('Admin Owner downloaded a database backup');
});

it('restores into an empty database with the same rows', function () {
    $sql = $this->actingAs($this->admin)->get('/admin/backup')->getContent();

    config(['database.connections.restore_check' => ['driver' => 'sqlite', 'database' => ':memory:', 'prefix' => '', 'foreign_key_constraints' => false]]);
    $restored = DB::connection('restore_check');
    $restored->unprepared($sql);

    foreach (['users', 'customers', 'migrations', 'tank_types'] as $table) {
        expect($restored->table($table)->count())->toBe(DB::table($table)->count(), "row count of {$table}");
    }
    expect($restored->table('customers')->value('name'))->toBe("Ma'am O'Neil \ Test");
});

it('sends it compressed to a browser that accepts gzip, still as a .sql file', function () {
    $response = $this->actingAs($this->admin)->get('/admin/backup', ['Accept-Encoding' => 'gzip, deflate, br']);

    $response->assertOk()->assertHeader('Content-Encoding', 'gzip');
    expect($response->headers->get('Content-Disposition'))->toEndWith('.sql"');
    expect(gzdecode($response->getContent()))->toContain('CREATE TABLE "customers"');
});

it('is for the admin only', function () {
    foreach (['user', 'cashier', 'rider'] as $role) {
        $this->actingAs(User::factory()->create(['role' => $role]))->get('/admin/backup')->assertForbidden();
    }
    auth()->logout();
    $this->get('/admin/backup')->assertRedirect('/login');
});
