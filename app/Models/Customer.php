<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Customer extends Model
{
    protected $primaryKey = 'id';

    /** A record typed in at the counter, with no login of its own. */
    public const SOURCE_WALK_IN = 'walk_in';

    /** A customer who signed up and has a user account. */
    public const SOURCE_ONLINE = 'online';

    public const SOURCES = [self::SOURCE_ONLINE, self::SOURCE_WALK_IN];

    /** The address test accounts start with (test-accounts:create): not a real one. */
    public const TEST_ADDRESS_PLACEHOLDER = 'Test account - update the address before requesting delivery';

    /**
     * Reasons offered when an account is deactivated or archived.
     *
     * Kept here rather than in the form so the dropdown and the validation
     * rule cannot drift apart.
     */
    public const STATUS_REASONS = [
        'Duplicate Account',
        'Customer Request',
        'Policy Violation',
        'Non-payment',
        'No longer renting',
        'Other',
    ];

    protected $fillable = [
        'name',
        'first_name',
        'middle_name',
        'last_name',
        'suffix',
        'account_source',
        'contact_number',
        'address',
        'house_no',
        'street',
        'barangay',
        'municipality',
        'province',
        'status',
        'status_reason',
        'total_rentals',
        'join_date',
        'profile_image',
    ];

    protected $casts = [
        'total_rentals' => 'integer',
        'id' => 'integer',
    ];

    protected static function booted(): void
    {
        // `customers.name` is still what the rest of the system joins on, so
        // it is kept composed from the parts rather than left to drift. Only
        // recomposed when the parts are actually supplied, which leaves the
        // older name-only paths (and the Admin row) alone.
        static::saving(function (Customer $customer) {
            if (filled($customer->first_name) || filled($customer->last_name)) {
                $composed = static::composeName(
                    $customer->first_name,
                    $customer->middle_name,
                    $customer->last_name,
                    $customer->suffix,
                );

                if ($composed !== '') {
                    $customer->name = $composed;
                }
            }

            if ($customer->hasStructuredAddress()) {
                $customer->address = static::composeAddress(
                    $customer->house_no,
                    $customer->street,
                    $customer->barangay,
                    $customer->municipality,
                    $customer->province,
                );
            }
        });
    }

    public static function composeName(?string $first, ?string $middle, ?string $last, ?string $suffix): string
    {
        return trim(implode(' ', array_filter([
            trim((string) $first),
            trim((string) $middle),
            trim((string) $last),
            trim((string) $suffix),
        ], 'strlen')));
    }

    /**
     * House / street on one line, then barangay, municipality, province.
     */
    public static function composeAddress(
        ?string $houseNo,
        ?string $street,
        ?string $barangay,
        ?string $municipality,
        ?string $province,
    ): string {
        $line = trim(implode(' ', array_filter([
            trim((string) $houseNo),
            trim((string) $street),
        ], 'strlen')));

        return implode(', ', array_filter([
            $line,
            trim((string) $barangay),
            trim((string) $municipality),
            trim((string) $province),
        ], 'strlen'));
    }

    public function hasStructuredAddress(): bool
    {
        foreach (['house_no', 'street', 'barangay', 'municipality', 'province'] as $part) {
            if (filled($this->{$part})) {
                return true;
            }
        }

        return false;
    }

    public function isWalkIn(): bool
    {
        return $this->account_source === self::SOURCE_WALK_IN;
    }

    public function transactions()
    {
        return $this->hasMany(Transaction::class, 'customer_id', 'id');
    }

    public function rentalRequests()
    {
        return $this->hasMany(RentalRequest::class, 'customer_id', 'id');
    }

    public function user()
    {
        return $this->hasOne(User::class, 'name', 'name');
    }
}
