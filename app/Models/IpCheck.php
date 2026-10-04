<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** What proxycheck.io said about an IP; trusted for KEEP_DAYS, then asked again. */
class IpCheck extends Model
{
    public const KEEP_DAYS = 30;

    public $timestamps = false;

    protected $fillable = ['ip', 'country', 'is_vpn', 'vpn_type', 'provider', 'checked_at'];

    protected $casts = ['is_vpn' => 'boolean', 'checked_at' => 'datetime'];

    public function isFresh(): bool
    {
        return $this->checked_at !== null && $this->checked_at->gt(now()->subDays(self::KEEP_DAYS));
    }

    public static function prune(): int
    {
        return static::where('checked_at', '<', now()->subDays(self::KEEP_DAYS))->delete();
    }
}
