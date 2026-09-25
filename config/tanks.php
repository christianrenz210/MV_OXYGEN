<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Tank Sizes / Capacity
    |--------------------------------------------------------------------------
    |
    | Selectable sizes shown when a customer picks a tank on a rental request.
    | Stated in millilitres, as the panelists asked, with the litre figure
    | alongside because that is how cylinders are labelled and ordered.
    |
    | THESE CAPACITIES ARE STILL PLACEHOLDERS. The millilitre conversion is
    | exact, but the underlying 10/20/40/50 L figures were invented before the
    | business confirmed what it actually stocks. Replace them with the real
    | cylinder capacities — edit this list and the whole app follows.
    |
    | Existing rental requests keep whatever string they were saved with, so
    | changing this list never rewrites history.
    |
    */

    'sizes' => [
        '10,000 mL (10 L)',
        '20,000 mL (20 L)',
        '40,000 mL (40 L)',
        '50,000 mL (50 L)',
    ],

    /*
    |--------------------------------------------------------------------------
    | Low Stock Threshold
    |--------------------------------------------------------------------------
    |
    | A tank type is "low stock" at or below this many cylinders. One number
    | for the whole app: the public availability badges, the inventory alert,
    | the cashier dashboard and the reports all read it, so the customer and
    | the admin can never be told different things about the same tank.
    |
    */

    'low_stock_threshold' => 10,

    /*
    |--------------------------------------------------------------------------
    | Minimum Security Deposit
    |--------------------------------------------------------------------------
    |
    | A tank is not released until at least this much deposit has been taken.
    | The rentals list already flagged anything under ₱1,000 as "below
    | minimum" without stopping it; this is the number that flag was written
    | against, now enforced at dispatch as well as displayed.
    |
    | Set to 0 to release without requiring a deposit.
    |
    */

    'minimum_deposit' => 1000,

    /*
    |--------------------------------------------------------------------------
    | Cancellation Reasons
    |--------------------------------------------------------------------------
    |
    | Offered when staff cancel a rental request. The dropdown and the
    | validation both read this list, so they cannot drift apart.
    |
    | Only a request still awaiting review can be cancelled. Once a tank has
    | been approved and released it is closed off through Return instead, so
    | every reason here describes something that happened before the cylinder
    | left the premises.
    |
    */

    'cancellation_reasons' => [
        'Customer changed their mind',
        'Customer unreachable',
        'Duplicate request',
        'Tank type unavailable',
        'Delivery area not serviceable',
        'Other',
    ],

];
