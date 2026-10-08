<?php

namespace App\Services;

use App\Mail\ShieldAlertMail;
use App\Models\SecuritySetting;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;
use Throwable;

/**
 * The flood shield: Vercel's Attack Challenge Mode, switched on by the app
 * itself during a flood (config('security.shield')).
 *
 * While it is on, every visitor gets Vercel's browser check at the edge: real
 * browsers pass in about a second, scripts never do, and the flood stops
 * reaching PHP and the database, so it can no longer use up the Hobby
 * allowance and get the site paused (5 Oct). Vercel switches it off by itself
 * at the end time; a flood that comes back turns it on again, for at most
 * max_hours in a row. The Airwallex webhook keeps its Vercel bypass rule.
 *
 * Admins are emailed once per flood, and can turn it on or off from
 * Admin → Settings → Security. Nothing here may ever break a page.
 */
class AttackShield
{
    /** Unix time the shield ends (Vercel switches it off then). */
    public const UNTIL = 'shield_until';

    /** "auto", or the name of the admin who turned it on. */
    public const BY = 'shield_by';

    /** Why it was turned on automatically. */
    public const REASON = 'shield_reason';

    /** Unix time the current automatic episode began (for the max_hours limit). */
    public const EPISODE = 'shield_episode';

    /** Seconds over which refused requests and automatic blocks are counted. */
    private const WINDOW = 300;

    /** A flood that comes back this soon after the shield ended is the same episode. */
    private const SAME_EPISODE = 900;

    private const API = 'https://api.vercel.com';

    public static function configured(): bool
    {
        return filled(config('security.shield.token')) && filled(config('security.shield.project'));
    }

    /** On, as far as the app knows (it turned it on, and the end time has not passed). */
    public static function isOn(): bool
    {
        return (int) SecuritySetting::get(self::UNTIL) > now()->getTimestamp();
    }

    /** A request was refused as an attack, a flood or a flooding network. */
    public function noteRefused(): void
    {
        $this->count('shield:refused', (int) config('security.shield.refused_per_5_minutes', 500),
            fn (int $n) => "{$n} refused requests in 5 minutes");
    }

    /** A device or IP was just blocked automatically (flooding or an attack scan). */
    public function noteAutoBlock(): void
    {
        $this->count('shield:auto-blocks', (int) config('security.shield.auto_blocks_per_5_minutes', 3),
            fn (int $n) => "{$n} devices or IPs blocked automatically in 5 minutes");
    }

    private function count(string $key, int $limit, callable $why): void
    {
        try {
            if (self::isOn()) {
                return;
            }
            $hits = RateLimiter::hit($key, self::WINDOW);
            if ($hits >= max($limit, 1)) {
                $this->trigger($why($hits));
            }
        } catch (Throwable) {
            // The shield must never be the thing that breaks a page.
        }
    }

    /** A flood: switch the shield on, and tell the admins once per episode. */
    private function trigger(string $why): void
    {
        // Many requests cross the line at once; one of them does the work.
        if (! Cache::add('shield:switching', true, 60)) {
            return;
        }
        RateLimiter::clear('shield:refused');
        RateLimiter::clear('shield:auto-blocks');

        $now = now()->getTimestamp();
        $until = (int) SecuritySetting::get(self::UNTIL);
        $episode = (int) SecuritySetting::get(self::EPISODE);
        $continuing = $episode > 0 && $until > 0 && $now - $until < self::SAME_EPISODE;
        if (! $continuing) {
            $episode = $now;
        }

        $maxHours = max((int) config('security.shield.max_hours', 24), 1);
        if ($now - $episode >= $maxHours * 3600) {
            if (Cache::add('shield:capped-mail', true, 6 * 3600)) {
                $this->mailAdmins(new ShieldAlertMail(ShieldAlertMail::CAPPED, $why, null, $maxHours));
            }

            return;
        }

        $end = $now + max((int) config('security.shield.minutes', 60), 1) * 60;
        $on = self::configured() && $this->switch(true, $end);
        if ($on) {
            SecuritySetting::put(self::UNTIL, (string) $end);
            SecuritySetting::put(self::BY, 'auto');
            SecuritySetting::put(self::REASON, Str::limit($why, 200, ''));
            SecuritySetting::put(self::EPISODE, (string) $episode);
        }

        // One email per flood: when it starts, or when the shield could not
        // be switched on (no token, or Vercel refused) and an admin must.
        if (! $continuing || ! $on) {
            if (Cache::add($on ? "shield:mail:{$episode}" : 'shield:manual-mail', true, $on ? 86400 : 3600)) {
                $this->mailAdmins(new ShieldAlertMail(
                    $on ? ShieldAlertMail::ON : ShieldAlertMail::MANUAL, $why, $on ? CarbonImmutable::createFromTimestamp($end) : null, $maxHours,
                ));
            }
        }
    }

    /** Admin → Security: turn it on for a number of hours. False when Vercel refused. */
    public function turnOn(int $hours, User $by): bool
    {
        $end = now()->getTimestamp() + $hours * 3600;
        if (! $this->switch(true, $end)) {
            return false;
        }
        SecuritySetting::put(self::UNTIL, (string) $end, $by->id);
        SecuritySetting::put(self::BY, $by->name, $by->id);
        SecuritySetting::put(self::REASON, null, $by->id);
        Cache::forget('shield:live');

        return true;
    }

    /** Admin → Security: turn it off now. False when Vercel refused. */
    public function turnOff(User $by): bool
    {
        if (! $this->switch(false, null)) {
            return false;
        }
        SecuritySetting::put(self::UNTIL, '0', $by->id);
        SecuritySetting::put(self::EPISODE, '0', $by->id);
        Cache::forget('shield:live');

        return true;
    }

    /**
     * For the Protection card. Vercel is asked what it really has (cached
     * briefly), so a change made in Vercel's dashboard shows up here too.
     */
    public function status(): array
    {
        $until = (int) SecuritySetting::get(self::UNTIL);
        $live = self::configured() ? $this->live() : null;
        if ($live !== null) {
            $liveUntil = $live['on'] ? ($live['until'] ?? now()->addYear()->getTimestamp()) : 0;
            if (($liveUntil > now()->getTimestamp()) !== ($until > now()->getTimestamp())) {
                SecuritySetting::put(self::UNTIL, (string) $liveUntil);
                if ($liveUntil > 0) {
                    SecuritySetting::put(self::BY, 'Vercel dashboard');
                    SecuritySetting::put(self::REASON, null);
                }
            }
            $until = $liveUntil;
        }

        $on = $until > now()->getTimestamp();
        $by = SecuritySetting::get(self::BY);

        return [
            'configured' => self::configured(),
            'checked_live' => $live !== null,
            'on' => $on,
            'until' => $on ? CarbonImmutable::createFromTimestamp($until)->setTimezone('Asia/Manila')->format('M j, g:i A') : null,
            'automatic' => $on && $by === 'auto',
            'by' => $on ? ($by === 'auto' ? 'automatically' : $by) : null,
            'reason' => $on && $by === 'auto' ? SecuritySetting::get(self::REASON) : null,
            'minutes' => (int) config('security.shield.minutes', 60),
            'refused_per_5_minutes' => (int) config('security.shield.refused_per_5_minutes', 500),
            'auto_blocks_per_5_minutes' => (int) config('security.shield.auto_blocks_per_5_minutes', 3),
        ];
    }

    /** Vercel's own state: ['on' => bool, 'until' => ?unix], or null when it could not be read. */
    private function live(): ?array
    {
        try {
            return Cache::remember('shield:live', 30, function () {
                $response = $this->api()->get(self::API . '/v9/projects/' . config('security.shield.project'), $this->team());
                if (! $response->successful()) {
                    return null;
                }
                $security = $response->json('security') ?? [];
                $until = $security['attackModeActiveUntil'] ?? null;

                return ['on' => (bool) ($security['attackModeEnabled'] ?? false), 'until' => $until ? intdiv((int) $until, 1000) : null];
            });
        } catch (Throwable) {
            return null;
        }
    }

    /** Ask Vercel to switch Attack Challenge Mode on (until a unix time) or off. */
    private function switch(bool $on, ?int $until): bool
    {
        if (! self::configured()) {
            return false;
        }
        $body = ['projectId' => config('security.shield.project'), 'attackModeEnabled' => $on];
        if ($on && $until) {
            $body['attackModeActiveUntil'] = $until * 1000;
        }

        try {
            $query = http_build_query($this->team());

            return $this->api()->post(self::API . '/v1/security/attack-mode' . ($query ? "?{$query}" : ''), $body)->successful();
        } catch (Throwable) {
            return false;
        }
    }

    private function api()
    {
        return Http::withToken((string) config('security.shield.token'))->acceptJson()->timeout(6);
    }

    private function team(): array
    {
        return filled(config('security.shield.team')) ? ['teamId' => config('security.shield.team')] : [];
    }

    private function mailAdmins(ShieldAlertMail $mail): void
    {
        try {
            $to = User::where('role', 'admin')->whereNotNull('email')->pluck('email')->all();
            if ($to) {
                Mail::to($to)->send($mail);
            }
        } catch (Throwable) {
            // A mail server problem must not stop the shield.
        }
    }
}
