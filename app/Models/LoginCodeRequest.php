<?php

namespace App\Models;

use App\Services\LoginAlerts;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\Crypt;

/**
 * A login code waiting to be typed on a new device, shown on the account's
 * other signed-in devices so the owner can read it there — or press "Not me".
 */
class LoginCodeRequest extends Model
{
    public const STATUS_PENDING = 'pending';

    public const STATUS_USED = 'used';

    public const STATUS_DENIED = 'denied';

    public const STATUS_REPLACED = 'replaced';

    protected $fillable = [
        'user_id',
        'code_encrypted',
        'session_id',
        'ip_address',
        'user_agent',
        'status',
        'expires_at',
    ];

    protected $hidden = ['code_encrypted'];

    protected $casts = [
        'expires_at' => 'datetime',
    ];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function code(): string
    {
        return Crypt::decryptString($this->code_encrypted);
    }

    /** What the other device shows. */
    public function toCard(): array
    {
        return [
            'id' => $this->id,
            'device' => LoginAlerts::deviceLabel($this->user_agent),
            'ip_address' => $this->ip_address,
            'requested_at' => $this->created_at?->toIso8601String(),
            'expires_at' => $this->expires_at?->toIso8601String(),
            'code' => $this->code(),
        ];
    }
}
