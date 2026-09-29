<?php

namespace App\Models;

use App\Services\LoginAlerts;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * A customer account signed in on another device while still signed in here.
 */
class LoginAlert extends Model
{
    public const STATUS_PENDING = 'pending';

    public const STATUS_CONFIRMED = 'confirmed';

    public const STATUS_DENIED = 'denied';

    protected $fillable = [
        'user_id',
        'session_id',
        'ip_address',
        'user_agent',
        'status',
        'responded_at',
    ];

    protected $casts = [
        'responded_at' => 'datetime',
    ];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** What the warning shows. No session id: that is not for the other device to see. */
    public function toCard(): array
    {
        return [
            'id' => $this->id,
            'device' => LoginAlerts::deviceLabel($this->user_agent),
            'ip_address' => $this->ip_address,
            'signed_in_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
