<?php

namespace App\Services;

use RuntimeException;

/** A dispatch step that cannot happen; the message is shown to the user as is. */
class DispatchRefused extends RuntimeException
{
}
