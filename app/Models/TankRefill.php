<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * One refill of one cylinder.
 *
 * "Last Refilled" used to be a date typed into the edit form, shared by every
 * cylinder of a type. It is now the latest of these records, written by the
 * Record Refill action and never edited directly.
 */
class TankRefill extends Model
{
    protected $fillable = [
        'tank_id',
        'refilled_at',
        'recorded_by',
        'notes',
    ];

    protected $casts = [
        'refilled_at' => 'datetime',
    ];

    public function tank(): BelongsTo
    {
        return $this->belongsTo(Tank::class);
    }

    public function recorder(): BelongsTo
    {
        return $this->belongsTo(User::class, 'recorded_by');
    }
}
