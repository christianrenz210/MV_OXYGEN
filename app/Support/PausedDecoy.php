<?php

namespace App\Support;

use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

/**
 * What an attacker is answered with: a copy of Vercel's own "deployment
 * paused" error (503), so a flood or a scan looks like it has nothing left to
 * hit. Like Vercel's, it is a page in Vercel's design for a browser and plain
 * text for a script. No cookie, no security headers, nothing that says
 * Laravel is behind it. vercel.json serves the same two answers to scripting
 * tools from Vercel's edge (public/paused.html and public/paused.txt).
 */
class PausedDecoy
{
    public const STATUS = 503;

    private const MARK = 'mv_paused_decoy';

    public static function response(Request $request): Response
    {
        $request->attributes->set(self::MARK, true);
        $id = self::requestId($request);

        $headers = ['Cache-Control' => 'public, max-age=0, must-revalidate', 'X-Vercel-Error' => 'DEPLOYMENT_PAUSED'];
        if (self::wantsPage($request)) {
            return new Response(self::page($id), self::STATUS, $headers + ['Content-Type' => 'text/html; charset=utf-8']);
        }

        return new Response(self::body($id), self::STATUS, $headers + ['Content-Type' => 'text/plain; charset=utf-8']);
    }

    /** Vercel's "paused by the owner" page, for a browser. */
    public static function page(string $requestId): string
    {
        return view('errors.paused', ['requestId' => $requestId])->render();
    }

    private static function wantsPage(Request $request): bool
    {
        return str_contains(strtolower((string) $request->header('Accept')), 'text/html');
    }

    /** The plain-text version, for a script: as long as Vercel's own, to the byte. */
    public static function body(string $requestId): string
    {
        return "This deployment is paused by the owner.\n\nDEPLOYMENT_PAUSED\n\n{$requestId}\n";
    }

    /** Is this answer the decoy? Then nothing may be added to it. */
    public static function is(Request $request): bool
    {
        return (bool) $request->attributes->get(self::MARK);
    }

    /**
     * Vercel's id for this request, as its own error pages print it: the edge
     * region and the request part ("sin1::abcde-1791254113782-ac31927b21e9").
     */
    private static function requestId(Request $request): string
    {
        $id = (string) $request->header('x-vercel-id');
        if (preg_match('/^([a-z]{3}\d)::(?:[a-z]{3}\d::)*([a-z0-9]+-\d+-[a-f0-9]+)$/', $id, $m)) {
            return "{$m[1]}::{$m[2]}";
        }

        return 'sin1::' . Str::lower(Str::random(5)) . '-' . (int) (microtime(true) * 1000) . '-' . bin2hex(random_bytes(6));
    }
}
