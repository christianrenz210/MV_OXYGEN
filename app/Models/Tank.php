<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

/**
 * One physical cylinder.
 *
 * This used to be an aggregate: one row per tank *type* carrying a quantity,
 * so production held a single Acetylene row standing for 71 cylinders that
 * shared one ID, one status and one refill date. Each row is now a real
 * cylinder, and how many there are is counted, not stored.
 *
 * `tank_type` is kept beside `tank_type_id` as a copy of the type's name, so
 * the many existing where('tank_type', …) queries keep working. TankType keeps
 * it in step if a type is renamed.
 */
class Tank extends Model
{
    public const STATUS_AVAILABLE = 'available';

    /** Promised to an approved rental but still on the premises. */
    public const STATUS_RESERVED = 'reserved';

    /** Out with a customer. */
    public const STATUS_RENTED = 'rented';

    public const STATUS_MAINTENANCE = 'maintenance';

    /** Out of service for good. Cylinders are retired, never deleted. */
    public const STATUS_RETIRED = 'retired';

    protected $fillable = [
        'tank_id',
        'tank_type',
        'tank_type_id',
        'size',
        'status',
        'last_refilled_at',
    ];

    protected $casts = [
        'last_refilled_at' => 'datetime',
    ];

    protected $appends = [
        'artwork_url',
    ];

    protected static function booted(): void
    {
        static::creating(function (self $tank) {
            // Callers name the type; resolve the row so both columns agree.
            if (! $tank->tank_type_id && $tank->tank_type) {
                $tank->tank_type_id = TankType::named($tank->tank_type)->id;
            }

            if (! $tank->tank_type && $tank->tank_type_id) {
                $tank->tank_type = TankType::find($tank->tank_type_id)?->name;
            }

            $tank->status ??= self::STATUS_AVAILABLE;

            if (empty($tank->tank_id)) {
                $tank->tank_id = static::generateTankId($tank->tank_type);
            }
        });
    }

    public function type(): BelongsTo
    {
        return $this->belongsTo(TankType::class, 'tank_type_id');
    }

    public function refills(): HasMany
    {
        return $this->hasMany(TankRefill::class)->orderByDesc('refilled_at');
    }

    public function latestRefill(): HasOne
    {
        return $this->hasOne(TankRefill::class)->latestOfMany('refilled_at');
    }

    public function maintenances(): HasMany
    {
        return $this->hasMany(Maintenance::class);
    }

    public function rentalRequests(): BelongsToMany
    {
        return $this->belongsToMany(RentalRequest::class, 'rental_request_tanks')->withTimestamps();
    }

    /**
     * The type's rental rate.
     *
     * Price moved to TankType. This accessor keeps the handful of places that
     * read `$tank->price` — billing, the cashier — answering with the rate of
     * the type the cylinder belongs to.
     */
    public function getPriceAttribute(): float
    {
        return (float) ($this->type?->rental_rate ?? 0);
    }

    /**
     * Build a unique asset code for a physical cylinder, e.g. ACE-0042.
     *
     * Sequential per prefix: the next number after the highest already
     * issued. This was random before, because counting *rows* reissued an ID
     * as soon as one was deleted. Counting from the highest suffix does not,
     * and cylinders are retired rather than deleted, so the highest never goes
     * away. Argon Big and Argon Small share the ARG prefix and so share a
     * sequence — unique, merely interleaved.
     */
    public static function generateTankId(?string $tankType): string
    {
        $prefix = static::prefixFor($tankType);

        $highest = static::query()
            ->where('tank_id', 'like', $prefix . '-%')
            ->pluck('tank_id')
            ->map(fn ($id) => (int) substr($id, strlen($prefix) + 1))
            ->max() ?? 0;

        return $prefix . '-' . str_pad((string) ($highest + 1), 4, '0', STR_PAD_LEFT);
    }

    /**
     * The cylinder drawing for this tank, matched on the gas in its type.
     *
     * Keyword-matched rather than looked up exactly, because inventory holds
     * free-text type names from before the catalogue existed.
     */
    public function getArtworkUrlAttribute(): ?string
    {
        foreach (config('tanks.artwork_keywords', []) as $needle => $artwork) {
            if (stripos((string) $this->tank_type, $needle) !== false) {
                return "/images/tanks/{$artwork}.png";
            }
        }

        return null;
    }

    /**
     * The three-letter code that identifies a cylinder's gas at a glance.
     */
    public static function prefixFor(?string $tankType): string
    {
        $type = (string) $tankType;

        foreach ([
            'oxygen' => 'OXY',
            'argon' => 'ARG',
            'nitro' => 'NIT',
            'acetylene' => 'ACE',
            'flask' => 'FLS',
        ] as $needle => $code) {
            if (stripos($type, $needle) !== false) {
                return $code;
            }
        }

        return 'TANK';
    }
}
