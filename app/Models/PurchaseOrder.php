<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * A purchase order to a supplier (Section H).
 *
 * `status` is the fulfillment status; `payment_status` is separate and is
 * always derived from the recorded payments.
 */
class PurchaseOrder extends Model
{
    use HasFactory;

    public const DRAFT = 'draft';
    public const AWAITING = 'awaiting_delivery';
    public const PARTIAL = 'partially_received';
    public const RECEIVED = 'fully_received';
    public const CLOSED = 'closed';
    public const CANCELLED = 'cancelled';

    public const STATUS_LABELS = [
        self::DRAFT => 'Draft',
        self::AWAITING => 'Awaiting Delivery',
        self::PARTIAL => 'Partially Received',
        self::RECEIVED => 'Fully Received',
        self::CLOSED => 'Closed',
        self::CANCELLED => 'Cancelled',
    ];

    public const PAYMENT_LABELS = [
        'unpaid' => 'Unpaid',
        'partial_paid' => 'Partially Paid',
        'paid' => 'Paid',
    ];

    protected $fillable = [
        'supplier_id', 'po_number', 'order_date', 'expected_delivery_date',
        'subtotal', 'additional_charges', 'total_amount',
        'status', 'payment_method', 'payment_status', 'notes', 'created_by',
        'issued_at', 'shipped_at', 'closed_at', 'cancelled_at', 'cancel_reason',
    ];

    protected $casts = [
        'order_date' => 'date',
        'expected_delivery_date' => 'date',
        'subtotal' => 'decimal:2',
        'additional_charges' => 'decimal:2',
        'total_amount' => 'decimal:2',
        'issued_at' => 'datetime',
        'shipped_at' => 'datetime',
        'closed_at' => 'datetime',
        'cancelled_at' => 'datetime',
    ];

    public function supplier(): BelongsTo
    {
        return $this->belongsTo(Supplier::class);
    }

    public function items(): HasMany
    {
        return $this->hasMany(PurchaseOrderItem::class);
    }

    public function createdBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function payments(): HasMany
    {
        return $this->hasMany(PurchaseOrderPayment::class);
    }

    public function receipts(): HasMany
    {
        return $this->hasMany(PurchaseOrderReceipt::class);
    }

    public function logs(): HasMany
    {
        return $this->hasMany(PurchaseOrderLog::class);
    }

    public function getSupplierNameAttribute(): string
    {
        return $this->supplier?->name ?? 'Unknown Supplier';
    }

    /** Units ordered across all lines. */
    public function getItemsCountAttribute(): int
    {
        return (int) $this->items->sum('quantity');
    }

    /** Units received across all lines — never more than were ordered. */
    public function getReceivedCountAttribute(): int
    {
        return (int) $this->items->sum(fn (PurchaseOrderItem $i) => min((int) $i->received_quantity, (int) $i->quantity));
    }

    public function getAmountPaidAttribute(): float
    {
        return (float) $this->payments->sum('amount');
    }

    /** The value of what has arrived: received units × their price. */
    public function getReceivedValueAttribute(): float
    {
        return round((float) $this->items->sum(
            fn (PurchaseOrderItem $i) => min((int) $i->received_quantity, (int) $i->quantity) * (float) $i->price
        ), 2);
    }

    /**
     * What is owed to the supplier so far: what has arrived, plus the PO's
     * additional charges once anything has. The supplier is paid for what was
     * delivered, not for what was only ordered — paying the whole ordered
     * total let units that never came be paid for.
     */
    public function getAmountDueAttribute(): float
    {
        // An old PO kept without item lines: nothing to measure, so its total.
        if ($this->items->isEmpty()) {
            return round((float) $this->total_amount, 2);
        }

        return $this->received_count > 0 ? round($this->received_value + (float) $this->additional_charges, 2) : 0.0;
    }

    public function getOutstandingBalanceAttribute(): float
    {
        return max(round($this->amount_due - $this->amount_paid, 2), 0);
    }

    public function getStatusLabelAttribute(): string
    {
        return self::STATUS_LABELS[$this->status] ?? ucwords(str_replace('_', ' ', (string) $this->status));
    }

    public function getPaymentLabelAttribute(): string
    {
        return self::PAYMENT_LABELS[$this->payment_status] ?? 'Unpaid';
    }

    /** Days past the expected delivery date while items are still outstanding; 0 when not overdue. */
    public function overdueDays(?\DateTimeInterface $today = null): int
    {
        if (! in_array($this->status, [self::AWAITING, self::PARTIAL], true)) {
            return 0;
        }
        // Whole calendar days, both read as plain dates so time zones cannot shave one off.
        $today = \Carbon\CarbonImmutable::parse(\Carbon\CarbonImmutable::parse($today ?? now('Asia/Manila'))->format('Y-m-d'));
        $expected = \Carbon\CarbonImmutable::parse($this->expected_delivery_date->toDateString());

        return $today->gt($expected) ? (int) $expected->diffInDays($today) : 0;
    }

    public function isDraft(): bool
    {
        return $this->status === self::DRAFT;
    }

    public function canReceive(): bool
    {
        return in_array($this->status, [self::AWAITING, self::PARTIAL], true);
    }

    /**
     * Only before anything has arrived and before anything was paid: a
     * cancelled PO carrying payments lost track of money given to the supplier.
     */
    public function canCancel(): bool
    {
        return $this->amount_paid <= 0
            && ($this->status === self::DRAFT || ($this->status === self::AWAITING && $this->received_count === 0));
    }

    /** Close Short: some units arrived and the rest will not come. */
    public function canCloseShort(): bool
    {
        return $this->status === self::PARTIAL;
    }

    public function canPay(): bool
    {
        return ! in_array($this->status, [self::DRAFT, self::CANCELLED], true) && $this->outstanding_balance > 0;
    }

    /**
     * Derive the payment status from actual recorded payments rather than
     * trusting a client-supplied value, so payment_status and the payments
     * table can never diverge.
     */
    public function derivePaymentStatus(): string
    {
        if ($this->amount_paid <= 0) {
            return 'unpaid';
        }

        // Paid means the whole PO is settled, not only the part that has arrived.
        return $this->amount_paid + 0.001 >= (float) $this->total_amount ? 'paid' : 'partial_paid';
    }
}
