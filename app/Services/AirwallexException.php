<?php

namespace App\Services;

use Illuminate\Http\Client\Response;
use RuntimeException;

/**
 * An error reported by the Airwallex API, keeping the error code so callers can
 * tell "this account isn't set up for GCash yet" apart from "the request failed".
 */
class AirwallexException extends RuntimeException
{
    public function __construct(
        string $message,
        public readonly ?string $errorCode = null,
    ) {
        parent::__construct($message);
    }

    public static function fromResponse(string $context, Response $response): self
    {
        $code = $response->json('code');
        $detail = $response->json('message') ?? $response->body();

        return new self($context.': '.$detail, is_string($code) ? $code : null);
    }

    /**
     * True when Airwallex is reachable and the credentials work, but the account
     * cannot take this payment — typically because Payment Acceptance or the
     * GCash payment method has not been activated yet.
     */
    public function isAccountNotReady(): bool
    {
        return in_array($this->errorCode, [
            'configuration_error',
            'permission_denied',
            'unsupported_payment_method',
            'currency_not_supported',
        ], true);
    }
}
