<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\Cache;

/** An IP address refused on every page (Admin → Security). */
class BlockedIp extends Model
{
    public const CACHE_KEY = 'blocked-ips';

    protected $fillable = ['ip', 'reason', 'blocked_by'];

    protected static function booted(): void
    {
        // Every request checks the list; it is cached and refreshed on any change.
        static::saved(fn () => Cache::forget(self::CACHE_KEY));
        static::deleted(fn () => Cache::forget(self::CACHE_KEY));
    }

    public function blockedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'blocked_by');
    }

    /** @return array<int, string> */
    public static function list(): array
    {
        return Cache::remember(self::CACHE_KEY, 60, fn () => static::pluck('ip')->all());
    }
}
