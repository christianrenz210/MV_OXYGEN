<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** An address mail could not be delivered to (see the create_email_bounces migration). */
class EmailBounce extends Model
{
    protected $fillable = ['email', 'event', 'reason', 'user_id'];

    /** Has mail to this address been refused as undeliverable? */
    public static function isDead(?string $email): bool
    {
        $email = strtolower(trim((string) $email));

        return $email !== '' && static::where('email', $email)->exists();
    }
}
