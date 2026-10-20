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
    | can flag a document that has lapsed or is about to.
    |
    | The business asks for one valid ID only (20 Oct 2026); NBI, barangay
    | and medical clearances and the bio-data were dropped. A rider's licence
    | number and expiry are still kept in their details. To ask for more,
    | add entries here in the same shape. Keys are stored on uploads, so
    | rename a label freely but keep the key.
    |
    */

    'requirements' => [
        'valid_id' => [
            'label' => 'Valid ID',
            'hint' => 'Any government-issued ID: PhilID, UMID, passport, driver\'s license, voter\'s ID…',
            'roles' => ['cashier', 'rider'],
            'required' => true,
            'expires' => false,
            // Picked from a dropdown when uploading: the IDs commonly accepted
            // as valid government IDs in the Philippines.
            'types' => [
                'Philippine National ID (PhilSys / ePhilID)',
                'Passport',
                "Driver's License",
                'UMID',
                'SSS ID',
                'GSIS e-Card',
                'PRC ID',
                "Voter's ID / Voter's Certification",
                'Postal ID',
                'PhilHealth ID',
                'TIN ID',
                'Pag-IBIG Loyalty Card',
                'Senior Citizen ID',
                'PWD ID',
                'OWWA / OFW ID',
                'Barangay ID',
                'School ID',
            ],
        ],
    ],

    // A dated requirement within this many days of its expiry is flagged.
    'expiring_within_days' => 30,

];
