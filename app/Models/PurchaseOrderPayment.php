<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class PurchaseOrderPayment extends Model
{
    protected $fillable = [
        'purchase_order_id',
        'amount',
        'payment_method',
        'gcash_reference',
        'gcash_phone',
        'gcash_time',
        'paid_at',
        'reference_number',
        'proof_image',
        'recorded_by',
        'notes',
    ];

    protected $casts = [
        'paid_at' => 'datetime',
    ];

    /** The proof image is a data URL kept in the row; it is sent only when asked for. */
    protected $hidden = ['proof_image'];

    public function purchaseOrder(): BelongsTo
    {
        return $this->belongsTo(PurchaseOrder::class);
    }

    public function recordedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'recorded_by');
    }
}
