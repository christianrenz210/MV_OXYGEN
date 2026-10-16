<?php

namespace App\Support;

use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Cookie;

/**
 * The "passed the human check" cookie.
 *
 * "<expiry>.<signature>", where the signature is an HMAC-SHA256 of the expiry
 * and the browser's user agent under HUMAN_CHECK_KEY, so a copied cookie stops
 * working in another browser. The Cloudflare Worker (cloudflare/src/index.js)
 * makes and reads the same cookie with the same key, which is why the format
 * is plain and the cookie is not encrypted by Laravel.
 */
class HumanCheck
{
    public const COOKIE = 'mv_human';

    /** A day; renewed on every page opened, so only a day away asks again. */
    public const LIFETIME = 86400;

    public static function enabled(): bool
    {
        return filled(config('services.turnstile.site_key'))
            && filled(config('services.turnstile.secret_key'))
            && filled(config('services.turnstile.cookie_key'));
    }

    public static function passed(Request $request): bool
    {
        $value = (string) $request->cookies->get(self::COOKIE, '');
        if (! preg_match('/^(\d{10})\.([A-Za-z0-9_-]{43})$/', $value, $parts)) {
            return false;
        }

        return (int) $parts[1] > time()
            && hash_equals(self::sign($parts[1], (string) $request->userAgent()), $parts[2]);
    }

    public static function cookie(Request $request): Cookie
    {
        $expires = (string) (time() + self::LIFETIME);

        return Cookie::create(self::COOKIE)
            ->withValue($expires . '.' . self::sign($expires, (string) $request->userAgent()))
            ->withExpires((int) $expires)
            ->withPath('/')
            ->withSecure($request->isSecure() || app()->environment('production'))
            ->withHttpOnly(true)
            ->withSameSite(Cookie::SAMESITE_LAX);
    }

    private static function sign(string $expires, string $userAgent): string
    {
        $mac = hash_hmac('sha256', $expires . '|' . $userAgent, (string) config('services.turnstile.cookie_key'), true);

        return rtrim(strtr(base64_encode($mac), '+/', '-_'), '=');
    }
}
