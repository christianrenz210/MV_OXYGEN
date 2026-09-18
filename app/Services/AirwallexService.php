<?php

namespace App\Services;

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use RuntimeException;

/**
 * Airwallex Payments API — GCash QR flow.
 *
 * Unlike a static GCash QR, Airwallex tells us when the money actually lands:
 * the customer scans a QR tied to one payment intent, and Airwallex reports the
 * result by webhook (and by polling as a fallback).
 */
class AirwallexService
{
    private const TOKEN_CACHE_KEY = 'airwallex.access_token';

    public function isConfigured(): bool
    {
        return filled(config('services.airwallex.client_id'))
            && filled(config('services.airwallex.api_key'));
    }

    private function baseUrl(): string
    {
        return rtrim((string) config('services.airwallex.base_url'), '/');
    }

    /**
     * Access token, cached until shortly before it expires. Airwallex tokens
     * last 30 minutes and are meant to be reused rather than re-fetched.
     */
    public function token(): string
    {
        $cached = Cache::get(self::TOKEN_CACHE_KEY);
        if (is_string($cached) && $cached !== '') {
            return $cached;
        }

        if (! $this->isConfigured()) {
            throw new RuntimeException('Airwallex credentials are not configured.');
        }

        // Airwallex rejects this POST without a Content-Length header, so send an
        // explicit (empty) JSON body rather than no body at all.
        $response = Http::withHeaders([
            'x-client-id' => config('services.airwallex.client_id'),
            'x-api-key' => config('services.airwallex.api_key'),
        ])->withBody('{}', 'application/json')
          ->post($this->baseUrl().'/api/v1/authentication/login');

        if (! $response->successful()) {
            throw AirwallexException::fromResponse('Airwallex login failed', $response);
        }

        $token = (string) $response->json('token');
        $expiresAt = $response->json('expires_at');

        // Re-fetch a minute early so a request never rides an expiring token.
        $ttl = 25 * 60;
        if ($expiresAt) {
            $ttl = max(60, strtotime($expiresAt) - time() - 60);
        }

        Cache::put(self::TOKEN_CACHE_KEY, $token, $ttl);

        return $token;
    }

    private function request()
    {
        return Http::withToken($this->token())->acceptJson();
    }

    /**
     * Step 1 — reserve the amount to be collected.
     */
    public function createPaymentIntent(float $amount, string $merchantOrderId, string $returnUrl, string $currency = 'PHP'): array
    {
        $response = $this->request()->post($this->baseUrl().'/api/v1/pa/payment_intents/create', [
            'request_id' => (string) Str::uuid(),
            'amount' => round($amount, 2),
            'currency' => $currency,
            'merchant_order_id' => $merchantOrderId,
            'return_url' => $returnUrl,
        ]);

        if (! $response->successful()) {
            throw AirwallexException::fromResponse('Airwallex create intent failed', $response);
        }

        return $response->json();
    }

    /**
     * Step 2 — turn the intent into a scannable GCash QR.
     * The QR and fallback URL expire after 10 minutes.
     */
    public function confirmWithGcashQr(string $paymentIntentId): array
    {
        $response = $this->request()->post(
            $this->baseUrl()."/api/v1/pa/payment_intents/{$paymentIntentId}/confirm",
            [
                'request_id' => (string) Str::uuid(),
                'payment_method' => [
                    'type' => 'gcash',
                    'gcash' => ['flow' => 'qrcode'],
                ],
            ]
        );

        if (! $response->successful()) {
            throw AirwallexException::fromResponse('Airwallex confirm failed', $response);
        }

        return $response->json();
    }

    /**
     * Step 3 — current state of the intent, used to poll while the customer pays.
     */
    public function getPaymentIntent(string $paymentIntentId): array
    {
        $response = $this->request()->get($this->baseUrl()."/api/v1/pa/payment_intents/{$paymentIntentId}");

        if (! $response->successful()) {
            throw AirwallexException::fromResponse('Airwallex retrieve failed', $response);
        }

        return $response->json();
    }

    /**
     * Webhook authenticity: hex(HMAC-SHA256(secret, timestamp + raw body)).
     * The raw body must be the untouched request payload.
     */
    public function verifyWebhookSignature(string $timestamp, string $rawBody, string $signature): bool
    {
        $secret = (string) config('services.airwallex.webhook_secret');
        if ($secret === '' || $signature === '' || $timestamp === '') {
            return false;
        }

        // Reject replays of very old deliveries (timestamp is in milliseconds).
        $ageSeconds = abs((time() * 1000 - (int) $timestamp) / 1000);
        if ($ageSeconds > 300) {
            return false;
        }

        $expected = hash_hmac('sha256', $timestamp.$rawBody, $secret);

        return hash_equals($expected, $signature);
    }
}
