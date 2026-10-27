<?php

namespace Tests;

use App\Support\DeviceId;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;

abstract class TestCase extends BaseTestCase
{
    /**
     * The pricing tests check content, deposit and delivery fee as they were
     * written, before VAT. VAT itself is tested on its own (VatTest), which
     * turns it back on.
     */
    protected function setUp(): void
    {
        parent::setUp();
        config(['tanks.vat.rate' => 0.0]);
    }

    /** Forget the device cookie set with withUnencryptedCookie(), so the next request comes from a fresh browser. */
    public function flushDeviceCookie(): static
    {
        unset($this->unencryptedCookies[DeviceId::COOKIE]);

        return $this;
    }
}
