<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Transaction extends Model
{
    protected $fillable = [
        'customer_id',
        'tank_id',
        'transaction_type',
        'transaction_date',
    ];

    protected $casts = [
        'transaction_date' => 'date',
        'customer_id' => 'integer',
    ];

    protected $appends = ['physical_tank_id'];

    public function customer()
    {
        return $this->belongsTo(Customer::class, 'customer_id', 'id');
    }

    /**
     * The physical cylinder this transaction refers to, e.g. OXY-0021.
     *
     * `tank_id` historically stored the tank *type* ("Acetylene"), because
     * that is what RentalController wrote. New rows store the assigned
     * cylinder code instead, so the column now holds either shape and this
     * tells them apart rather than presenting a type as if it were an asset id.
     * Returns null for the legacy rows, so the UI can say so honestly.
     */
    public function getPhysicalTankIdAttribute(): ?string
    {
        $value = trim((string) $this->tank_id);

        if ($value === '') {
            return null;
        }

        return preg_match('/^[A-Z]{2,5}-\d{3,}$/', $value) === 1 ? $value : null;
    }
}
