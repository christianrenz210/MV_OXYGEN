<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** How many of one PO line arrived on one receipt, and which Tank IDs they became or refilled. */
class PurchaseOrderReceiptLine extends Model
{
    protected $fillable = ['purchase_order_receipt_id', 'purchase_order_item_id', 'quantity', 'tank_ids'];

    protected $casts = ['tank_ids' => 'array'];

    public function receipt(): BelongsTo
    {
        return $this->belongsTo(PurchaseOrderReceipt::class, 'purchase_order_receipt_id');
    }

    public function item(): BelongsTo
    {
        return $this->belongsTo(PurchaseOrderItem::class, 'purchase_order_item_id');
    }
}
