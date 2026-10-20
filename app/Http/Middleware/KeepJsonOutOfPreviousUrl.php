<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Keep JSON calls from becoming "the previous page".
 *
 * Laravel remembers every GET that is not marked as AJAX as the page to send
 * back() to. The pages poll JSON with fetch() — notifications and the login
 * alert every ~30 seconds, the sign-up bounce check every 5 — and fetch sends
 * no X-Requested-With, so a poll quietly became the previous page. A form that
 * failed validation then redirected back to /notifications, and Inertia,
 * receiving JSON instead of a page, showed the raw response in its error box.
 *
 * A GET that asks for JSON and is not an Inertia visit is marked as AJAX here,
 * before the session starts, which is all Laravel checks.
 */
class KeepJsonOutOfPreviousUrl
{
    public function handle(Request $request, Closure $next): Response
    {
        if ($request->isMethod('GET') && ! $request->header('X-Inertia') && $request->wantsJson()) {
            $request->headers->set('X-Requested-With', 'XMLHttpRequest');
        }

        return $next($request);
    }
}
