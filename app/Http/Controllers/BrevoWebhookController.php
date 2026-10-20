<?php

namespace App\Http\Controllers;

use App\Services\EmailBounceRecorder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Brevo's transactional webhook: mail it could not deliver.
 *
 * Same job as SendGridWebhookController — a sign-up with an address that
 * does not exist bounces its code, and EmailBounceRecorder cancels it.
 *
 * Brevo does not sign its calls, so the webhook URL carries a secret token
 * (BREVO_WEBHOOK_TOKEN), as ?token= or as an "Authorization: Bearer" header
 * if the webhook is set up with token authentication. Without the right
 * token nothing is recorded, so nobody else can cancel someone's sign-up.
 */
class BrevoWebhookController extends Controller
{
    /** Brevo events that mean the address itself is bad. */
    private const UNDELIVERABLE = ['hard_bounce', 'invalid_email'];

    public function handle(Request $request, EmailBounceRecorder $bounces): JsonResponse
    {
        if (! $this->tokenIsValid($request)) {
            return response()->json(['message' => 'Invalid token.'], 403);
        }

        $payload = json_decode($request->getContent(), true);
        if (! is_array($payload)) {
            return response()->json(['message' => 'Expected an event.'], 422);
        }

        // One event per call, or a list when Brevo batches them.
        $events = array_is_list($payload) ? $payload : [$payload];

        foreach ($events as $event) {
            if (is_array($event) && in_array($event['event'] ?? null, self::UNDELIVERABLE, true)) {
                $bounces->record(
                    (string) ($event['email'] ?? ''),
                    (string) $event['event'],
                    isset($event['reason']) ? (string) $event['reason'] : null,
                );
            }
        }

        return response()->json(['ok' => true]);
    }

    private function tokenIsValid(Request $request): bool
    {
        $expected = (string) config('services.brevo.webhook_token');
        if ($expected === '') {
            return false;
        }

        $given = (string) ($request->bearerToken() ?? $request->query('token', ''));

        return $given !== '' && hash_equals($expected, $given);
    }
}
