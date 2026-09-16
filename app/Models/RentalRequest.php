<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasOne;

class RentalRequest extends Model
{
    protected $fillable = [
        'customer_id',
        'recipient_name',
        'request_type',
        'product_id',
        'tank_type',
        'tank_size',
        'assigned_tank_id',
        'rider_id',
        'quantity',
        'start_date',
        'end_date',
        'purpose',
        'contact_number',
        'address',
        'status',
        'priority',
        'delivery_fee',
        'payment_type',
        'payment_method',
        'amount_paid',
        'cash_amount',
        'reference_number',
        'payment_intent_id',
        'payment_intent_status',
        'paid_at',
        'admin_notes',
        'rejected_reason',
        'tracking_number',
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
        'paid_at' => 'datetime',
    ];

    protected $appends = [
        'days_until_return'
    ];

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

    public function rental(): HasOne
    {
        return $this->hasOne(Rental::class);
    }

    public function assignedTank(): BelongsTo
    {
        return $this->belongsTo(Tank::class, 'assigned_tank_id', 'tank_id');
    }

    public function maintenance()
    {
        return $this->hasOne(Maintenance::class, 'tank_type', 'tank_type');
    }

    public function getPrimaryTankTypeAttribute(): string
    {
        return trim(explode(',', (string) $this->tank_type)[0] ?? '');
    }

    public function getStatusBadgeAttribute(): string
    {
        return match($this->status) {
            'pending' => '<span class="px-2 py-1 text-xs rounded-full bg-yellow-100 text-yellow-800">Order Placed</span>',
            'approved' => '<span class="px-2 py-1 text-xs rounded-full bg-green-100 text-green-800">Confirmed</span>',
            'preparing' => '<span class="px-2 py-1 text-xs rounded-full bg-indigo-100 text-indigo-800">Preparing</span>',
            'in_transit' => '<span class="px-2 py-1 text-xs rounded-full bg-purple-100 text-purple-800">Out for Delivery</span>',
            'delivered' => '<span class="px-2 py-1 text-xs rounded-full bg-teal-100 text-teal-800">Delivered</span>',
            'rejected' => '<span class="px-2 py-1 text-xs rounded-full bg-red-100 text-red-800">Rejected</span>',
            'canceled' => '<span class="px-2 py-1 text-xs rounded-full bg-gray-100 text-gray-800">Cancelled</span>',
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
        } else {
            $tank = \App\Models\Tank::where('tank_type', $this->tank_type)->first();
            $unitPrice = $tank->price ?? ($this->product->price ?? 0);
            $totalAmount = (float) $unitPrice * max((int) $this->quantity, 1);
            $amountPaid = (float) ($this->amount_paid ?? 0);
        }

        $outstandingBalance = max($totalAmount - $amountPaid, 0);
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
    private const ACTIVE_STATUSES = ['approved', 'preparing', 'in_transit', 'delivered'];

    public function isOverdue(): bool
    {
        return $this->getDaysUntilReturnAttribute() < 0 && in_array($this->status, self::ACTIVE_STATUSES, true);
    }

    public function isDueSoon(): bool
    {
        $daysUntil = $this->getDaysUntilReturnAttribute();
        return $daysUntil >= 0 && $daysUntil <= 3 && in_array($this->status, self::ACTIVE_STATUSES, true);
    }

    public static function getTanksDueForReturn(int $days = 365)
    {
        $query = self::with(['customer', 'rental'])
            ->where(function($query) {
                $query->whereIn('status', self::ACTIVE_STATUSES)
                      ->orWhereHas('rental', function($q) {
                          $q->where('status', 'active');
                      });
            })
            ->where('end_date', '<=', now()->addDays($days))
            ->orderBy('end_date', 'asc');
            
        \Log::info('getTanksDueForReturn SQL: ' . $query->toSql());
        \Log::info('getTanksDueForReturn bindings: ', $query->getBindings());
        
        $results = $query->get();
        \Log::info('getTanksDueForReturn results count: ' . $results->count());
        
        // Log each result with status
        foreach ($results as $result) {
            \Log::info('Tank result - ID: ' . $result->id . ', Status: ' . $result->status . ', Customer: ' . ($result->customer ? $result->customer->name : 'No customer') . ', End Date: ' . $result->end_date);
        }
        
        return $results;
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
