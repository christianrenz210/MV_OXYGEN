<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Let payment_type hold 'deposit' (config tanks.deposit_plan).
 *
 * The column was created as enum('partial', 'full') on rental_requests,
 * rentals and sales. MySQL keeps that as a native ENUM; Postgres (production)
 * as a varchar with a CHECK constraint named {table}_payment_type_check.
 * 'partial' stays allowed: older requests were paid that way.
 */
return new class extends Migration
{
    private const TABLES = [
        // table => [nullable, default]
        'rental_requests' => [true, null],
        'rentals' => [true, null],
        'sales' => [false, 'full'],
    ];

    public function up(): void
    {
        $this->rebuild(['partial', 'full', 'deposit']);
    }

    public function down(): void
    {
        foreach (array_keys(self::TABLES) as $table) {
            DB::table($table)->where('payment_type', 'deposit')->update(['payment_type' => 'partial']);
        }

        $this->rebuild(['partial', 'full']);
    }

    private function rebuild(array $types): void
    {
        $driver = DB::getDriverName();
        $list = "'" . implode("', '", $types) . "'";

        foreach (self::TABLES as $table => [$nullable, $default]) {
            if ($driver === 'pgsql') {
                DB::statement("ALTER TABLE {$table} DROP CONSTRAINT IF EXISTS {$table}_payment_type_check");
                DB::statement("ALTER TABLE {$table} ADD CONSTRAINT {$table}_payment_type_check CHECK (payment_type IN ({$list}))");
            } elseif (in_array($driver, ['mysql', 'mariadb'], true)) {
                $null = $nullable ? 'NULL' : 'NOT NULL';
                $defaultSql = $default !== null ? " DEFAULT '{$default}'" : '';
                DB::statement("ALTER TABLE {$table} MODIFY payment_type ENUM({$list}) {$null}{$defaultSql}");
            } elseif ($driver === 'sqlite') {
                // SQLite keeps the list in a CHECK it cannot alter; the schema
                // builder rebuilds the table with the new one.
                Schema::table($table, function (Blueprint $t) use ($types, $nullable, $default) {
                    $column = $t->enum('payment_type', $types);
                    $nullable ? $column->nullable() : $column->default($default);
                    $column->change();
                });
            }
        }
    }
};
