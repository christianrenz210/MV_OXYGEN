<?php

namespace App\Models;

use App\Support\DeviceId;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\Cache;

/** A browser refused on every page, whatever IP it comes from (Admin → Security). */
class BlockedDevice extends Model
{
    public const CACHE_KEY = 'blocked-device-sources';

    protected $fillable = ['device_id', 'reason', 'source', 'blocked_by', 'last_ip', 'user_agent'];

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

    public function label(): string
    {
        return (string) DeviceId::label($this->device_id);
    }

    /** Every blocked device, and who blocked it. @return array<string, string> device id => source */
    public static function sources(): array
    {
        return Cache::remember(self::CACHE_KEY, 60, fn () => static::pluck('source', 'device_id')->all());
    }

    /** @return array<int, string> */
    public static function list(): array
    {
        return array_map('strval', array_keys(self::sources()));
    }

    /** Blocked by an automatic rule (flooding, attack scan) rather than by the admin? */
    public static function isAutomatic(string $device): bool
    {
        $source = self::sources()[$device] ?? BlockedIp::MANUAL;

        return $source !== BlockedIp::MANUAL;
    }
}
