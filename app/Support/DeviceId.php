<?php

namespace App\Support;

use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Cookie;
use Symfony\Component\HttpFoundation\Response;

/**
 * A random id for the browser, so a blocked visitor stays blocked when their
 * IP changes (mobile data, VPN).
 *
 * Kept in the mv_vid cookie and, by resources/js/lib/device-id.ts, in the
 * browser's storage: clearing one is undone from the other. It is not
 * encrypted (it is random and identifies nothing by itself), so the gatekeeper
 * can read it before cookies are decrypted. It is only ever trusted as "this
 * browser"; a forged value can only make a visitor look like someone else's
 * browser, never unblock anyone.
 */
final class DeviceId
{
    public const COOKIE = 'mv_vid';

    public const HEADER = 'X-MV-Device';

    private const ATTRIBUTE = 'mv_device';

    private const ATTRIBUTE_KNOWN = 'mv_device_known';

    public const LIFETIME_DAYS = 730;

    public static function valid(mixed $id): bool
    {
        return is_string($id) && preg_match('/^[A-Za-z0-9]{32}$/', $id) === 1;
    }

    /**
     * The id this request comes from, made once per request. "Known" means
     * the browser sent it (cookie or storage); a new one identifies nothing yet.
     *
     * @return array{0: string, 1: bool}
     */
    public static function resolve(Request $request): array
    {
        if ($request->attributes->has(self::ATTRIBUTE)) {
            return [$request->attributes->get(self::ATTRIBUTE), (bool) $request->attributes->get(self::ATTRIBUTE_KNOWN)];
        }

        $cookie = $request->cookies->get(self::COOKIE);
        $header = $request->headers->get(self::HEADER);
        [$id, $known] = match (true) {
            self::valid($cookie) => [$cookie, true],
            self::valid($header) => [$header, true],
            default => [Str::random(32), false],
        };

        $request->attributes->set(self::ATTRIBUTE, $id);
        $request->attributes->set(self::ATTRIBUTE_KNOWN, $known);

        return [$id, $known];
    }

    public static function of(Request $request): string
    {
        return self::resolve($request)[0];
    }

    /** Give the browser its id when it did not send it in the cookie. */
    public static function attach(Request $request, Response $response): void
    {
        $id = self::of($request);
        if ($request->cookies->get(self::COOKIE) === $id) {
            return;
        }

        $response->headers->setCookie(Cookie::create(
            self::COOKIE,
            $id,
            now()->addDays(self::LIFETIME_DAYS),
            '/',
            null,
            $request->isSecure() || app()->environment('production'),
            false, // read by the page, which mirrors it into storage
            false,
            Cookie::SAMESITE_LAX,
        ));
    }

    /** "D-7F3A2C": short enough to read out, long enough to tell devices apart. */
    public static function label(?string $id): ?string
    {
        return $id ? 'D-' . strtoupper(substr($id, 0, 6)) : null;
    }
}
