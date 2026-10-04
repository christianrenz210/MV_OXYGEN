<?php

use App\Services\ServerErrorPage;
use Illuminate\Database\QueryException;

/**
 * Production talks to Supabase through its connection pooler. Named prepared
 * statements collided there under bursts and pages failed with 500
 * (postgres_logs, 3 and 4 Oct). The pgsql connection now sends unnamed
 * statements, and any leftover collision gets the "busy" page.
 */

it('sends unnamed statements to Postgres where the driver allows it', function () {
    $options = config('database.connections.pgsql.options');

    if (defined('PDO::PGSQL_ATTR_DISABLE_PREPARES')) {
        expect($options)->toBe([PDO::PGSQL_ATTR_DISABLE_PREPARES => true]);
    } else {
        // No pdo_pgsql here (the laptop runs MySQL): nothing to set.
        expect($options)->toBe([]);
    }

    $config = file_get_contents(config_path('database.php'));
    expect($config)->toContain("'options' => defined('PDO::PGSQL_ATTR_DISABLE_PREPARES') && env('DB_PGSQL_DISABLE_PREPARES', true)")
        ->not->toContain('ATTR_EMULATE_PREPARES =>');
});

it('treats a pooler mix-up as "busy", not as a broken page', function (string $message) {
    $e = new QueryException('pgsql', 'select * from "sessions" where "id" = ?', [], new PDOException($message));

    expect(ServerErrorPage::databaseBusy($e))->toBeTrue();
})->with([
    'does not exist' => 'SQLSTATE[26000]: Invalid sql statement name: 7 ERROR: prepared statement "pdo_stmt_00000003" does not exist',
    'already exists' => 'SQLSTATE[42P05]: Duplicate prepared statement: 7 ERROR: prepared statement "pdo_stmt_0000000a" already exists',
    'aborted' => 'SQLSTATE[25P02]: In failed sql transaction: 7 ERROR: current transaction is aborted, commands ignored until end of transaction block',
]);

it('still reports an ordinary SQL mistake as an error', function () {
    $e = new QueryException('pgsql', 'select nope from users', [], new PDOException('SQLSTATE[42703]: Undefined column: 7 ERROR: column "nope" does not exist'));

    expect(ServerErrorPage::databaseBusy($e))->toBeFalse();
});
