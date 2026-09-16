<?php

use App\Http\Middleware\EnsureOtpVerified;
use App\Http\Middleware\HandleInertiaRequests;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Middleware\AddLinkHeadersForPreloadedAssets;

$app = Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware) {
        $middleware->trustProxies(at: '*');

        $middleware->web(append: [
            HandleInertiaRequests::class,
            AddLinkHeadersForPreloadedAssets::class,
        ]);

        $middleware->alias([
            'otp.verified' => EnsureOtpVerified::class,
        ]);

        // Airwallex posts here server-to-server, so there is no CSRF token to send.
        // The request is authenticated by its HMAC signature instead.
        $middleware->validateCsrfTokens(except: [
            'webhooks/airwallex',
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions) {
        //
    })->create();

// Vercel's filesystem is read-only except /tmp — redirect Laravel's storage
// (compiled views, cache, logs) there when running as a Vercel function.
if (getenv('VERCEL')) {
    $storagePath = '/tmp/storage';
    foreach (['app/public', 'framework/cache/data', 'framework/sessions', 'framework/testing', 'framework/views', 'logs'] as $dir) {
        @mkdir("$storagePath/$dir", 0775, true);
    }
    $app->useStoragePath($storagePath);
}

return $app;