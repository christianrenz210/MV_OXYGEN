<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * One cashier's shift at the till: opened with the cash in the drawer,
 * closed with a count of it.
 */
class CashierShift extends Model
{
    protected $fillable = [
        'code',
        'user_id',
        'started_at',
        'opening_cash',
        'start_selfie',
        'ended_at',
        'expected_cash',
        'counted_cash',
        'difference',
        'notes',
    ];

    protected $casts = [
        'started_at' => 'datetime',
        'ended_at' => 'datetime',
        'opening_cash' => 'decimal:2',
        'expected_cash' => 'decimal:2',
        'counted_cash' => 'decimal:2',
        'difference' => 'decimal:2',
    ];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** Payments taken at the till during this shift. */
    public function payments(): HasMany
    {
        return $this->hasMany(Deposit::class);
    }

    /** Walk-in refills taken on this shift. */
    public function counterRefills(): HasMany
    {
        return $this->hasMany(CounterRefill::class);
    }

    public function rentalRequests(): HasMany
    {
        return $this->hasMany(RentalRequest::class);
    }

    public function isOpen(): bool
    {
        return $this->ended_at === null;
    }

    /** The cashier's shift that is still open, if any. */
    public static function openFor(User $user): ?self
    {
        return static::where('user_id', $user->id)->whereNull('ended_at')->latest('id')->first();
    }

    /** Cash that should be in the drawer: opening cash plus cash taken. */
    public function expectedCash(): float
    {
        return round((float) $this->opening_cash + $this->cashTaken(), 2);
    }

    public function cashTaken(): float
    {
        return round((float) $this->payments()->where('payment_method', 'cash')->sum('amount')
            + (float) $this->counterRefills()->where('payment_method', 'cash')->sum('amount_paid'), 2);
    }

    public function gcashTaken(): float
    {
        return round((float) $this->payments()->where('payment_method', 'gcash')->sum('amount')
            + (float) $this->counterRefills()->where('payment_method', 'gcash')->sum('amount_paid'), 2);
    }

    /** "SH-260930-0001": the date, then the day's running number. */
    public static function nextCode(): string
    {
        $prefix = 'SH-' . now()->format('ymd') . '-';
        $last = static::where('code', 'like', $prefix . '%')->orderByDesc('code')->value('code');
        $n = $last ? (int) substr($last, -4) + 1 : 1;

        return $prefix . str_pad((string) $n, 4, '0', STR_PAD_LEFT);
    }
}
