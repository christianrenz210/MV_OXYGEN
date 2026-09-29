<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * One cylinder sent for maintenance.
 *
 * This used to be a tank type and a quantity — "3 Acetylene" — with no way to
 * say which three. Starting it then flipped the entire type's row to
 * 'maintenance', so sending one cylinder away marked all 71 as unavailable.
 * Each record now names the specific cylinder, and condition (the state it is
 * in) is kept apart from the issue (why it was sent).
 */
class Maintenance extends Model
{
    public const STATUS_PENDING = 'pending';

    public const STATUS_IN_PROGRESS = 'in_maintenance';

    public const STATUS_DONE = 'done';

    /** The state the cylinder is found in. */
    public const CONDITIONS = [
        'Good',
        'Fair',
        'Poor',
        'Damaged',
    ];

    /** Why it was sent. Separate from condition: a cylinder in good shape can still be due a test. */
    public const ISSUES = [
        'Leaking valve',
        'Damaged or stuck valve',
        'Hydrostatic test due',
        'Dent or corrosion',
        'Failed pressure check',
        'Routine inspection',
        'Other',
    ];

    protected $fillable = [
        'tank_id',
        'tank_type',
        'condition',
        'issue',
        'status',
        'started_at',
        'completed_at',
    ];

    protected $casts = [
        'started_at' => 'datetime',
        'completed_at' => 'datetime',
    ];

    public function tank(): BelongsTo
    {
        return $this->belongsTo(Tank::class);
    }

    public function isOpen(): bool
    {
        return $this->status !== self::STATUS_DONE;
    }
}
