<?php

use App\Http\Middleware\EnsureOtpVerified;
use App\Http\Middleware\HandleInertiaRequests;
use App\Services\ServerErrorPage;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Middleware\AddLinkHeadersForPreloadedAssets;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

// Vercel ships the repo to a read-only /var/task, so bootstrap/cache cannot be
// written to at runtime. Laravel builds the package manifest on the first
// request when it is missing and throws outright if it cannot write it, which
// takes down every route. Pointing the caches at /tmp lets it build one that
// matches the vendor dir actually installed there. This must run before
// Application::configure(), which is where the paths are resolved.
//
// Without this the committed bootstrap/cache/packages.php gets shipped instead,
// and because it is generated locally it lists dev-only providers (Pail, Sail,
// Collision, Pest) that composer --no-dev never installs in production.
if (getenv('VERCEL')) {
    $bootstrapCache = '/tmp/bootstrap-cache';
    @mkdir($bootstrapCache, 0775, true);

    foreach ([
        'APP_PACKAGES_CACHE' => "$bootstrapCache/packages.php",
        'APP_SERVICES_CACHE' => "$bootstrapCache/services.php",
        'APP_EVENTS_CACHE' => "$bootstrapCache/events.php",
        'APP_ROUTES_CACHE' => "$bootstrapCache/routes-v7.php",
        'APP_CONFIG_CACHE' => "$bootstrapCache/config.php",
    ] as $key => $path) {
        putenv("$key=$path");
        $_ENV[$key] = $path;
        $_SERVER[$key] = $path;
    }
}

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
        // Before StartSession: a polled JSON GET must not become back()'s target.
        $middleware->web(prepend: [
            \App\Http\Middleware\KeepJsonOutOfPreviousUrl::class,
        ]);

        // Admin → Security. On every request, not just matched pages, so a
        // probe for a page that does not exist (/wp-admin, /.env…) is blocked
        // and recorded too: blocked devices and IPs stop first (and flooding is
        // counted there); visitor pages are logged last.
        // Then "Verifying you are human" (Turnstile), once a day per browser.
        $middleware->prepend(\App\Http\Middleware\RequireHumanCheck::class);
        $middleware->prepend(\App\Http\Middleware\BlockListedIps::class);
        // Outermost, so blocked and refused answers carry the headers too.
        $middleware->prepend(\App\Http\Middleware\SecurityHeaders::class);
        // Before everything, so every link is built for the Cloudflare address in use.
        $middleware->prepend(\App\Http\Middleware\UseProxyHost::class);
        $middleware->append(\App\Http\Middleware\LogVisitorPages::class);

        // The random device id is read before cookies are decrypted, and the
        // page reads it to keep a copy in storage (App\Support\DeviceId).
        // The human-check cookie is signed, and the Cloudflare Worker reads it too.
        $middleware->encryptCookies(except: [\App\Support\DeviceId::COOKIE, \App\Support\HumanCheck::COOKIE]);

        $middleware->alias([
            'otp.verified' => EnsureOtpVerified::class,
            'staff' => \App\Http\Middleware\EnsureStaff::class,
            'admin' => \App\Http\Middleware\EnsureAdmin::class,
            'not.rider' => \App\Http\Middleware\KeepRidersOut::class,
        ]);

        // Airwallex posts here server-to-server, so there is no CSRF token to send.
        // The request is authenticated by its HMAC signature instead.
        $middleware->validateCsrfTokens(except: [
            'webhooks/airwallex',
            // SendGrid's Event Webhook, authenticated by its ECDSA signature.
            'webhooks/sendgrid',
            // Brevo's webhook, authenticated by its secret token.
            'webhooks/brevo',
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions) {
        // Every server error gets a reference, logged here and shown in the
        // "Something went wrong" modal, so a reported problem can be found.
        $exceptions->context(fn () => ['error_reference' => ServerErrorPage::reference(request())]);

        // 5xx: the modal and a redirect to the dashboard or home, not a raw error page.
        $exceptions->respond(fn (Response $response, Throwable $e, Request $request) => ServerErrorPage::respond($response, $e, $request));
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