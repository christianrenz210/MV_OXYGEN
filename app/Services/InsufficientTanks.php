<?php

namespace App\Services;

use RuntimeException;

/**
 * Asked for more cylinders of a type than are on the shelf.
 *
 * Approving a rental used to carry on regardless — it approved the request,
 * assigned no tank and logged "No available tanks found". Now it stops and
 * says so, because a rental with no cylinder behind it cannot be delivered.
 */
class InsufficientTanks extends RuntimeException
{
    public function __construct(
        public readonly string $type,
        public readonly int $wanted,
        public readonly int $available,
    ) {
        parent::__construct(
            $available === 0
                ? "No {$type} cylinders are available."
                : "Only {$available} {$type} cylinder" . ($available === 1 ? ' is' : 's are')
                    . " available; {$wanted} needed."
        );
    }
}
