<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class PurchaseOrderItem extends Model
{
    use HasFactory;

    /** New cylinders get Tank IDs when received; a refill service refills tanks already owned. */
    public const NEW_CYLINDERS = 'new_cylinders';
    public const REFILL_SERVICE = 'refill_service';

    protected $fillable = [
        'purchase_order_id',
        'supplier_product_id',
        'product_name',
        'line_type',
        'quantity',
        'received_quantity',
        'price',
        'total',
    ];

    protected $casts = [
        'price' => 'decimal:2',
        'total' => 'decimal:2',
    ];

    public function purchaseOrder(): BelongsTo
    {
        return $this->belongsTo(PurchaseOrder::class);
    }

    public function supplierProduct(): BelongsTo
    {
        return $this->belongsTo(SupplierProduct::class);
    }

    public function receiptLines(): HasMany
    {
        return $this->hasMany(PurchaseOrderReceiptLine::class);
    }

    /** Ordered minus received; never negative. */
    public function getRemainingAttribute(): int
    {
        return max((int) $this->quantity - (int) $this->received_quantity, 0);
    }

    public function isRefill(): bool
    {
        return $this->line_type === self::REFILL_SERVICE;
    }

    /** The tank type this line's cylinders belong to: the catalogue type, else the product name. */
    public function tankTypeName(): string
    {
        return $this->supplierProduct?->resolvedType() ?? $this->product_name;
    }
}
