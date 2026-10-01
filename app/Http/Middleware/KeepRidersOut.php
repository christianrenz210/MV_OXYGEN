<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * The customer screens (New Rental Request, My Rentals, History…) are not a
 * rider's: a rider works from assigned tasks. A rider who lands on one goes to
 * the rider dashboard instead.
 */
class KeepRidersOut
{
    public function handle(Request $request, Closure $next): Response
    {
        if ($request->user()?->isRider()) {
            return redirect()->route('rider.dashboard');
        }

        return $next($request);
    }
}
