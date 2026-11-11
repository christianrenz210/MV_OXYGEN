<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Rental extends Model
{
    protected $fillable = [
        'rental_request_id',
        'customer_id',
        'product_id',
        'tank_id',
        'start_date',
        'end_date',
        'status',
        'total_amount',
        'pickup_date',
        'return_date',
        'notes',
        'deposit_type',
        'payment_type',
        'deposit_amount',
        'cash_amount',
        'change_amount',
        'deposit_payment_method',
        'deposit_payment_date',
        'deposit_status',
        'deposit_reference_number'
    ];

    protected $casts = [
        'start_date' => 'date',
        'end_date' => 'date',
        'pickup_date' => 'datetime',
        'return_date' => 'datetime',
        'total_amount' => 'decimal:2',
        'deposit_amount' => 'decimal:2',
        'cash_amount' => 'decimal:2',
        'change_amount' => 'decimal:2',
    ];

    protected $appends = [
        'amount_paid',
        'outstanding_balance',
        'payment_status',
    ];

    public function getAmountPaidAttribute(): float
    {
        return (float) ($this->deposit_amount ?? 0);
    }

    public function getOutstandingBalanceAttribute(): float
    {
        // Paid by Deposit: the deposit covers the rental (the gas is deducted
        // from it, ₱100 every 30 days out), so nothing more is owed.
        if ($this->payment_type === 'deposit') {
            return 0.0;
        }

        return max((float) ($this->total_amount ?? 0) - $this->amount_paid, 0);
    }

    public function getPaymentStatusAttribute(): string
    {
        if ($this->amount_paid <= 0) {
            return 'unpaid';
        }

        return $this->outstanding_balance <= 0 ? 'fully_paid' : 'partially_paid';
    }

    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class);
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }

    public function rentalRequest(): BelongsTo
    {
        return $this->belongsTo(RentalRequest::class);
    }

    public function tank(): BelongsTo
    {
        return $this->belongsTo(Tank::class, 'tank_id', 'tank_id');
    }
}
