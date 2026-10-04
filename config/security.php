<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Flooding
    |--------------------------------------------------------------------------
    |
    | A device (or, without one, an IP) opening more pages than this in one
    | minute is blocked automatically and stays blocked until the admin
    | unblocks it (Admin → Settings → Security). Normal browsing is a few
    | pages a minute; the visitor who prompted this opened 717 in 3 minutes.
    |
    */

    'flood_per_minute' => (int) env('SECURITY_FLOOD_PER_MINUTE', 120),

];
