<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Service Area
    |--------------------------------------------------------------------------
    |
    | Deliveries go to General Tinio (formerly Papaya), Nueva Ecija. The
    | barangays are the same thirteen the rental request form offers.
    |
    */

    'municipality' => 'General Tinio',
    'province' => 'Nueva Ecija',

    'barangays' => [
        'Padolina', 'Concepcion', 'Rio Chico', 'Pias', 'Nazareth', 'San Pedro', 'Poblacion West',
        'Poblacion Central', 'Sampaguita', 'Bago', 'Poblacion East', 'Pulong Matong', 'Palale',
    ],

    /*
    |--------------------------------------------------------------------------
    | Known Streets per Barangay
    |--------------------------------------------------------------------------
    |
    | Suggested when a customer picks a barangay at sign-up. Left empty on
    | purpose: no verified street list for each barangay has been supplied,
    | and a guessed street name would send a rider to the wrong place. Add
    | the owner's list here, e.g. 'Bago' => ['Rizal St', 'Mabini St'].
    |
    | Streets customers have already saved for a barangay are suggested too,
    | so the list grows on its own. The field stays free text either way.
    |
    */

    'streets' => [],

];
