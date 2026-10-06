<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\Cache;

/**
 * An IP address — or a range such as 45.128.37.0/24 — refused on every page
 * (Admin → Security). `source` says whether the admin blocked it or it was
 * blocked automatically (flooding, or used by a blocked device).
 */
class BlockedIp extends Model
{
    public const CACHE_KEY = 'blocked-ip-sources';

    public const MANUAL = 'manual';

    public const AUTO_FLOOD = 'auto_flood';

    public const AUTO_DEVICE = 'auto_device';

    public const AUTO_SCAN = 'auto_scan';

    protected $fillable = ['ip', 'reason', 'source', 'device_id', 'blocked_by'];

    protected $attributes = ['source' => self::MANUAL];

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

    public function isRange(): bool
    {
        return str_contains($this->ip, '/');
    }

    /** Every blocked address and range, and who blocked it. @return array<string, string> value => source */
    public static function sources(): array
    {
        return Cache::remember(self::CACHE_KEY, 60, fn () => static::pluck('source', 'ip')->all());
    }

    /** Every blocked address and range, as stored. @return array<int, string> */
    public static function allValues(): array
    {
        return array_map('strval', array_keys(self::sources()));
    }

    /** Put on the list by an automatic rule (flooding, attack scan, a blocked device's new IP)? */
    public static function isAutomatic(string $ip): bool
    {
        $source = self::sources()[$ip] ?? self::MANUAL;

        return $source !== self::MANUAL;
    }

    /** Single addresses. @return array<int, string> */
    public static function list(): array
    {
        return array_values(array_filter(self::allValues(), fn ($v) => ! str_contains($v, '/')));
    }

    /** Ranges such as 45.128.37.0/24. @return array<int, string> */
    public static function ranges(): array
    {
        return array_values(array_filter(self::allValues(), fn ($v) => str_contains($v, '/')));
    }
}
