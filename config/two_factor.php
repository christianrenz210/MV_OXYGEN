<?php

return [

    /*
    | Where the admin's login code is sent.
    |
    | The admin account's own address is on a domain that does not exist, so
    | a code sent there could never arrive. Set ADMIN_2FA_EMAIL to a real
    | inbox. Left empty, the admin signs in without a code rather than being
    | locked out, and a warning is logged each time.
    */
    'admin_code_email' => env('ADMIN_2FA_EMAIL'),

    // "Don't ask again on this device" lasts this many days.
    'trust_days' => 30,

    // A login code is good for this long.
    'code_minutes' => 10,

    'trusted_cookie' => 'mv_trusted_device',

];
