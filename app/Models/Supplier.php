<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Supplier extends Model
{
    use HasFactory;

    /** A supplier still trading, and the only status that can be ordered from. */
    public const STATUS_ACTIVE = 'active';

    /** Temporarily switched off; still listed, still restorable. */
    public const STATUS_INACTIVE = 'inactive';

    /** Retired. Hidden from the default list, never deleted. */
    public const STATUS_ARCHIVED = 'archived';

    /**
     * Offered when an admin archives a supplier.
     *
     * Archiving takes a supplier out of service, so the panelists asked for a
     * reason to be recorded rather than the action happening on one click.
     * Mirrors Customer::STATUS_REASONS.
     */
    public const STATUS_REASONS = [
        'No longer trading',
        'Contract ended',
        'Duplicate record',
        'Pricing no longer competitive',
        'Quality or reliability issues',
        'Other',
    ];

    /**
     * How a supplier can be paid.
     *
     * These are the methods purchase order payments actually support
     * (purchase_order_payments.payment_method). Adding Bank Transfer here is
     * all that is needed to offer it, once payments accept it.
     */
    public const PAYMENT_METHODS = [
        'cash' => 'Cash',
        'gcash' => 'GCash',
    ];

    protected $fillable = [
        'user_id',
        'supplier_code',
        'status',
        'status_reason',
        'name',
        'plant_name',
        'address',
        'contact_person',
        'contact_number',
        'gcash_name',
        'gcash_number',
        'gcash_qr',
        'payment_methods',
        'email',
        'notes',
        'is_active',
        'oxygen_tank_price',
        'argon_small_price',
        'argon_big_price',
        'nitro_price',
        'medical_oxygen_big_price',
        'medical_oxygen_medium_price',
        'flask_type_standard_price',
        'flask_type_small_price',
        'industrial_oxygen_price',
        'acetylene_price',
    ];

    protected $appends = [
        'portal_state',
    ];

    protected $casts = [
        'payment_methods' => 'array',
        'is_active' => 'boolean',
        'oxygen_tank_price' => 'decimal:2',
        'argon_small_price' => 'decimal:2',
        'argon_big_price' => 'decimal:2',
        'nitro_price' => 'decimal:2',
        'medical_oxygen_big_price' => 'decimal:2',
        'medical_oxygen_medium_price' => 'decimal:2',
        'flask_type_standard_price' => 'decimal:2',
        'flask_type_small_price' => 'decimal:2',
        'industrial_oxygen_price' => 'decimal:2',
        'acetylene_price' => 'decimal:2',
    ];

    protected static function booted(): void
    {
        // Laravel fires `saving` before `creating`, so the default status is
        // applied here rather than there — otherwise status is still null when
        // is_active is derived from it, and every new supplier saves inactive.
        static::saving(function (self $supplier) {
            $supplier->status ??= self::STATUS_ACTIVE;

            // `is_active` is still read elsewhere (SupplierOrderController
            // lists suppliers to order from), so it follows `status` rather
            // than being left to drift.
            $supplier->is_active = $supplier->status === self::STATUS_ACTIVE;
        });

        static::created(function (self $supplier) {
            if (! $supplier->supplier_code) {
                // saveQuietly so this does not re-enter the hooks above.
                $supplier->forceFill(['supplier_code' => self::codeFor($supplier->id)])
                    ->saveQuietly();
            }
        });
    }

    /**
     * The code for a supplier, e.g. SUP-0004.
     *
     * Derived from the primary key rather than counted from the codes already
     * issued. A count-based code is reissued the moment the highest-numbered
     * supplier goes away, which would point an old purchase order at a
     * different company; auto-increment ids are never reused, so this cannot.
     */
    public static function codeFor(int $id): string
    {
        return 'SUP-' . str_pad((string) $id, 4, '0', STR_PAD_LEFT);
    }

    /** Suppliers that are not retired — what the list shows by default. */
    public function scopeVisible($query)
    {
        return $query->where('status', '!=', self::STATUS_ARCHIVED);
    }

    /** Whether GCash details are relevant for this supplier at all. */
    public function acceptsGcash(): bool
    {
        return in_array('gcash', $this->payment_methods ?? [], true);
    }

    public function isArchived(): bool
    {
        return $this->status === self::STATUS_ARCHIVED;
    }

    /** No account has been created for this supplier. */
    public const PORTAL_NONE = 'none';

    /** Account created and invited, but never actually signed in. */
    public const PORTAL_INVITED = 'invited';

    /** They have signed in at least once. */
    public const PORTAL_ACTIVE = 'active';

    /** Whether this supplier has a portal login yet. */
    public function hasPortalAccess(): bool
    {
        return $this->user_id !== null;
    }

    /**
     * How far along a supplier is in getting into the portal.
     *
     * Having an account is not the same as having used one. An invite creates
     * the account immediately but the supplier may never open the email, so a
     * card reading "has login" for someone who has never signed in tells the
     * admin nothing about whether to chase them.
     */
    public function getPortalStateAttribute(): string
    {
        if (! $this->user_id) {
            return self::PORTAL_NONE;
        }

        return $this->user?->last_login_at ? self::PORTAL_ACTIVE : self::PORTAL_INVITED;
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function rentals(): HasMany
    {
        return $this->hasMany(Rental::class);
    }

    public function supplierOrders(): HasMany
    {
        return $this->hasMany(SupplierOrder::class);
    }

    public function products(): HasMany
    {
        return $this->hasMany(SupplierProduct::class);
    }

    public function scopeActive($query)
    {
        return $query->where('is_active', true);
    }

    /**
     * Get the fixed price for a specific tank type
     */
    public function getFixedPrice(string $tankType): ?float
    {
        $priceField = match($tankType) {
            'Oxygen Tank' => 'oxygen_tank_price',
            'Argon Small' => 'argon_small_price',
            'Argon Big' => 'argon_big_price',
            'Nitro' => 'nitro_price',
            'Medical Oxygen Big' => 'medical_oxygen_big_price',
            'Medical Oxygen Medium' => 'medical_oxygen_medium_price',
            'Flask Type Standard' => 'flask_type_standard_price',
            'Flask Type Small' => 'flask_type_small_price',
            'Industrial Oxygen' => 'industrial_oxygen_price',
            'Acetylene' => 'acetylene_price',
            default => null
        };

        return $priceField ? $this->$priceField : null;
    }
}
