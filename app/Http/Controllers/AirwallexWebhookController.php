<?php

namespace App\Http\Controllers;

use App\Services\AirwallexService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;

/**
 * Receives payment results from Airwallex. This is what makes confirmation
 * automatic: Airwallex calls us the moment a GCash payment settles.
 */
class AirwallexWebhookController extends Controller
{
    public function __construct(private AirwallexService $airwallex)
    {
    }

    public function handle(Request $request): JsonResponse
    {
        // Verify against the untouched body — re-encoding JSON would change the hash.
        $rawBody = $request->getContent();
        $timestamp = (string) $request->header('x-timestamp', '');
        $signature = (string) $request->header('x-signature', '');

        if (! $this->airwallex->verifyWebhookSignature($timestamp, $rawBody, $signature)) {
            Log::warning('Rejected Airwallex webhook with bad signature');

            return response()->json(['error' => 'invalid_signature'], 401);
        }

        $payload = json_decode($rawBody, true) ?: [];
        $eventType = $payload['name'] ?? '';
        $intentId = $payload['data']['object']['id'] ?? null;

        if ($eventType === 'payment_intent.succeeded' && $intentId) {
            AirwallexPaymentController::markPaid($intentId, $payload['data']['object'] ?? []);
        }

        // Always 200 on a verified delivery, otherwise Airwallex keeps retrying.
        return response()->json(['received' => true]);
    }
}
