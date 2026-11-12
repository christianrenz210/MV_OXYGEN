<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class RentalRequest extends Model
{
    protected $fillable = [
        'customer_id',
        'source_rental_id',
        'recipient_name',
        'request_type',
        'product_id',
        'tank_type',
        'tank_size',
        'tank_size_key',
        'tank_fill_litres',
        'assigned_tank_id',
        'rider_id',
        'quantity',
        'start_date',
        'end_date',
        'purpose',
        'contact_number',
        'alternate_contact_number',
        'address',
        'fulfillment_method',
        'landmark',
        'preferred_delivery_at',
        'status',
        'priority',
        'delivery_fee',
        'rental_charge',
        'security_deposit',
        'estimated_total',
        'terms_accepted_at',
        'payment_type',
        'payment_method',
        'amount_paid',
        'cash_amount',
        'reference_number',
        'payment_receipt',
        'payment_intent_id',
        'payment_intent_status',
        'paid_at',
        'admin_notes',
        'rejected_reason',
        'tracking_number',
        'source',
        'cashier_shift_id',
        'delivery_lat',
        'delivery_lng',
        'delivery_address',
        'pickup_lat',
        'pickup_lng',
        'pickup_address',
        'pod_photo',
        'pod_signed_by',
        'pod_notes',
        'pod_delivered_at',
    ];

    protected $casts = [
        'start_date' => 'date',
        'end_date' => 'date',
        'amount_paid' => 'decimal:2',
        'cash_amount' => 'decimal:2',
        'delivery_fee' => 'decimal:2',
        'rental_charge' => 'decimal:2',
        'security_deposit' => 'decimal:2',
        'estimated_total' => 'decimal:2',
        'paid_at' => 'datetime',
        'preferred_delivery_at' => 'datetime',
        'terms_accepted_at' => 'datetime',
        'payment_verified_at' => 'datetime',
        'payment_rejected_at' => 'datetime',
    ];

    protected $appends = [
        'days_until_return',
        'payment_review',
        'minimum_release_payment',
        'vat_amount',
        'rental_status',
        'delivery_status',
    ];

    /**
     * Contract and Full Payment requests must cover their quoted total before
     * release; Deposit requests their deposit and delivery fee, since the
     * content charge is the balance paid later.
     */
    public function getMinimumReleasePaymentAttribute(): float
    {
        if ($this->source_rental_id) {
            return (float) $this->estimated_total;
        }

        if ($this->estimated_total !== null && $this->payment_type === 'deposit') {
            return round((float) $this->estimated_total - (float) $this->rental_charge - $this->contentVat(), 2);
        }

        if ($this->estimated_total !== null && ($this->payment_type === 'full'
            || ($this->security_deposit !== null && (float) $this->security_deposit === 0.0))) {
            return (float) $this->estimated_total;
        }

        return (float) config('tanks.minimum_deposit', 0);
    }

    /**
     * The VAT in the quoted total (RentalQuote, CounterCheckout): what the
     * total holds beyond the content, deposit and delivery fee. No column of
     * its own, so requests made before VAT read as none.
     */
    public function getVatAmountAttribute(): float
    {
        if ($this->estimated_total === null) {
            return 0.0;
        }

        return round(max((float) $this->estimated_total - (float) $this->rental_charge
            - (float) $this->security_deposit - (float) $this->delivery_fee, 0), 2);
    }

    /** The VAT on the content charge; covered by the deposit when paid by Deposit. */
    public function contentVat(): float
    {
        return $this->vat_amount > 0 ? min(\App\Services\Vat::of((float) $this->rental_charge), $this->vat_amount) : 0.0;
    }

    /** The VAT paid with the order: everything except the content's own VAT. */
    public function upfrontVat(): float
    {
        return round(max($this->vat_amount - $this->contentVat(), 0), 2);
    }

    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class);
    }

    public function rider(): BelongsTo
    {
        return $this->belongsTo(User::class, 'rider_id');
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }

    /** The staff member who confirmed or rejected the GCash payment. */
    public function paymentReviewer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'payment_reviewed_by');
    }

    /**
     * Where the GCash payment sent with the order stands with staff.
     *
     * null        nothing to check: cash, nothing paid yet, or no longer
     *             pending — approved before these checks existed, or rung up
     *             at the counter, where the cashier saw the payment.
     * 'awaiting'  a receipt or reference waits to be compared with the order;
     *             the request cannot be approved until it is confirmed.
     * 'confirmed' staff matched it, or the GCash checkout itself confirmed it.
     * 'rejected'  staff found it did not match; the request was cancelled and
     *             the customer warned.
     */
    public function getPaymentReviewAttribute(): ?string
    {
        if ($this->payment_rejected_at) {
            return 'rejected';
        }

        if ($this->payment_verified_at || ($this->payment_intent_id && $this->paid_at)) {
            return 'confirmed';
        }

        if ($this->payment_method !== 'gcash' || (float) $this->amount_paid <= 0 || $this->status !== 'pending') {
            return null;
        }

        return 'awaiting';
    }

    public function rental(): HasOne
    {
        return $this->hasOne(Rental::class);
    }

    public function sourceRental(): BelongsTo
    {
        return $this->belongsTo(Rental::class, 'source_rental_id');
    }

    public function assignedTank(): BelongsTo
    {
        return $this->belongsTo(Tank::class, 'assigned_tank_id', 'tank_id');
    }

    /**
     * Every cylinder on this request.
     *
     * assigned_tank_id holds one ID, but a request can be for several
     * cylinders. It is still set — to the first of these — because several
     * screens read it; this is the full list.
     */
    public function tanks(): BelongsToMany
    {
        return $this->belongsToMany(Tank::class, 'rental_request_tanks')->withTimestamps();
    }

    /** Every trip a rider made or will make for this request, oldest first. */
    public function deliveryTasks(): HasMany
    {
        return $this->hasMany(DeliveryTask::class)->orderBy('id');
    }

    /** The newest delivery or pickup task, whatever its status. */
    public function latestTask(string $type): ?DeliveryTask
    {
        return $this->deliveryTasks()->where('type', $type)->reorder()->orderByDesc('id')->first();
    }

    public function maintenance()
    {
        return $this->hasOne(Maintenance::class, 'tank_type', 'tank_type');
    }

    public function getPrimaryTankTypeAttribute(): string
    {
        return trim(explode(',', (string) $this->tank_type)[0] ?? '');
    }

    /**
     * Where the tank is, apart from the rental itself: a rental is active from
     * approval, while its tank goes Waiting for Preparation → Preparing → Out
     * for Delivery → Delivered (a Store Pickup skips Out for Delivery). Read
     * from status, which already moves through these steps; null before
     * approval and for a declined or cancelled request.
     */
    public const DELIVERY_STATUSES = [
        'approved' => 'waiting',
        'preparing' => 'preparing',
        'in_transit' => 'out_for_delivery',
        'delivered' => 'delivered',
        'completed' => 'delivered',
    ];

    public function getDeliveryStatusAttribute(): ?string
    {
        return self::DELIVERY_STATUSES[$this->status] ?? null;
    }

    /** pending → active (from approval, delivered or not) → ended; or rejected / canceled. */
    public function getRentalStatusAttribute(): string
    {
        return match (true) {
            in_array($this->status, self::ACTIVE_STATUSES, true) => 'active',
            $this->status === 'completed' => 'ended',
            default => (string) $this->status,
        };
    }

    public function getStatusBadgeAttribute(): string
    {
        return match($this->status) {
            'pending' => '<span class="px-2 py-1 text-xs rounded-full bg-yellow-100 text-yellow-800">Pending Review</span>',
            'approved' => '<span class="px-2 py-1 text-xs rounded-full bg-green-100 text-green-800">Approved</span>',
            'preparing' => '<span class="px-2 py-1 text-xs rounded-full bg-indigo-100 text-indigo-800">Preparing</span>',
            'in_transit' => '<span class="px-2 py-1 text-xs rounded-full bg-purple-100 text-purple-800">Out for Delivery</span>',
            'delivered' => '<span class="px-2 py-1 text-xs rounded-full bg-teal-100 text-teal-800">Active Rental</span>',
            'rejected' => '<span class="px-2 py-1 text-xs rounded-full bg-red-100 text-red-800">Declined</span>',
            'canceled' => '<span class="px-2 py-1 text-xs rounded-full bg-gray-100 text-gray-800">Cancelled before release</span>',
            'completed' => '<span class="px-2 py-1 text-xs rounded-full bg-blue-100 text-blue-800">Completed</span>',
            default => '<span class="px-2 py-1 text-xs rounded-full bg-gray-100 text-gray-800">' . $this->status . '</span>'
        };
    }

    /**
     * Compute a consistent total/paid/outstanding/status snapshot for this
     * request, whether or not a Rental record has been created for it yet
     * (payment is now captured at order-submission time, before approval).
     */
    public function getBillingSummary(): array
    {
        if ($this->rental) {
            $totalAmount = (float) ($this->rental->total_amount ?? 0);
            $amountPaid = (float) ($this->rental->deposit_amount ?? 0);
        } elseif ($this->estimated_total !== null) {
            // Quoted when the customer submitted it (RentalQuote): rental
            // charge for the period, security deposit and delivery fee.
            $totalAmount = (float) $this->estimated_total;
            $amountPaid = (float) ($this->amount_paid ?? 0);
        } else {
            // The rate belongs to the type, and a type can exist with no
            // cylinder on the shelf, so read it from there.
            $unitPrice = (float) (\App\Models\TankType::where('name', $this->primary_tank_type)->value('rental_rate')
                ?? ($this->product->price ?? 0));
            $totalAmount = (float) $unitPrice * max((int) $this->quantity, 1);
            $amountPaid = (float) ($this->amount_paid ?? 0);
        }

        // Paid by Deposit: the deposit (plus the delivery fee) is the whole
        // payment — the content charge comes out of the deposit itself
        // (DepositPlan), so nothing is left as a balance.
        $byDeposit = \App\Services\DepositPlan::applies($this);
        $outstandingBalance = $byDeposit ? 0.0 : max($totalAmount - $amountPaid, 0);
        $paymentStatus = $amountPaid <= 0
            ? 'unpaid'
            : ($outstandingBalance <= 0 ? 'fully_paid' : 'partially_paid');

        return [
            'total_amount' => $totalAmount,
            'amount_paid' => $amountPaid,
            'outstanding_balance' => $outstandingBalance,
            'payment_status' => $paymentStatus,
        ];
    }

    /**
     * The tank deposit on an approved rental, as the rentals list shows it:
     * the refundable deposit for the cylinder, what has been taken from it
     * (Deposit: ₱100 every 30 days out) and what comes back on return, with
     * what the customer has paid against the total.
     *
     * The price itself is broken down too (content, delivery fee, VAT, total),
     * so a Deposit rental shows what the balance is for: the deposit and
     * delivery fee are paid first and the content charge is still owed. The
     * balance falls due once the tank is delivered (balance_due).
     *
     * @return array{payment_type: ?string, tank_deposit: float, deducted: float, refund_due: float,
     *               periods: int, paid: float, balance: float, returned: bool, content: float,
     *               delivery_fee: float, vat: float, total: float, delivered: bool,
     *               balance_due: 'settled'|'on_delivery'|'due_now'}
     */
    public function depositInfo(): array
    {
        $billing = $this->getBillingSummary();
        $plan = \App\Services\DepositPlan::applies($this) ? \App\Services\DepositPlan::status($this) : null;
        $deposit = round((float) $this->security_deposit, 2);
        $balance = round($billing['outstanding_balance'], 2);
        $delivered = $this->isDelivered();

        return [
            'payment_type' => $this->payment_type,
            'tank_deposit' => $deposit,
            'deducted' => $plan['deducted'] ?? 0.0,
            'refund_due' => $plan['balance'] ?? $deposit,
            'periods' => $plan['periods'] ?? 0,
            'paid' => round($billing['amount_paid'], 2),
            'balance' => $balance,
            'returned' => $this->status === 'completed',
            'content' => round((float) $this->rental_charge, 2),
            'delivery_fee' => round((float) $this->delivery_fee, 2),
            'vat' => $this->vat_amount,
            'total' => round($billing['total_amount'], 2),
            'delivered' => $delivered,
            'balance_due' => $balance <= 0 ? 'settled' : ($delivered ? 'due_now' : 'on_delivery'),
        ];
    }

    /** The tank has reached the customer (delivered, or released at the store). */
    public function isDelivered(): bool
    {
        return $this->pod_delivered_at !== null || in_array($this->status, ['delivered', 'completed'], true);
    }

    /**
     * A request receipt is available as soon as the order is saved, including
     * before approval. Amounts promised at checkout are not proof of payment:
     * cash is collected on arrival and GCash may still need verification.
     *
     * @return array<string, mixed>
     */
    public function receipt(): array
    {
        $this->loadMissing(['customer', 'tanks']);
        $billing = $this->getBillingSummary();
        $byDeposit = \App\Services\DepositPlan::applies($this);
        $refill = (bool) $this->source_rental_id;
        $closed = in_array($this->status, ['rejected', 'canceled'], true);
        $cashDue = $this->source !== 'counter' && $this->payment_method !== 'gcash'
            && ! $this->isDelivered() && ! $this->paid_at;
        $paymentReview = $this->payment_review;
        $awaitingVerification = $paymentReview === 'awaiting';
        $unverifiedGcash = $this->payment_method === 'gcash' && ($this->status === 'pending' || $closed)
            && $paymentReview !== 'confirmed' && ! $this->paid_at;
        $paid = $cashDue || $unverifiedGcash || $paymentReview === 'rejected'
            ? 0.0 : round($billing['amount_paid'], 2);
        $paymentDue = $cashDue && ! $closed ? round($billing['amount_paid'], 2) : 0.0;
        $paymentPending = $awaitingVerification && ! $closed ? round($billing['amount_paid'], 2) : 0.0;
        $paymentStatus = match (true) {
            $paymentReview === 'rejected' => 'Payment rejected',
            $closed && $paid <= 0 => 'No payment confirmed',
            $awaitingVerification => 'GCash awaiting verification',
            $cashDue => $this->fulfillment_method === 'pickup' ? 'Cash due on pickup' : 'Cash due on delivery',
            $paid > 0 => 'Payment confirmed',
            default => 'Unpaid',
        };

        $lines = array_values(array_filter([
            // The quote includes content and VAT; Deposit covers the content
            // and its VAT, so the payment required can be below this total.
            [$refill ? 'Content / Refill' : ($byDeposit ? 'Content charge (covered by the deposit)' : 'Rental charge'), round((float) $this->rental_charge, 2)],
            [$byDeposit ? 'Deposit (refundable)' : 'Security deposit (refundable)', round((float) $this->security_deposit, 2)],
            ['Delivery fee', round((float) $this->delivery_fee, 2)],
            ['VAT (12%)', $this->vat_amount],
        ], fn ($line) => $line[1] > 0));

        $tanks = $this->tanks->map(fn (Tank $t) => ['tank_id' => $t->tank_id, 'tank_type' => $t->tank_type])->all();
        if (! $tanks && $this->assigned_tank_id) {
            $tanks = [['tank_id' => $this->assigned_tank_id, 'tank_type' => $this->primary_tank_type]];
        }

        return [
            'title' => $this->status === 'pending' || $closed ? 'Request Receipt' : ($refill ? 'Refill Receipt' : 'Rental Receipt'),
            'request_status' => match ($this->status) {
                'pending' => 'Pending review',
                'approved' => 'Approved',
                'preparing' => 'Preparing',
                'in_transit' => 'Out for delivery',
                'delivered' => $this->fulfillment_method === 'pickup' ? 'Picked up' : 'Delivered',
                'completed' => 'Completed',
                'rejected' => 'Declined',
                'canceled' => 'Cancelled',
                default => ucfirst((string) $this->status),
            },
            'number' => 'RNT-' . str_pad((string) $this->id, 4, '0', STR_PAD_LEFT),
            'tracking' => $this->tracking_number,
            'customer' => $this->customer?->name,
            'contact' => $this->contact_number ?: $this->customer?->contact_number,
            'address' => $this->fulfillment_method === 'pickup' ? 'Store pickup' : $this->address,
            'tank_type' => $this->tank_type,
            'quantity' => (int) $this->quantity,
            'tanks' => $tanks,
            'start' => $this->start_date ? \Illuminate\Support\Carbon::parse($this->start_date)->format('M j, Y') : null,
            'due' => $this->end_date ? \Illuminate\Support\Carbon::parse($this->end_date)->format('M j, Y') : null,
            'lines' => $lines,
            'total' => round($billing['total_amount'], 2),
            'paid' => $paid,
            'payment_due' => $paymentDue,
            'payment_pending' => $paymentPending,
            'payment_status' => $paymentStatus,
            'balance' => $closed ? 0.0 : round($billing['outstanding_balance'], 2),
            'balance_note' => ! $closed && $billing['outstanding_balance'] > 0
                ? ($this->isDelivered() ? 'Balance is due now: the tank has been delivered.' : 'Balance is due when the tank is delivered.')
                : ($byDeposit ? 'The content charge and its VAT are covered by the deposit.' : null),
            'payment_type' => $byDeposit ? 'Deposit' : ($this->payment_type === 'full' ? 'Full Payment' : ucfirst((string) ($this->payment_type ?? '—'))),
            'method' => $this->payment_method === 'gcash' ? 'GCash' : 'Cash',
            'reference' => $this->reference_number,
            'source' => $this->source === 'counter' ? 'Counter' : 'Online order',
            'issued_at' => $this->created_at->copy()->timezone('Asia/Manila')->format('M j, Y g:i A'),
        ];
    }

    /**
     * The refills asked for on this rental's tanks, newest first. Empty for a
     * refill itself and for a rental not yet approved.
     *
     * @return array<int, array<string, mixed>>
     */
    public function refillHistory(): array
    {
        if ($this->source_rental_id || ! $this->rental) {
            return [];
        }

        return self::where('source_rental_id', $this->rental->id)
            ->latest('id')
            ->get()
            ->map(fn (self $r) => [
                'id' => $r->id,
                'tracking_number' => $r->tracking_number,
                'tank_id' => $r->assigned_tank_id,
                'status' => $r->status,
                'fulfillment_method' => $r->fulfillment_method,
                'payment_method' => $r->payment_method,
                'total' => round((float) $r->estimated_total, 2),
                'requested_at' => $r->created_at?->toIso8601String(),
                'refilled_at' => in_array($r->status, ['delivered', 'completed'], true)
                    ? \Illuminate\Support\Carbon::parse($r->pod_delivered_at ?? $r->updated_at)->toIso8601String()
                    : null,
            ])
            ->all();
    }

    /**
     * What the customer hands over when the tank arrives, from what they chose
     * on the request: the amount paid now (the whole total by Full Payment, the
     * deposit and delivery fee by Deposit), in cash to the rider or at the
     * counter, or nothing when it was paid by GCash. Content owed by Deposit is
     * the balance, paid later, not on delivery.
     *
     * @return array{method: string, amount: float, cash_amount: ?float, change: float, collect: float, balance_later: float}
     */
    public function collection(): array
    {
        $amount = round((float) $this->amount_paid, 2);
        $cash = $this->payment_method === 'gcash' ? null : ($this->cash_amount !== null ? round((float) $this->cash_amount, 2) : null);

        return [
            'method' => $this->payment_method === 'gcash' ? 'gcash' : 'cash',
            'amount' => $amount,
            'cash_amount' => $cash,
            'change' => $cash !== null ? round(max($cash - $amount, 0), 2) : 0.0,
            'collect' => $this->payment_method === 'gcash' ? 0.0 : $amount,
            'balance_later' => \App\Services\DepositPlan::applies($this) || $this->estimated_total === null
                ? 0.0
                : round(max((float) $this->estimated_total - $amount, 0), 2),
        ];
    }

    public function getDaysUntilReturnAttribute(): int
    {
        $today = now()->startOfDay();
        $endDate = $this->end_date ? \Carbon\Carbon::parse($this->end_date) : null;
        
        if (!$endDate) {
            return 0;
        }
        
        return $today->diffInDays($endDate, false);
    }

    /**
     * Statuses where the tank is confirmed and somewhere in the fulfillment
     * pipeline (not yet returned/completed) — used for return-tracking checks.
     */
    public const ACTIVE_STATUSES = ['approved', 'preparing', 'in_transit', 'delivered'];

    /**
     * Statuses where the cylinder has physically left the premises.
     *
     * Deliberately narrower than ACTIVE_STATUSES, which also covers 'approved'
     * and 'preparing' — a tank reserved or staged is still on site. Release
     * happens at dispatch, so only these two count as out.
     */
    public const RELEASED_STATUSES = ['in_transit', 'delivered'];

    /**
     * The only status a request may be cancelled from.
     *
     * This is what makes "cancelled before release" true by construction
     * rather than by luck: a pending request has no tank assigned and no
     * rental record, so nothing has gone out. Cancelling something already
     * released would need tank restocking, rental teardown and deposit
     * refunding, none of which exist — so it is refused instead.
     */
    public const CANCELLABLE_STATUSES = ['pending'];

    public function isCancellable(): bool
    {
        return in_array($this->status, self::CANCELLABLE_STATUSES, true);
    }

    public function wasReleased(): bool
    {
        return in_array($this->status, self::RELEASED_STATUSES, true)
            || $this->pod_delivered_at !== null;
    }

    /**
     * Which side of release a cancellation fell on, given the status it was
     * cancelled from. Kept here so the controllers, the label and the audit
     * log cannot drift apart on the definition.
     */
    public static function cancellationStage(string $statusBeforeCancel): string
    {
        return in_array($statusBeforeCancel, self::RELEASED_STATUSES, true)
            ? 'during rental'
            : 'before release';
    }

    public function isOverdue(): bool
    {
        return $this->getDaysUntilReturnAttribute() < 0 && in_array($this->status, self::ACTIVE_STATUSES, true);
    }

    public function isDueSoon(): bool
    {
        $daysUntil = $this->getDaysUntilReturnAttribute();
        return $daysUntil >= 0 && $daysUntil <= 3 && in_array($this->status, self::ACTIVE_STATUSES, true);
    }

    public static function getOverdueTanks()
    {
        return self::with(['customer', 'rental'])
            ->where(function($query) {
                $query->whereIn('status', self::ACTIVE_STATUSES)
                      ->orWhereHas('rental', function($q) {
                          $q->where('status', 'active');
                      });
            })
            ->where('end_date', '<', now())
            ->orderBy('end_date', 'desc')
            ->get();
    }
}
