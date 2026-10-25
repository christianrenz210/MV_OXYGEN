<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Cache;

/**
 * The Security page's switches: "Philippines only" and "Block VPN and server
 * IPs", off unless switched on, and "Block Inspect", on unless switched off.
 * Read on every request, so cached.
 */
class SecuritySetting extends Model
{
    public const PHILIPPINES_ONLY = 'philippines_only';

    public const BLOCK_VPN = 'block_vpn';

    /** No Inspect / View Source shortcuts or right-click menu on the website (resources/js/lib/block-inspect.ts). */
    public const BLOCK_INSPECT = 'block_inspect';

    private const CACHE_KEY = 'security-settings';

    protected $fillable = ['key', 'value', 'updated_by'];

    protected static function booted(): void
    {
        static::saved(fn () => Cache::forget(self::CACHE_KEY));
        static::deleted(fn () => Cache::forget(self::CACHE_KEY));
    }

    public static function isOn(string $key): bool
    {
        return (self::get($key) ?? '0') === '1';
    }

    /** Block Inspect was on before it had a switch, so it stays on until an admin turns it off. */
    public static function blocksInspect(): bool
    {
        return (self::get(self::BLOCK_INSPECT) ?? '1') === '1';
    }

    /** A stored value (the flood shield keeps its end time and who turned it on here). */
    public static function get(string $key): ?string
    {
        $all = Cache::remember(self::CACHE_KEY, 60, fn () => static::pluck('value', 'key')->all());

        return $all[$key] ?? null;
    }

    public static function set(string $key, bool $on, ?int $userId): void
    {
        self::put($key, $on ? '1' : '0', $userId);
    }

    public static function put(string $key, ?string $value, ?int $userId = null): void
    {
        static::updateOrCreate(['key' => $key], ['value' => $value, 'updated_by' => $userId]);
    }
}
