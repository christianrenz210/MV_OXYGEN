<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * One pre-employment document on file for a staff member. The file itself
 * is a StoredImage, served only through the admin Staff route — never the
 * public /storage path, since these are IDs and clearances.
 */
class StaffRequirement extends Model
{
    protected $fillable = [
        'user_id',
        'requirement',
        'file_path',
        'file_name',
        'mime',
        'expires_at',
        'verified_at',
        'verified_by',
        'notes',
        'document_type',
    ];

    protected $casts = [
        'expires_at' => 'date',
        'verified_at' => 'datetime',
    ];

    protected $hidden = ['file_path'];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function verifier(): BelongsTo
    {
        return $this->belongsTo(User::class, 'verified_by');
    }
}
