<?php

namespace App\Http\Controllers;

use App\Models\Activity;
use App\Models\LoginAlert;
use App\Models\LoginCodeRequest;
use App\Services\LoginAlerts;
use App\Services\TwoFactor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rules\Password;

/**
 * "Was this you?" — answering a sign-in from another device.
 */
class LoginAlertController extends Controller
{
    public function __construct(private LoginAlerts $alerts)
    {
    }

    /** Polled every 30 seconds by customer and admin pages. */
    public function show(Request $request): JsonResponse
    {
        return response()->json(self::state($request));
    }

    /**
     * What the pop-up shows: a login code waiting on another device, a
     * "Was this you?" alert, or the new-password step. Null for accounts that
     * have none of these (cashier, rider, supplier).
     */
    public static function state(Request $request): ?array
    {
        $user = $request->user();
        $alerts = app(LoginAlerts::class);

        if (! $user || ! ($alerts->appliesTo($user) || $user->isAdmin())) {
            return null;
        }

        $sessionId = $request->session()->getId();

        return [
            'alert' => $alerts->pendingFor($user, $sessionId)?->toCard(),
            'codeRequest' => app(TwoFactor::class)->pendingCodeFor($user, $sessionId)?->toCard(),
            'mustChangePassword' => $user->password_change_required_at !== null,
        ];
    }

    /** "Not me" on a login code shown here: the waiting device cannot finish. */
    public function denyCode(Request $request, LoginCodeRequest $codeRequest): RedirectResponse
    {
        if ($codeRequest->user_id !== $request->user()->id
            || $codeRequest->session_id === $request->session()->getId()
            || $codeRequest->status !== LoginCodeRequest::STATUS_PENDING) {
            abort(403);
        }

        app(TwoFactor::class)->denyCode($codeRequest, $request);

        return back()->with('success', 'That sign-in was stopped and your other devices signed out. Set a new password to finish securing your account.');
    }

    public function confirm(Request $request, LoginAlert $alert): RedirectResponse
    {
        $this->authoriseAnswer($request, $alert);

        $this->alerts->confirm($alert);

        return back();
    }

    public function deny(Request $request, LoginAlert $alert): RedirectResponse
    {
        $this->authoriseAnswer($request, $alert);

        $this->alerts->deny($alert, $request);

        return back()->with('success', 'The other device has been signed out. Set a new password to finish securing your account.');
    }

    /**
     * Set the new password after "No, it wasn't me".
     *
     * No current password asked for: whoever signed in elsewhere may know it,
     * and this device has just proved it was already signed in.
     */
    public function securePassword(Request $request): RedirectResponse
    {
        $user = $request->user();

        if (! $user->password_change_required_at) {
            abort(403);
        }

        $validated = $request->validate([
            'password' => ['required', Password::defaults(), 'confirmed'],
        ]);

        $user->forceFill(['password' => Hash::make($validated['password'])])->save();
        LoginAlerts::clearHold($user);

        Activity::create([
            'user_id' => $user->id,
            'action' => 'password_secured',
            'description' => "{$user->name} set a new password after an unrecognised sign-in",
            'type' => 'success',
            'ip_address' => $request->ip(),
            'user_agent' => $request->userAgent(),
        ]);

        return back()->with('success', 'Your password has been changed. Your account is secure.');
    }

    private function authoriseAnswer(Request $request, LoginAlert $alert): void
    {
        if (! $this->alerts->canAnswer($alert, $request->user(), $request->session()->getId())) {
            abort(403);
        }
    }
}
