<?php

namespace App\Http\Controllers;

use App\Services\EmailBounceRecorder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * SendGrid's Event Webhook: mail it could not deliver.
 *
 * When someone signs up with an address that does not exist — a made-up
 * Gmail — the receiving server refuses the verification code and SendGrid
 * reports a bounce here, usually within seconds. The address is recorded,
 * and an account still waiting on that code is removed so its email and
 * phone number are free for whoever really owns them. The verification
 * screen polls for this and tells the person straight away.
 *
 * Every request must carry SendGrid's signature (Signed Event Webhook), so
 * nobody else can report an address as dead and cancel someone's sign-up.
 */
class SendGridWebhookController extends Controller
{
    public function handle(Request $request): JsonResponse
    {
        if (! $this->signatureIsValid($request)) {
            return response()->json(['message' => 'Invalid signature.'], 403);
        }

        $events = json_decode($request->getContent(), true);
        if (! is_array($events)) {
            return response()->json(['message' => 'Expected a list of events.'], 422);
        }

        foreach ($events as $event) {
            if (is_array($event) && $this->isUndeliverable($event)) {
                $this->record($event);
            }
        }

        return response()->json(['ok' => true]);
    }

    /**
     * A hard bounce ("no such user") or a drop for an address already known
     * to be bad. A "blocked" bounce is the receiving server refusing for now
     * (reputation, rate limits) and says nothing about the address, so it is
     * ignored; so are drops for unsubscribes or spam reports.
     */
    private function isUndeliverable(array $event): bool
    {
        $type = $event['event'] ?? null;

        if ($type === 'bounce') {
            return ($event['type'] ?? 'bounce') === 'bounce';
        }

        if ($type === 'dropped') {
            $reason = strtolower((string) ($event['reason'] ?? ''));

            return str_contains($reason, 'bounced address') || str_contains($reason, 'invalid');
        }

        return false;
    }

    private function record(array $event): void
    {
        app(EmailBounceRecorder::class)->record(
            (string) ($event['email'] ?? ''),
            (string) $event['event'],
            isset($event['reason']) ? (string) $event['reason'] : null,
        );
    }

    /**
     * SendGrid signs timestamp + raw body with ECDSA (P-256, SHA-256) and
     * sends the base64 DER signature; the Verification Key is the matching
     * public key, base64 DER.
     */
    private function signatureIsValid(Request $request): bool
    {
        $key = trim((string) config('services.sendgrid.webhook_public_key'));
        $signature = (string) $request->header('X-Twilio-Email-Event-Webhook-Signature');
        $timestamp = (string) $request->header('X-Twilio-Email-Event-Webhook-Timestamp');

        if ($key === '' || $signature === '' || $timestamp === '') {
            return false;
        }

        $pem = "-----BEGIN PUBLIC KEY-----\n" . chunk_split($key, 64, "\n") . "-----END PUBLIC KEY-----\n";
        $decoded = base64_decode($signature, true);

        return $decoded !== false
            && openssl_verify($timestamp . $request->getContent(), $decoded, $pem, OPENSSL_ALGO_SHA256) === 1;
    }
}
