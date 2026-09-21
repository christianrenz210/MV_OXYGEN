<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Tank Sizes / Capacity
    |--------------------------------------------------------------------------
    |
    | Selectable sizes shown when a customer picks a tank on a rental request.
    | These are placeholders until the business confirms its actual sizes —
    | edit this list and the whole app follows.
    |
    */

    'sizes' => [
        '10 L',
        '20 L',
        '40 L',
        '50 L',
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

];
