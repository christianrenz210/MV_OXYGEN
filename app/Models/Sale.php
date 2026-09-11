<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Sale extends Model
{
    protected $fillable = [
        'customer_name',
        'payment_method',
        'payment_type',
        'total_amount',
        'amount_paid',
        'cash_amount',
        'change_amount',
        'payment_status',
        'items',
        'status',
        'user_id',
        'gcash_reference',
        'customer_phone',
        'payment_time',
        'tracking_number',
    ];

    protected $casts = [
        'total_amount' => 'decimal:2',
        'amount_paid' => 'decimal:2',
        'cash_amount' => 'decimal:2',
        'change_amount' => 'decimal:2',
        'items' => 'array',
    ];

    protected $appends = [
        'outstanding_balance',
    ];

    public function getOutstandingBalanceAttribute(): float
    {
        return max((float) ($this->total_amount ?? 0) - (float) ($this->amount_paid ?? 0), 0);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
