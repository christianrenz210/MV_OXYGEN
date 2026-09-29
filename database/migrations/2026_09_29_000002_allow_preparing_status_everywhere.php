<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Let rental_requests.status hold 'preparing' on every database.
 *
 * 2026_09_11_000004 added 'preparing' to the MySQL enum and did nothing on
 * any other driver. Production is Postgres, where an April migration had put
 * a CHECK constraint on the column listing the allowed statuses; that list
 * was never given 'preparing'. The migration is recorded as applied there,
 * yet "Start Preparing" on the rentals page fails the constraint. A fresh
 * MariaDB build carries the same constraint and fails the same way.
 *
 * The constraint is rebuilt with the full list the app uses.
 */
return new class extends Migration
{
    private const STATUSES = ['pending', 'approved', 'preparing', 'in_transit', 'delivered', 'rejected', 'completed', 'canceled'];

    public function up(): void
    {
        $this->rebuild(self::STATUSES);
    }

    public function down(): void
    {
        DB::table('rental_requests')->where('status', 'preparing')->update(['status' => 'approved']);
        $this->rebuild(array_values(array_diff(self::STATUSES, ['preparing'])));
    }

    private function rebuild(array $statuses): void
    {
        $driver = DB::getDriverName();

        // SQLite never enforced the list; nothing to change.
        if (! in_array($driver, ['pgsql', 'mysql', 'mariadb'], true)) {
            return;
        }

        try {
            DB::statement('ALTER TABLE rental_requests DROP CONSTRAINT IF EXISTS rental_requests_status_check');
        } catch (\Throwable $e) {
            // MySQL before 8.0.19 has no DROP CONSTRAINT; it also never had the check.
        }

        $list = "'" . implode("', '", $statuses) . "'";
        DB::statement("ALTER TABLE rental_requests ADD CONSTRAINT rental_requests_status_check CHECK (status IN ({$list}))");
    }
};
