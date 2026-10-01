<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * One trip a rider makes for a rental: a delivery (DEL-YYYY-NNNN) or a return
 * pickup (RET-YYYY-NNNN). A failed trip keeps its task; the retry is a new one,
 * so the history shows every attempt.
 */
class DeliveryTask extends Model
{
    public const TYPE_DELIVERY = 'delivery';
    public const TYPE_PICKUP = 'pickup';

    public const STATUS_ASSIGNED = 'assigned';
    public const STATUS_IN_PROGRESS = 'in_progress';
    public const STATUS_COMPLETED = 'completed';
    public const STATUS_FAILED = 'failed';
    public const STATUS_CANCELLED = 'cancelled';

    public const OPEN_STATUSES = [self::STATUS_ASSIGNED, self::STATUS_IN_PROGRESS];

    /** What a rider can choose when a trip does not happen. */
    public const FAIL_REASONS = [
        'Customer not home',
        'Wrong or incomplete address',
        'Customer refused the delivery',
        'Vehicle or road problem',
        'Other',
    ];

    protected $fillable = [
        'code', 'type', 'rental_request_id', 'rider_id', 'assigned_by', 'status', 'scheduled_date',
        'started_at', 'completed_at', 'failed_at', 'failed_reason', 'failed_note',
        'pod_signed_by', 'pod_notes', 'pod_photo',
    ];

    protected $casts = [
        'scheduled_date' => 'date',
        'started_at' => 'datetime',
        'completed_at' => 'datetime',
        'failed_at' => 'datetime',
    ];

    public function rentalRequest(): BelongsTo
    {
        return $this->belongsTo(RentalRequest::class);
    }

    public function rider(): BelongsTo
    {
        return $this->belongsTo(User::class, 'rider_id');
    }

    public function assignedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'assigned_by');
    }

    public function scopeForRider(Builder $query, User $rider): Builder
    {
        return $query->where('rider_id', $rider->id);
    }

    public function scopeOpen(Builder $query): Builder
    {
        return $query->whereIn('status', self::OPEN_STATUSES);
    }

    public function isDelivery(): bool
    {
        return $this->type === self::TYPE_DELIVERY;
    }

    public function isOpen(): bool
    {
        return in_array($this->status, self::OPEN_STATUSES, true);
    }

    /**
     * DEL-2026-0001 / RET-2026-0001, numbered per type and year.
     * Codes are zero-padded, so the highest sorts last.
     */
    public static function nextCode(string $type, ?string $year = null): string
    {
        $prefix = ($type === self::TYPE_PICKUP ? 'RET' : 'DEL') . '-' . ($year ?? now('Asia/Manila')->format('Y')) . '-';
        $last = static::where('code', 'like', $prefix . '%')->orderByDesc('code')->value('code');
        $n = $last ? ((int) substr($last, strlen($prefix))) + 1 : 1;

        return $prefix . str_pad((string) $n, 4, '0', STR_PAD_LEFT);
    }
}
