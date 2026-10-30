<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Notification Emails
    |--------------------------------------------------------------------------
    |
    | Every notification stays in the bell and is also sent to the person's
    | email, so customers, admins, riders and suppliers hear of it even when
    | the system is not open.
    |
    | Left out, so nobody gets the same news twice: "Rental Approved", which
    | already sends its own email (RentalApprovedMail), and the sign-in code
    | alert, which arrives with the login code email. Titles match exactly.
    |
    */

    'email' => (bool) env('NOTIFICATION_EMAILS', true),

    'email_except' => [
        'Rental Approved',
        'Someone is signing in to your account',
    ],

];
