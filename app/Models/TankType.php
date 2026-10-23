<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * A kind of cylinder — "Acetylene", "Argon Big" — and what it rents for.
 *
 * Before this, the type lived as a free-text column on every tank row and the
 * price sat beside a quantity, so one row stood for a whole stock line. The
 * type now owns the rate and the representative image; each physical cylinder
 * is a Tank that belongs to one.
 */
class TankType extends Model
{
    protected $fillable = [
        'name',
        'rental_rate',
        'content_price',
        'deposit_price',
        'image',
    ];

    protected $casts = [
        'rental_rate' => 'decimal:2',
        'content_price' => 'decimal:2',
        'deposit_price' => 'decimal:2',
    ];

    protected $appends = [
        'rate_label',
        'image_url',
        'artwork_url',
    ];

    protected static function booted(): void
    {
        // Tanks carry the type name as well, so every existing
        // where('tank_type', …) query keeps working. Keep it in step.
        static::updated(function (self $type) {
            if ($type->wasChanged('name')) {
                $type->tanks()->update(['tank_type' => $type->name]);
            }
        });
    }

    public function tanks(): HasMany
    {
        return $this->hasMany(Tank::class);
    }

    /**
     * "₱1,100 per 7-day rental": the price of one cylinder for one rental
     * period, not a delivery time.
     *
     * The rate basis comes from config because the owner has not confirmed
     * it. The code charges a flat price per cylinder for a default seven-day
     * rental, so that is what the label says until told otherwise.
     */
    public function getRateLabelAttribute(): string
    {
        $days = (int) config('tanks.rate_basis_days', 7);
        $basis = $days === 1 ? 'day' : "{$days}-day rental";

        return '₱' . number_format((float) $this->rental_rate, 0) . " per {$basis}";
    }

    /** The uploaded picture's URL, or null. May 404: uploads do not persist on Vercel. */
    public function getImageUrlAttribute(): ?string
    {
        if (! $this->image) {
            return null;
        }

        return str_starts_with($this->image, '/') ? $this->image : '/storage/' . ltrim($this->image, '/');
    }

    /**
     * The catalogue cylinder drawn for this gas — never the upload.
     *
     * Kept apart from image_url on purpose. The pages try the upload first and
     * fall back to this; if this preferred the upload too, a missing file would
     * be its own fallback and the card would show nothing.
     */
    public function getArtworkUrlAttribute(): ?string
    {
        foreach (config('tanks.artwork_keywords', []) as $needle => $artwork) {
            if (stripos((string) $this->name, $needle) !== false) {
                return "/images/tanks/{$artwork}.png";
            }
        }

        return null;
    }

    /**
     * Resolve by name, creating the type the first time it is seen — at the
     * board price for that item (config tanks.catalogue), not ₱0.
     */
    public static function named(string $name, ?float $rate = null): self
    {
        $name = trim($name);
        $rate ??= (float) (collect(config('tanks.catalogue', []))
            ->first(fn ($item, $key) => strcasecmp((string) $key, $name) === 0)['rate'] ?? 0);

        return static::firstOrCreate(['name' => $name], ['rental_rate' => $rate]);
    }
}
