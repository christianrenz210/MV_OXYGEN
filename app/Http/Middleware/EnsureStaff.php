<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Admin and cashier only. The admin Rentals pages and their actions (approve,
 * assign a rider, mark as returned…) were behind sign-in alone, so any
 * customer, rider or supplier could open every customer's rentals.
 */
class EnsureStaff
{
    public function handle(Request $request, Closure $next): Response
    {
        abort_unless($request->user()?->isStaff(), 403);

        return $next($request);
    }
}
