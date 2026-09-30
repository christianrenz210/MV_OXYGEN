<?php

return [

    /*
    | Is the deposit taken before release refundable?
    |
    | The owner has not said. In the code it is the first payment toward the
    | rental charge: rentals.deposit_amount accumulates every payment, the
    | status turns "paid" once it covers the charge, and nothing refunds it.
    | So by default it counts as Rental Sales.
    |
    | Set true if the owner says it is returned when the tank comes back: up to
    | tanks.minimum_deposit of each online rental's payments is then reported
    | as "Security Deposits Held" instead of Rental Sales.
    */
    'deposits_are_refundable' => false,

    'per_page' => 25,

];
