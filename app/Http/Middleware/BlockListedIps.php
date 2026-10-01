<?php

namespace App\Http\Middleware;

use App\Models\BlockedIp;
use App\Support\ClientIp;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

/** Admin → Security → Blocked IPs: those addresses get an "Access blocked" page. */
class BlockListedIps
{
    public function handle(Request $request, Closure $next): Response
    {
        try {
            $blocked = in_array(ClientIp::of($request), BlockedIp::list(), true);
        } catch (Throwable) {
            // The list must never be the thing that takes the site down.
            $blocked = false;
        }

        if ($blocked) {
            return response()->view('errors.blocked', [], 403);
        }

        return $next($request);
    }
}
