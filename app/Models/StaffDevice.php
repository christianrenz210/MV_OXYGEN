<?php

namespace App\Models;

use App\Support\DeviceId;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Cache;

/**
 * A browser that has signed in to a staff account (admin, cashier, rider,
 * supplier). "Philippines only" and "Block VPN" never refuse it, so staff can
 * travel or use a VPN without being locked out. Manual blocks still apply.
 */
class StaffDevice extends Model
{
    private const CACHE_KEY = 'staff-devices';

    protected $fillable = ['device_id', 'user_id', 'last_seen_at'];

    protected $casts = ['last_seen_at' => 'datetime'];

    protected static function booted(): void
    {
        static::created(fn () => Cache::forget(self::CACHE_KEY));
        static::deleted(fn () => Cache::forget(self::CACHE_KEY));
    }

    /** @return array<int, string> */
    public static function list(): array
    {
        return Cache::remember(self::CACHE_KEY, 300, fn () => static::pluck('device_id')->all());
    }

    public static function remember(?string $deviceId, User $user): void
    {
        if (! DeviceId::valid($deviceId)) {
            return;
        }

        static::updateOrCreate(['device_id' => $deviceId], ['user_id' => $user->id, 'last_seen_at' => now()]);
    }
}
