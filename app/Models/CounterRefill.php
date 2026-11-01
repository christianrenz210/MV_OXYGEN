<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * A walk-in refill taken at the cashier's counter: no approval, paid in full
 * on the spot, recorded on the cashier's shift. See CounterRefillCheckout.
 */
class CounterRefill extends Model
{
    public const ARRIVALS = ['walk_in', 'collected'];

    protected $fillable = [
        'tracking_number', 'customer_id', 'customer_name', 'contact_number', 'arrival',
        'lines', 'quantity', 'total', 'payment_method', 'amount_paid', 'cash_tendered',
        'change_amount', 'gcash_reference', 'cashier_shift_id', 'user_id',
    ];

    protected $casts = [
        'lines' => 'array',
        'quantity' => 'integer',
        'total' => 'decimal:2',
        'amount_paid' => 'decimal:2',
        'cash_tendered' => 'decimal:2',
        'change_amount' => 'decimal:2',
    ];

    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class);
    }

    public function cashier(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id');
    }

    public function shift(): BelongsTo
    {
        return $this->belongsTo(CashierShift::class, 'cashier_shift_id');
    }

    /** "RFL-0007" */
    public function getNumberAttribute(): string
    {
        return 'RFL-' . str_pad((string) $this->id, 4, '0', STR_PAD_LEFT);
    }

    public function arrivalLabel(): string
    {
        return $this->arrival === 'collected' ? 'Collected by rider' : 'Walk-in';
    }
}
