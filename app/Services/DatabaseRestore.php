<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Admin → Settings → Restore Backup, done in pieces.
 *
 * Vercel caps a serverless request body at 4.5 MB, so a whole .sql file sent
 * as one POST is refused with 413 FUNCTION_PAYLOAD_TOO_LARGE once the backup
 * outgrows it. The file is uploaded instead in chunks the browser sends one
 * by one (DatabaseRestore::CHUNK raw bytes each), assembled on the server,
 * validated, and only then executed.
 *
 * Before anything is touched, the current database is backed up (the same
 * DatabaseBackup service the Download Backup button uses) and kept in the
 * cache for DatabaseRestore::TTL, downloadable afterwards — so a restore that
 * goes wrong can be undone without the file having been saved to disk, which
 * does not last on Vercel.
 *
 * Only a file this system wrote itself is accepted: it must carry the
 * DatabaseBackup header and be in the dialect of the database it is being
 * restored into (a MySQL dump is not run against PostgreSQL). Every statement
 * runs in one transaction, so a mid-file failure restores nothing.
 */
class DatabaseRestore
{
    /** The first line every backup this system writes begins with. */
    public const HEADER = '-- MV Oxygen Trading database backup';

    /** How long the upload and its safety backup live in the cache. */
    public const TTL = 21600;

    /** Raw bytes per uploaded chunk: base64 makes the request ~2.7 MB, under Vercel's 4.5 MB cap. */
    public const CHUNK = 2_000_000;

    /** The largest assembled file accepted, so a runaway upload cannot exhaust memory. */
    public const MAX_BYTES = 200_000_000;

    /** @return array{token: string, tables: int, rows: int} the upload ticket and the safety backup it made */
    public function start(): array
    {
        $token = (string) Str::uuid();

        $backup = new DatabaseBackup();
        $sql = $backup->sql();
        $counts = $backup->counts();

        $store = fn () => cache()->store();
        $store()->put($this->key($token, 'safety'), gzcompress($sql, 6), self::TTL);
        $store()->put($this->key($token, 'meta'), [
            'chunks' => [],
            'total' => null,
            'tables' => $counts['tables'],
            'rows' => $counts['rows'],
            'created_at' => now()->toIso8601String(),
        ], self::TTL);

        return ['token' => $token, 'tables' => $counts['tables'], 'rows' => $counts['rows']];
    }

    /**
     * One piece of the .sql file, base64 of the raw bytes. Chunks must arrive
     * in order, so a lost request cannot silently leave a hole in the file.
     *
     * @return int how many chunks have arrived
     */
    public function addChunk(string $token, int $index, int $total, string $data): int
    {
        if ($total < 1 || $index < 0 || $index >= $total) {
            throw new \InvalidArgumentException('Chunk number out of range.');
        }

        $meta = $this->meta($token);
        $received = $meta['chunks'];
        if ($index !== count($received)) {
            throw new \InvalidArgumentException('Chunk arrived out of order: expected ' . count($received) . ', got ' . $index . '.');
        }
        if ($meta['total'] !== null && $meta['total'] !== $total) {
            throw new \InvalidArgumentException('The chunk count changed during the upload.');
        }

        $bytes = base64_decode($data, true);
        if ($bytes === false) {
            throw new \InvalidArgumentException('The chunk could not be read.');
        }

        $store = cache()->store();
        $store->put($this->key($token, 'chunk:' . $index), $bytes, self::TTL);
        $received[] = $index;
        $meta['chunks'] = $received;
        $meta['total'] = $total;
        if (count($received) * self::CHUNK > self::MAX_BYTES) {
            throw new \RuntimeException('The backup file is larger than ' . intdiv(self::MAX_BYTES, 1_000_000) . ' MB.');
        }
        $store->put($this->key($token, 'meta'), $meta, self::TTL);

        return count($received);
    }

    /**
     * Assemble the upload, check it, and run it. Whole or nothing: one
     * transaction, and a failed statement aborts the restore with the
     * database as it was (the safety backup stays downloadable).
     *
     * @return array{statements: int, tables: int, rows: int, header: array<string, string>}
     */
    public function commit(string $token): array
    {
        $meta = $this->meta($token);
        if ($meta['total'] === null || count($meta['chunks']) !== $meta['total']) {
            throw new \RuntimeException('The upload is incomplete: ' . count($meta['chunks']) . ' of ' . ($meta['total'] ?? '?') . ' parts arrived.');
        }

        $sql = '';
        foreach ($meta['chunks'] as $index) {
            $sql .= cache()->store()->get($this->key($token, 'chunk:' . $index)) ?? '';
        }
        if (strlen($sql) > self::MAX_BYTES) {
            throw new \RuntimeException('The backup file is larger than ' . intdiv(self::MAX_BYTES, 1_000_000) . ' MB.');
        }

        $header = $this->validate($sql);
        preg_match('/-- Tables: (\d+), rows: (\d+)/', $sql, $m);
        $statements = $this->statements($sql);
        $executed = $this->run($statements);

        return [
            'statements' => $executed,
            'tables' => (int) ($m[1] ?? 0),
            'rows' => (int) ($m[2] ?? 0),
            'header' => $header,
        ];
    }

    /** The safety backup of the database, gzipped, taken before the restore. */
    public function safety(string $token): ?string
    {
        return cache()->store()->get($this->key($token, 'safety'));
    }

    /** Download name for the safety backup. */
    public function safetyFilename(string $token): string
    {
        $meta = $this->meta($token);

        return 'safety-backup-before-restore_' . substr($meta['created_at'] ?? now()->toIso8601String(), 0, 19) . '.sql.gz';
    }

    /** @return array{chunks: list<int>, total: ?int, tables: int, rows: int, created_at: string} */
    private function meta(string $token): array
    {
        $meta = cache()->store()->get($this->key($token, 'meta'));
        if (! $meta) {
            throw new \RuntimeException('No restore in progress: start a new upload.');
        }

        return $meta;
    }

    private function key(string $token, string $part): string
    {
        return 'dbrestore:' . $token . ':' . $part;
    }

    /**
     * The file must be one this system wrote, in the dialect of the database
     * it is being restored into — a dump from another engine, or something
     * else entirely, is refused before a statement is run.
     *
     * @return array<string, string> the backup's own header lines
     */
    private function validate(string $sql): array
    {
        $head = substr($sql, 0, 4096);
        if (! str_starts_with($head, self::HEADER)) {
            throw new \RuntimeException('This is not a backup made by this system (missing its header). Only .sql files downloaded from the Download Backup button are accepted.');
        }

        preg_match('/^-- Database: (.*?) \((\w+)\)$/m', $head, $m);
        if (! $m) {
            throw new \RuntimeException('The backup file has no database header to check.');
        }
        [, $database, $driver] = $m;
        $current = DB::connection()->getDriverName();
        if ($driver !== $current) {
            throw new \RuntimeException("The backup is for a {$driver} database but this system runs on {$current}. Restoring it would corrupt the data.");
        }
        if (! preg_match('/CREATE TABLE/', $sql)) {
            throw new \RuntimeException('The backup has no tables in it.');
        }

        return collect(explode("\n", $head))
            ->filter(fn ($line) => str_starts_with((string) $line, '-- '))
            ->mapWithKeys(function ($line) {
                $line = substr((string) $line, 3);

                return [trim((string) strstr((string) $line, ':', true) ?: $line) => trim((string) substr((string) strstr((string) $line, ':') ?: '', 1))];
            })
            ->all();
    }

    /**
     * The statements of a dump, comment lines and blocks aside, strings and
     * dollar-quoted blocks kept whole. Statements that open or close the
     * backup's own transaction are left out: the restore runs in one
     * transaction of its own.
     *
     * @return list<string>
     */
    public function statements(string $sql): array
    {
        $statements = [];
        $current = '';
        $i = 0;
        $length = strlen($sql);

        while ($i < $length) {
            $char = $sql[$i];

            // Line comment: gone when it ends.
            if ($char === '-' && ($sql[$i + 1] ?? '') === '-') {
                $i += 2;
                while ($i < $length && $sql[$i] !== "\n") {
                    $i++;
                }
                $current .= "\n";
                $i++;
                continue;
            }

            // Block comment: gone when it closes.
            if ($char === '/' && ($sql[$i + 1] ?? '') === '*') {
                $end = strpos($sql, '*/', $i + 2);
                $i = $end === false ? $length : $end + 2;
                continue;
            }

            // PostgreSQL dollar-quoted string: $tag$ ... $tag$, semicolons inside.
            if ($char === '$' && preg_match('/\$[A-Za-z_]*\$/', substr($sql, $i), $m)) {
                $tag = $m[0];
                $end = strpos($sql, $tag, $i + strlen($tag));
                $part = $end === false ? substr($sql, $i) : substr($sql, $i, $end + strlen($tag) - $i);
                $current .= $part;
                $i += strlen($part);
                continue;
            }

            // A quoted string or identifier: it belongs to this statement whole.
            if ($char === "'" || $char === '"') {
                $end = $i + 1;
                while ($end < $length) {
                    if ($sql[$end] === $char) {
                        // '' or "" is the quote itself, not the end.
                        if (($sql[$end + 1] ?? '') === $char) {
                            $end += 2;
                            continue;
                        }
                        break;
                    }
                    // A backslash escapes the next byte (MySQL dumps).
                    if ($sql[$end] === '\\' && ($end + 1) < $length) {
                        $end += 2;
                        continue;
                    }
                    $end++;
                }
                $part = substr($sql, $i, min($end + 1, $length) - $i);
                $current .= $part;
                $i += strlen($part);
                continue;
            }

            if ($char === ';') {
                if (trim($current) !== '') {
                    $statements[] = trim($current);
                }
                $current = '';
                $i++;
                continue;
            }

            $current .= $char;
            $i++;
        }

        if (trim($current) !== '') {
            $statements[] = trim($current);
        }

        return array_values(array_filter($statements, function ($statement) {
            // The backup wraps itself in BEGIN/COMMIT; the restore manages its own.
            return ! preg_match('/^(BEGIN|COMMIT|START TRANSACTION|ROLLBACK)(\s|;|$)/i', $statement);
        }));
    }

    /** Run every statement in one transaction; a failure rolls all of it back. */
    private function run(array $statements): int
    {
        $executed = 0;
        DB::beginTransaction();
        try {
            foreach ($statements as $statement) {
                try {
                    DB::statement($statement);
                    $executed++;
                } catch (\Throwable $e) {
                    throw new \RuntimeException(
                        'Statement failed: ' . str($statement)->limit(120) . ' — ' . $e->getMessage(), 0, $e,
                    );
                }
            }
            DB::commit();
        } catch (\Throwable $e) {
            DB::rollBack();
            throw $e;
        }

        return $executed;
    }
}
