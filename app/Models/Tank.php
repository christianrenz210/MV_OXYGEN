<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Tank extends Model
{
    protected $fillable = [
        'tank_type',
        'quantity',
        'price',
        'last_refilled',
        'status',
        'tank_id',
        'image',
    ];

    protected $casts = [
        'quantity' => 'integer',
        'price' => 'decimal:2',
        'active_rental_count' => 'integer',
    ];

    protected $appends = [
        'artwork_url',
    ];

    protected static function boot()
    {
        parent::boot();

        static::creating(function ($tank) {
            if (empty($tank->tank_id)) {
                $tank->tank_id = static::generateTankId($tank->tank_type);
            }
        });
    }

    /**
     * Build a unique asset code for a physical cylinder, e.g. ACE-4821.
     *
     * The suffix is random rather than a running count. Counting rows breaks as
     * soon as one is deleted: the count drops, the next cylinder is handed an id
     * that already exists, and the unique index rejects the insert. It also gave
     * every type one shared sequence, so argon started at 0002 simply because
     * acetylene had taken 0001.
     */
    public static function generateTankId(?string $tankType): string
    {
        $prefix = static::prefixFor($tankType);

        // Widen the pool if the short one is crowded, so this stays terminating
        // even for an improbably large fleet.
        foreach ([4, 4, 5, 6] as $attempt => $digits) {
            for ($i = 0; $i < 25; $i++) {
                $candidate = $prefix . '-' . str_pad((string) random_int(1, (10 ** $digits) - 1), $digits, '0', STR_PAD_LEFT);

                if (! static::where('tank_id', $candidate)->exists()) {
                    return $candidate;
                }
            }
        }

        // Unreachable in practice; better than silently returning a duplicate.
        return $prefix . '-' . str_pad((string) random_int(1, 999999999), 9, '0', STR_PAD_LEFT);
    }

    /**
     * The cylinder drawing for this tank, matched on the gas in its type.
     *
     * Derived rather than stored, and keyword-matched rather than looked up
     * exactly, because inventory holds free-text types from before the
     * catalogue existed — "Argon Big", "Medical Oxygen Medium", "Nitro".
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
    private static function prefixFor(?string $tankType): string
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
