<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Merchant Name on GCash Receipts
    |--------------------------------------------------------------------------
    |
    | When a customer uploads a GCash receipt, the system checks that the
    | recipient shown on that receipt is this business — otherwise someone could
    | submit a screenshot of a payment they made to somebody else.
    |
    | Put the EXACT name that appears as the recipient on a real receipt here.
    | Add several entries if GCash renders the name more than one way (for
    | example a business name and the owner's personal name).
    |
    */

    'merchant_keywords' => [
        'MV Oxygen Trading',
    ],

    /*
    |--------------------------------------------------------------------------
    | Enforce the Merchant Check
    |--------------------------------------------------------------------------
    |
    | false — a receipt whose recipient cannot be matched is still accepted, but
    |         the customer sees a warning and staff verify it manually.
    |         Keep this while the business has no real GCash account yet.
    |
    | true  — a receipt that does not name this business is rejected outright.
    |         Switch to this once 'merchant_keywords' above holds the real name.
    |
    */

    'enforce_merchant' => false,

];
