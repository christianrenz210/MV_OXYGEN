<?php

namespace App\Services;

use Illuminate\Database\Connection;
use Illuminate\Support\Facades\DB;

/**
 * Admin → Settings → Database Backup: every table of the app's database, its
 * structure and its rows, as one .sql file to download.
 *
 * The old backup ran MySQL's SHOW TABLES / SHOW CREATE TABLE, which the live
 * database (PostgreSQL on Supabase) does not have, and saved the file to the
 * server's disk first, which does not last on Vercel. This writes the SQL in
 * the dialect of the database it reads:
 *
 *  - pgsql: tables, columns, defaults and sequences from the catalog; rows as
 *    INSERTs; then sequences set past the highest id, primary/unique/check
 *    and foreign keys, and indexes. One transaction, so it restores whole or
 *    not at all (psql or the Supabase SQL editor).
 *  - mysql: SHOW CREATE TABLE and INSERTs, foreign key checks off (localhost).
 *  - sqlite: the stored CREATE statements and INSERTs (the test suite).
 *
 * Every table is included except the ones that only hold throwaway state:
 * the cache and the open login sessions.
 */
class DatabaseBackup
{
    /** Not data: rebuilt as the app runs, and restoring sessions would restore old logins. */
    public const SKIPPED = ['cache', 'cache_locks', 'sessions'];

    /** Rows per INSERT statement. */
    private const BATCH = 200;

    private Connection $db;

    private string $driver;

    /** @var array{tables: int, rows: int} */
    private array $counts = ['tables' => 0, 'rows' => 0];

    public function __construct(?Connection $db = null)
    {
        $this->db = $db ?? DB::connection();
        $this->driver = $this->db->getDriverName();
    }

    public function filename(): string
    {
        return 'mv-oxygen-backup_' . now('Asia/Manila')->format('Y-m-d_H-i-s') . '.sql';
    }

    /** @return array{tables: int, rows: int} what the last sql() call wrote. */
    public function counts(): array
    {
        return $this->counts;
    }

    public function sql(): string
    {
        $this->counts = ['tables' => 0, 'rows' => 0];
        $tables = array_values(array_diff($this->tables(), self::SKIPPED));

        $body = match ($this->driver) {
            'pgsql' => $this->postgres($tables),
            'mysql', 'mariadb' => $this->mysql($tables),
            'sqlite' => $this->sqlite($tables),
            default => throw new \RuntimeException("Backups are not supported for the {$this->driver} database driver."),
        };

        return "-- MV Oxygen Trading database backup\n"
            . '-- Database: ' . $this->db->getDatabaseName() . " ({$this->driver})\n"
            . '-- Generated: ' . now('Asia/Manila')->format('F j, Y g:i:s A') . " (Asia/Manila)\n"
            . "-- Tables: {$this->counts['tables']}, rows: {$this->counts['rows']}\n"
            . '-- Not included (throwaway state): ' . implode(', ', self::SKIPPED) . "\n"
            . "-- Restoring replaces these tables with the contents of this file.\n\n"
            . $body;
    }

    /** @return list<string> */
    private function tables(): array
    {
        return match ($this->driver) {
            'pgsql' => array_column($this->db->select('SELECT tablename FROM pg_tables WHERE schemaname = current_schema() ORDER BY tablename'), 'tablename'),
            'mysql', 'mariadb' => array_map(fn ($row) => array_values((array) $row)[0], $this->db->select('SHOW FULL TABLES WHERE Table_type = \'BASE TABLE\'')),
            'sqlite' => array_column($this->db->select("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"), 'name'),
            default => [],
        };
    }

    // ----- PostgreSQL -----------------------------------------------------

    /** @param list<string> $tables */
    private function postgres(array $tables): string
    {
        $out = "SET client_encoding = 'UTF8';\nSET standard_conforming_strings = on;\n\nBEGIN;\n\n";

        if ($tables) {
            $out .= '-- Drop what is there, so the backup restores over an existing database.' . "\n";
            $out .= 'DROP TABLE IF EXISTS ' . implode(', ', array_map(fn ($t) => $this->ident($t), $tables)) . " CASCADE;\n\n";
        }

        $columns = [];
        $sequences = [];
        $structure = '';
        foreach ($tables as $table) {
            $columns[$table] = $this->db->select(
                'SELECT a.attname AS name, format_type(a.atttypid, a.atttypmod) AS type, a.attnotnull AS not_null,
                        pg_get_expr(d.adbin, d.adrelid) AS default_value, a.attidentity AS identity, a.attgenerated AS generated
                   FROM pg_attribute a
                   JOIN pg_class c ON c.oid = a.attrelid
                   JOIN pg_namespace n ON n.oid = c.relnamespace
              LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
                  WHERE n.nspname = current_schema() AND c.relname = ? AND a.attnum > 0 AND NOT a.attisdropped
               ORDER BY a.attnum',
                [$table],
            );

            $lines = [];
            foreach ($columns[$table] as $col) {
                $line = '    ' . $this->ident($col->name) . ' ' . $col->type;
                if ($col->generated === 's') {
                    $line .= ' GENERATED ALWAYS AS (' . $col->default_value . ') STORED';
                } elseif ($col->identity === 'a' || $col->identity === 'd') {
                    $line .= ' GENERATED ' . ($col->identity === 'a' ? 'ALWAYS' : 'BY DEFAULT') . ' AS IDENTITY';
                    $sequences[] = [$table, $col->name, null];
                } elseif ($col->default_value !== null) {
                    $line .= ' DEFAULT ' . $col->default_value;
                    // serial / bigserial: nextval('users_id_seq'::regclass)
                    if (preg_match("/^nextval\\('([^']+)'::regclass\\)$/", $col->default_value, $m)) {
                        $sequences[] = [$table, $col->name, $m[1]];
                    }
                }
                if ($col->not_null) {
                    $line .= ' NOT NULL';
                }
                $lines[] = $line;
            }
            $structure .= 'CREATE TABLE ' . $this->ident($table) . " (\n" . implode(",\n", $lines) . "\n);\n\n";
        }

        foreach ($sequences as [, , $sequence]) {
            if ($sequence !== null) {
                $out .= "CREATE SEQUENCE IF NOT EXISTS {$sequence};\n";
            }
        }
        $out .= ($sequences ? "\n" : '') . $structure;

        foreach ($tables as $table) {
            $insertable = array_values(array_filter($columns[$table], fn ($c) => $c->generated !== 's'));
            $override = collect($insertable)->contains(fn ($c) => $c->identity === 'a') ? ' OVERRIDING SYSTEM VALUE' : '';
            $out .= $this->inserts($table, array_column($insertable, 'name'), $override);
        }

        if ($sequences) {
            $out .= "-- Sequences continue after the highest id.\n";
            foreach ($sequences as [$table, $column, $sequence]) {
                $seq = $sequence !== null ? $this->literal($sequence) : 'pg_get_serial_sequence(' . $this->literal($this->ident($table)) . ', ' . $this->literal($column) . ')';
                $out .= "SELECT setval({$seq}, COALESCE((SELECT MAX({$this->ident($column)}) FROM {$this->ident($table)}), 0) + 1, false);\n";
                if ($sequence !== null) {
                    $out .= "ALTER SEQUENCE {$sequence} OWNED BY {$this->ident($table)}.{$this->ident($column)};\n";
                }
            }
            $out .= "\n";
        }

        // Keys after the rows: no load order to get right between tables.
        $constraints = '';
        $foreign = '';
        $indexes = '';
        foreach ($tables as $table) {
            foreach ($this->db->select(
                'SELECT con.conname AS name, con.contype AS type, pg_get_constraintdef(con.oid) AS definition
                   FROM pg_constraint con
                   JOIN pg_class c ON c.oid = con.conrelid
                   JOIN pg_namespace n ON n.oid = c.relnamespace
                  WHERE n.nspname = current_schema() AND c.relname = ? AND con.contype IN (\'p\', \'u\', \'c\', \'f\', \'x\')
               ORDER BY con.conname',
                [$table],
            ) as $con) {
                $sql = 'ALTER TABLE ' . $this->ident($table) . ' ADD CONSTRAINT ' . $this->ident($con->name) . ' ' . $con->definition . ";\n";
                $con->type === 'f' ? $foreign .= $sql : $constraints .= $sql;
            }

            foreach ($this->db->select(
                'SELECT i.indexdef FROM pg_indexes i
                  WHERE i.schemaname = current_schema() AND i.tablename = ?
                    AND NOT EXISTS (SELECT 1 FROM pg_constraint con WHERE con.conname = i.indexname AND con.connamespace = (SELECT oid FROM pg_namespace WHERE nspname = current_schema()))
               ORDER BY i.indexname',
                [$table],
            ) as $index) {
                $indexes .= $index->indexdef . ";\n";
            }
        }

        $out .= $constraints ? "-- Primary keys, unique and check constraints\n{$constraints}\n" : '';
        $out .= $indexes ? "-- Indexes\n{$indexes}\n" : '';
        $out .= $foreign ? "-- Foreign keys\n{$foreign}\n" : '';

        return $out . "COMMIT;\n";
    }

    // ----- MySQL / MariaDB ------------------------------------------------

    /** @param list<string> $tables */
    private function mysql(array $tables): string
    {
        $out = "SET NAMES utf8mb4;\nSET FOREIGN_KEY_CHECKS = 0;\n\n";
        foreach ($tables as $table) {
            $create = (array) $this->db->selectOne('SHOW CREATE TABLE ' . $this->ident($table));
            $out .= 'DROP TABLE IF EXISTS ' . $this->ident($table) . ";\n" . ($create['Create Table'] ?? '') . ";\n\n";
            $out .= $this->inserts($table, array_column($this->db->select('SHOW COLUMNS FROM ' . $this->ident($table)), 'Field'));
        }

        return $out . "SET FOREIGN_KEY_CHECKS = 1;\n";
    }

    // ----- SQLite ---------------------------------------------------------

    /** @param list<string> $tables */
    private function sqlite(array $tables): string
    {
        $out = "PRAGMA foreign_keys = OFF;\nBEGIN TRANSACTION;\n\n";
        foreach ($tables as $table) {
            $create = $this->db->selectOne("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?", [$table]);
            $out .= 'DROP TABLE IF EXISTS ' . $this->ident($table) . ";\n" . $create->sql . ";\n\n";
            $out .= $this->inserts($table, array_column($this->db->select('PRAGMA table_info(' . $this->ident($table) . ')'), 'name'));
            foreach ($this->db->select("SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = ? AND sql IS NOT NULL", [$table]) as $index) {
                $out .= $index->sql . ";\n";
            }
        }

        return $out . "\nCOMMIT;\nPRAGMA foreign_keys = ON;\n";
    }

    // ----- Rows -----------------------------------------------------------

    /** @param list<string> $columns */
    private function inserts(string $table, array $columns, string $override = ''): string
    {
        $this->counts['tables']++;
        if (! $columns) {
            return '';
        }

        $head = 'INSERT INTO ' . $this->ident($table) . ' (' . implode(', ', array_map(fn ($c) => $this->ident($c), $columns)) . "){$override} VALUES\n";
        $select = 'SELECT ' . implode(', ', array_map(fn ($c) => $this->ident($c), $columns)) . ' FROM ' . $this->ident($table);

        $out = '';
        $batch = [];
        $count = 0;
        foreach ($this->db->cursor($select) as $row) {
            $batch[] = '(' . implode(', ', array_map(fn ($v) => $this->value($v), array_values((array) $row))) . ')';
            $count++;
            if (count($batch) === self::BATCH) {
                $out .= $head . implode(",\n", $batch) . ";\n";
                $batch = [];
            }
        }
        if ($batch) {
            $out .= $head . implode(",\n", $batch) . ";\n";
        }
        $this->counts['rows'] += $count;

        return '-- ' . $table . ': ' . $count . ' ' . ($count === 1 ? 'row' : 'rows') . "\n" . $out . "\n";
    }

    private function value(mixed $value): string
    {
        return match (true) {
            $value === null => 'NULL',
            is_bool($value) => $this->driver === 'pgsql' ? ($value ? 'TRUE' : 'FALSE') : ($value ? '1' : '0'),
            is_int($value), is_float($value) => (string) $value,
            is_resource($value) => $this->binary((string) stream_get_contents($value)),
            default => $this->literal((string) $value),
        };
    }

    private function binary(string $bytes): string
    {
        return match ($this->driver) {
            'pgsql' => "'\\x" . bin2hex($bytes) . "'::bytea",
            default => "X'" . bin2hex($bytes) . "'",
        };
    }

    /** A string literal escaped by the database's own driver. */
    private function literal(string $value): string
    {
        return $this->db->getPdo()->quote($value);
    }

    private function ident(string $name): string
    {
        return $this->driver === 'mysql' || $this->driver === 'mariadb'
            ? '`' . str_replace('`', '``', $name) . '`'
            : '"' . str_replace('"', '""', $name) . '"';
    }
}
