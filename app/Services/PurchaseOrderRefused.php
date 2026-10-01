<?php

namespace App\Services;

use RuntimeException;

/** A purchase order step that cannot happen; the message is shown to the user as is. */
class PurchaseOrderRefused extends RuntimeException
{
}
