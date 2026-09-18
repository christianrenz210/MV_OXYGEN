<?php

namespace App\Http\Controllers;

use App\Models\RentalRequest;
use App\Services\AirwallexException;
use App\Services\AirwallexService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Throwable;

class AirwallexPaymentController extends Controller
{
    public function __construct(private AirwallexService $airwallex)
    {
    }

    /**
     * Create a payment intent and return a GCash QR for the customer to scan.
     * The QR is valid for 10 minutes; calling this again issues a fresh one.
     */
    public function createQr(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'amount' => 'required|numeric|min:1',
            'rental_request_id' => 'nullable|integer|exists:rental_requests,id',
        ]);

        if (! $this->airwallex->isConfigured()) {
            return response()->json([
                'error' => 'online_payment_unavailable',
                'message' => 'Online GCash payment is not set up yet. Please pay using the QR shown and upload your receipt.',
            ], 503);
        }

        try {
            $merchantOrderId = 'MVO-'.($validated['rental_request_id'] ?? 'NEW').'-'.Str::upper(Str::random(8));

            $intent = $this->airwallex->createPaymentIntent(
                (float) $validated['amount'],
                $merchantOrderId,
                url('/user/rentals'),
            );

            $confirmed = $this->airwallex->confirmWithGcashQr($intent['id']);
            $nextAction = $confirmed['next_action'] ?? [];

            if (empty($nextAction['qrcode'])) {
                Log::warning('Airwallex returned no QR code', ['intent' => $intent['id'] ?? null]);

                return response()->json([
                    'error' => 'qr_unavailable',
                    'message' => 'Could not generate a GCash QR right now. Please try again.',
                ], 502);
            }

            if (! empty($validated['rental_request_id'])) {
                RentalRequest::where('id', $validated['rental_request_id'])->update([
                    'payment_intent_id' => $intent['id'],
                    'payment_intent_status' => $confirmed['status'] ?? $intent['status'] ?? null,
                ]);
            }

            return response()->json([
                'payment_intent_id' => $intent['id'],
                'qrcode' => $nextAction['qrcode'],
                'fallback_url' => $nextAction['url'] ?? null,
                'merchant_order_id' => $merchantOrderId,
                // Airwallex expires the QR after 10 minutes.
                'expires_at' => now()->addMinutes(10)->toIso8601String(),
            ]);
        } catch (AirwallexException $e) {
            // Credentials work but the account can't take the payment yet (GCash
            // not activated). That is not a transient fault, so say it is
            // unavailable and let checkout fall back to the receipt flow.
            if ($e->isAccountNotReady()) {
                Log::warning('Airwallex account not ready for GCash', [
                    'code' => $e->errorCode,
                    'error' => $e->getMessage(),
                ]);

                return response()->json([
                    'error' => 'online_payment_unavailable',
                    'message' => 'Automatic GCash confirmation is not active yet. Please pay using the QR shown and upload your receipt.',
                ], 503);
            }

            Log::error('Airwallex QR creation failed', ['code' => $e->errorCode, 'error' => $e->getMessage()]);

            return response()->json([
                'error' => 'gateway_error',
                'message' => 'Could not reach the payment provider. Please pay using the QR shown and upload your receipt.',
            ], 502);
        } catch (Throwable $e) {
            Log::error('Airwallex QR creation failed', ['error' => $e->getMessage()]);

            return response()->json([
                'error' => 'gateway_error',
                'message' => 'Could not reach the payment provider. Please pay using the QR shown and upload your receipt.',
            ], 502);
        }
    }

    /**
     * Polled by the browser while the customer pays, in case the webhook is slow.
     */
    public function status(Request $request, string $paymentIntentId): JsonResponse
    {
        try {
            $intent = $this->airwallex->getPaymentIntent($paymentIntentId);
            $status = $intent['status'] ?? 'UNKNOWN';

            if ($status === 'SUCCEEDED') {
                $this->markPaid($paymentIntentId, $intent);
            }

            return response()->json([
                'status' => $status,
                'paid' => $status === 'SUCCEEDED',
                'amount' => $intent['amount'] ?? null,
            ]);
        } catch (Throwable $e) {
            Log::error('Airwallex status check failed', ['error' => $e->getMessage()]);

            return response()->json(['error' => 'gateway_error'], 502);
        }
    }

    /**
     * Records a confirmed payment. Safe to call more than once — the webhook and
     * the browser poll can both report the same success.
     */
    public static function markPaid(string $paymentIntentId, array $intent = []): void
    {
        $rentalRequest = RentalRequest::where('payment_intent_id', $paymentIntentId)->first();

        if (! $rentalRequest || $rentalRequest->paid_at !== null) {
            return;
        }

        $rentalRequest->update([
            'payment_intent_status' => $intent['status'] ?? 'SUCCEEDED',
            'paid_at' => now(),
            'reference_number' => $rentalRequest->reference_number ?: $paymentIntentId,
        ]);

        Log::info('Airwallex payment confirmed', [
            'rental_request_id' => $rentalRequest->id,
            'payment_intent_id' => $paymentIntentId,
        ]);
    }
}
