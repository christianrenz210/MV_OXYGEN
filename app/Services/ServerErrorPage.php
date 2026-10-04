<?php

namespace App\Services;

use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

/**
 * What a visitor sees when the server fails (any 5xx).
 *
 * Instead of Laravel's raw error page — or a stack trace in the grey pop-up
 * Inertia opens over the app — the visitor gets a short "Something went wrong"
 * modal with an error reference, and after a few seconds is sent to their own
 * dashboard (signed in) or the public home page (signed out).
 *
 * Two routes lead here:
 *  - a click or form submit: the React ServerErrorModal catches the failed
 *    visit and reads the X-Error-* headers set below;
 *  - a refresh or typed URL: the server answers with errors/server-error,
 *    which shows the same modal as plain HTML.
 *
 * 404, 403, 419 and validation errors are left as they are.
 */
class ServerErrorPage
{
    public const HEADER_REFERENCE = 'X-Error-Reference';
    public const HEADER_REDIRECT = 'X-Error-Redirect';
    public const HEADER_DETAILS = 'X-Error-Details';

    /** Set on the "busy" answer, so the app retries instead of showing the error modal. */
    public const HEADER_BUSY = 'X-MV-Busy';

    public const BUSY_RETRY_SECONDS = 10;

    /**
     * The database could not take the request: out of connections, refused
     * or timed out — what a flood or a scan causes. Not a bug in the page.
     */
    public static function databaseBusy(Throwable $e): bool
    {
        for ($x = $e; $x !== null; $x = $x->getPrevious()) {
            if (! $x instanceof \PDOException && ! $x instanceof \Illuminate\Database\QueryException) {
                continue;
            }
            $sqlState = (string) ($x->errorInfo[0] ?? '');
            $driverCode = (int) ($x->errorInfo[1] ?? 0);

            // 08xxx: connection failures; 53300: Postgres too_many_connections;
            // 1040 / 2002 / 2006: MySQL too many connections, can't connect, gone away.
            if (str_starts_with($sqlState, '08') || $sqlState === '53300' || in_array($driverCode, [1040, 2002, 2006], true)) {
                return true;
            }
            if (preg_match(self::BUSY_MESSAGES, $x->getMessage())) {
                return true;
            }
        }

        return false;
    }

    private const BUSY_MESSAGES = '/too many (connections|clients)|remaining connection slots|max client connections|MaxClientsInSessionMode|'
        . 'connection (refused|timed out)|could not connect to server|server closed the connection unexpectedly|timeout expired|server has gone away|'
        // The pooler mixing up two requests' prepared statements, and what follows it.
        . 'prepared statement "pdo_stmt_[0-9a-f]+" (does not exist|already exists)|current transaction is aborted/i';

    /** "We're a bit busy": no database, reloads itself; the app retries a click. */
    public static function busy(): Response
    {
        $headers = [self::HEADER_BUSY => '1', 'Retry-After' => (string) self::BUSY_RETRY_SECONDS];

        try {
            return response()->view('errors.busy', ['retryAfter' => self::BUSY_RETRY_SECONDS], 503, $headers);
        } catch (Throwable) {
            return response('We are a bit busy. Please try again in a few seconds.', 503, $headers);
        }
    }

    /**
     * One reference per request: the log entry and the modal show the same one.
     */
    public static function reference(Request $request): string
    {
        if (! $request->attributes->has('error_reference')) {
            $request->attributes->set('error_reference', 'ERR-' . strtoupper(Str::random(6)));
        }

        return $request->attributes->get('error_reference');
    }

    /**
     * Where the modal sends the visitor, shared with every page so the modal
     * still knows when the server never answered (a Vercel crash).
     *
     * @return array{dashboard: ?string, home: string}
     */
    public static function destinations(Request $request): array
    {
        $dashboard = null;

        // The failure may be the database itself, and the user lookup needs it.
        try {
            if ($user = $request->user()) {
                $dashboard = route($user->getDashboardRoute());
            }
        } catch (Throwable) {
            $dashboard = null;
        }

        return ['dashboard' => $dashboard, 'home' => route('home')];
    }

    /**
     * Their dashboard, else home — but never the page that just failed:
     * a broken dashboard sends them home, and a broken home page stops the
     * automatic redirect altogether (null).
     */
    public static function target(Request $request): ?string
    {
        $failing = trim($request->path(), '/');

        if ($failing === '') {
            return null;
        }

        ['dashboard' => $dashboard, 'home' => $home] = self::destinations($request);

        if ($dashboard !== null && trim((string) parse_url($dashboard, PHP_URL_PATH), '/') !== $failing) {
            return $dashboard;
        }

        return $home;
    }

    /**
     * The exception handler's last word on every rendered error.
     */
    public static function respond(Response $response, Throwable $e, Request $request): Response
    {
        if ($response->getStatusCode() < 500) {
            return $response;
        }

        // Already logged by the handler; the visitor just needs to wait a moment.
        if (self::databaseBusy($e)) {
            return self::busy();
        }

        $reference = self::reference($request);
        $target = self::target($request);
        $debug = (bool) config('app.debug');

        $headers = [
            self::HEADER_REFERENCE => $reference,
            self::HEADER_REDIRECT => $target ?? '',
        ];
        if ($debug) {
            $headers[self::HEADER_DETAILS] = '1';
        }

        // JSON callers (search boxes, polling) handle their own errors, and
        // locally a click keeps Laravel's full error page behind "Show details".
        if (($request->expectsJson() && ! $request->header('X-Inertia'))
            || ($request->header('X-Inertia') && $debug)) {
            $response->headers->add($headers);

            return $response;
        }

        try {
            return response()->view('errors.server-error', [
                'status' => $response->getStatusCode(),
                'reference' => $reference,
                'target' => $target,
                'signedIn' => self::destinations($request)['dashboard'] !== null,
                'home' => route('home'),
                'details' => $debug ? [
                    'class' => $e::class,
                    'message' => $e->getMessage(),
                    'location' => $e->getFile() . ':' . $e->getLine(),
                    'trace' => $e->getTraceAsString(),
                ] : null,
            ], $response->getStatusCode(), $headers);
        } catch (Throwable) {
            // The error page itself failed: fall back to what Laravel had.
            $response->headers->add($headers);

            return $response;
        }
    }
}
