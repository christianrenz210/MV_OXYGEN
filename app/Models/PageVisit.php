<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** One page opened by a visitor who is not signed in. Kept for 30 days. */
class PageVisit extends Model
{
    public const KEEP_DAYS = 30;

    public const UPDATED_AT = null;

    protected $fillable = ['ip', 'session_id', 'device_id', 'method', 'path', 'status', 'refused_reason', 'user_agent', 'referer', 'is_bot', 'created_at'];

    protected $casts = ['is_bot' => 'boolean', 'created_at' => 'datetime'];

    /** Remove visits older than the retention period. */
    public static function prune(): int
    {
        return static::where('created_at', '<', now()->subDays(self::KEEP_DAYS))->delete();
    }
}
