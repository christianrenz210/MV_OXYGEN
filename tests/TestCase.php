<?php

namespace Tests;

use App\Support\DeviceId;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;

abstract class TestCase extends BaseTestCase
{
    /** Forget the device cookie set with withUnencryptedCookie(), so the next request comes from a fresh browser. */
    public function flushDeviceCookie(): static
    {
        unset($this->unencryptedCookies[DeviceId::COOKIE]);

        return $this;
    }
}
