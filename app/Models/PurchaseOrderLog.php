<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Activity history and audit log of a purchase order: actor, action, time, old → new value, reason. */
class PurchaseOrderLog extends Model
{
    public const ACTIONS = [
        'created' => 'Created as draft',
        'updated' => 'Draft updated',
        'issued' => 'Issued to supplier',
        'shipped' => 'Marked shipped by supplier',
        'received' => 'Items received',
        'payment_recorded' => 'Payment recorded',
        'closed' => 'Closed',
        'cancelled' => 'Cancelled',
    ];

    protected $fillable = ['purchase_order_id', 'user_id', 'action', 'old_value', 'new_value', 'reason'];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function purchaseOrder(): BelongsTo
    {
        return $this->belongsTo(PurchaseOrder::class);
    }
}
