<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Str;

/**
 * An uploaded picture kept in the database, because Vercel's disk is
 * read-only. The columns that point at one hold "media/{key}" — the same shape
 * as the old "pod-photos/…" paths — and it is served at /storage/media/{key}
 * (routes/web.php), so the pages' storageUrl() needs no change.
 *
 * The key is random, so a picture cannot be found by counting ids.
 */
class StoredImage extends Model
{
    public const PREFIX = 'media/';

    protected $fillable = ['key', 'mime', 'bytes', 'data'];

    protected $hidden = ['data'];

    /** Save an upload and return the path to store on the record. */
    public static function store(UploadedFile $file): string
    {
        $contents = (string) file_get_contents($file->getRealPath());

        $image = static::create([
            'key' => Str::random(40),
            'mime' => (string) $file->getMimeType(),
            'bytes' => strlen($contents),
            'data' => base64_encode($contents),
        ]);

        return self::PREFIX . $image->key;
    }

    /** The picture a stored path points at, or null for anything else. */
    public static function forPath(?string $path): ?self
    {
        $key = self::keyOf($path);

        return $key === null ? null : static::where('key', $key)->first();
    }

    /** Remove the picture a path points at, when it is one of ours. */
    public static function forget(?string $path): void
    {
        if ($key = self::keyOf($path)) {
            static::where('key', $key)->delete();
        }
    }

    public static function isStored(?string $path): bool
    {
        return self::keyOf($path) !== null;
    }

    private static function keyOf(?string $path): ?string
    {
        $path = preg_replace('#^/?(storage/)?#', '', (string) $path);

        return preg_match('#^media/([A-Za-z0-9]{40})$#', $path, $m) ? $m[1] : null;
    }
}
