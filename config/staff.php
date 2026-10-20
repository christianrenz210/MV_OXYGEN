<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Staff Roles
    |--------------------------------------------------------------------------
    |
    | The accounts the Staff page manages. Admins are not listed: they run the
    | page. Suppliers have their own module.
    |
    */

    'roles' => [
        'cashier' => 'Cashier',
        'rider' => 'Delivery Rider',
    ],

    /*
    |--------------------------------------------------------------------------
    | Pre-employment Requirements
    |--------------------------------------------------------------------------
    |
    | The documents kept on file for each staff role. 'required' items count
    | towards "complete"; 'expires' asks for the validity date, so the page
    | can flag a clearance or licence that has lapsed or is about to.
    |
    | A starting list from common Philippine hiring practice — change it to
    | what the business actually asks for. Keys are stored on uploads, so
    | rename a label freely but keep the key.
    |
    */

    'requirements' => [
        'valid_id' => [
            'label' => 'Valid Government ID',
            'hint' => 'PhilID, UMID, passport, driver\'s licence, voter\'s ID…',
            'roles' => ['cashier', 'rider'],
            'required' => true,
            'expires' => false,
        ],
        'nbi_clearance' => [
            'label' => 'NBI Clearance',
            'hint' => 'Valid for one year from issue.',
            'roles' => ['cashier', 'rider'],
            'required' => true,
            'expires' => true,
        ],
        'barangay_clearance' => [
            'label' => 'Barangay Clearance',
            'hint' => 'From the barangay of residence.',
            'roles' => ['cashier', 'rider'],
            'required' => true,
            'expires' => true,
        ],
        'medical_certificate' => [
            'label' => 'Medical Certificate',
            'hint' => 'Fit-to-work certificate.',
            'roles' => ['cashier', 'rider'],
            'required' => true,
            'expires' => true,
        ],
        'biodata' => [
            'label' => 'Bio-data / Resume',
            'hint' => 'With a recent photo.',
            'roles' => ['cashier', 'rider'],
            'required' => true,
            'expires' => false,
        ],
        'drivers_license' => [
            'label' => "Driver's License",
            'hint' => 'Front and back, showing the restriction codes.',
            'roles' => ['rider'],
            'required' => true,
            'expires' => true,
        ],
        'vehicle_or_cr' => [
            'label' => 'Vehicle OR/CR',
            'hint' => 'Only when the rider delivers with their own motorcycle.',
            'roles' => ['rider'],
            'required' => false,
            'expires' => true,
        ],
    ],

    // A dated requirement within this many days of its expiry is flagged.
    'expiring_within_days' => 30,

];
