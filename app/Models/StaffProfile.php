<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** What an employer keeps on a cashier or rider (see the create_staff_tables migration). */
class StaffProfile extends Model
{
    protected $fillable = [
        'user_id',
        'address',
        'birthdate',
        'date_hired',
        'emergency_contact_name',
        'emergency_contact_number',
        'sss_no',
        'philhealth_no',
        'pagibig_no',
        'tin_no',
        'license_no',
        'license_expiry',
        'vehicle_type',
        'plate_no',
        'notes',
    ];

    protected $casts = [
        'birthdate' => 'date',
        'date_hired' => 'date',
        'license_expiry' => 'date',
    ];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
