<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Admin only: settings, database backup and restore, user accounts, activity
 * logs and the Security page. These were behind sign-in alone, so any
 * customer, rider or supplier could open them — including the backups.
 */
class EnsureAdmin
{
    public function handle(Request $request, Closure $next): Response
    {
        abort_unless($request->user()?->isAdmin(), 403);

        return $next($request);
    }
}
