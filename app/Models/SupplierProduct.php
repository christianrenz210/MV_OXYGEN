<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class SupplierProduct extends Model
{
    use HasFactory;

    protected $fillable = [
        'supplier_id',
        'product_name',
        'product_type',
        'description',
        'price',
        'stock_quantity',
        'unit',
        'is_active',
    ];

    protected $casts = [
        'price' => 'decimal:2',
        'stock_quantity' => 'integer',
        'is_active' => 'boolean',
    ];

    protected $appends = [
        'artwork_url',
        'size_scale',
    ];

    public function supplier(): BelongsTo
    {
        return $this->belongsTo(Supplier::class);
    }

    /** Lowercase, letters and digits only — for comparing hand-typed names. */
    private function normalise(?string $value): string
    {
        return preg_replace('/[^a-z0-9]/', '', strtolower((string) $value));
    }

    /**
     * Which catalogue item this row is, even when nobody recorded it.
     *
     * Products created before the catalogue existed have no product_type, so
     * fall back to matching their free-text name. The comparison ignores case
     * and spacing because suppliers typed these by hand.
     */
    public function resolvedType(): ?string
    {
        $catalogue = config('tanks.catalogue', []);

        if ($this->product_type && isset($catalogue[$this->product_type])) {
            return $this->product_type;
        }

        $needle = $this->normalise($this->product_name);

        foreach (array_keys($catalogue) as $name) {
            if ($this->normalise($name) === $needle) {
                return $name;
            }
        }

        return null;
    }

    /**
     * The cylinder drawing for this product, or null when there is none.
     *
     * Resolved from config rather than stored on the row: the artwork belongs
     * to the product type, so deriving it means a row can never end up showing
     * the wrong cylinder because a path was saved and the catalogue moved on.
     */
    public function getArtworkUrlAttribute(): ?string
    {
        $type = $this->resolvedType();
        $artwork = $type ? config("tanks.catalogue.{$type}.artwork") : null;

        if ($artwork) {
            return "/images/tanks/{$artwork}.png";
        }

        // No catalogue match at all — a misspelling like "Medical Oxygen
        // Meduim", or something not on the board. Match the gas word so the
        // row still shows the right cylinder instead of an empty box.
        foreach (config('tanks.artwork_keywords', []) as $needle => $file) {
            if (stripos((string) $this->product_name, $needle) !== false) {
                return "/images/tanks/{$file}.png";
            }
        }

        return null;
    }

    /**
     * How tall to draw it, as a fraction of the largest cylinder.
     *
     * One drawing per gas covers every variant, so a Medium and a Big differ
     * only in rendered height. Anything unrecognised draws full height rather
     * than vanishing.
     */
    public function getSizeScaleAttribute(): float
    {
        $type = $this->resolvedType();

        return (float) ($type ? config("tanks.catalogue.{$type}.scale", 1.0) : 1.0);
    }
}
