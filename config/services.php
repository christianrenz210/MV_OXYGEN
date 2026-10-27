<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Mailgun, Postmark, AWS and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'token' => env('POSTMARK_TOKEN'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    'resend' => [
        'key' => env('RESEND_KEY'),
    ],

    'sendgrid' => [
        'api_key' => env('SENDGRID_API_KEY'),
        // Verification Key of the Signed Event Webhook (SendGrid → Mail
        // Settings → Event Webhook). Public: it only checks SendGrid signed it.
        'webhook_public_key' => env('SENDGRID_WEBHOOK_PUBLIC_KEY'),
    ],

    'brevo' => [
        // Secret in the Brevo webhook URL (?token=…) or its Bearer header.
        'webhook_token' => env('BREVO_WEBHOOK_TOKEN'),
    ],

    'recaptcha' => [
        'site_key' => env('RECAPTCHA_SITE_KEY'),
        'secret_key' => env('RECAPTCHA_SECRET_KEY'),
    ],

    // Cloudflare Turnstile: the "Verifying you are human" page before the site
    // (App\Http\Middleware\RequireHumanCheck). Off until all three are set.
    // HUMAN_CHECK_KEY signs the "passed" cookie and must match the Cloudflare
    // Worker's secret of the same name, so a pass on one address counts on all.
    'turnstile' => [
        'site_key' => env('TURNSTILE_SITE_KEY'),
        'secret_key' => env('TURNSTILE_SECRET_KEY'),
        'cookie_key' => env('HUMAN_CHECK_KEY'),
    ],

    // Admin → Security → "Block VPN and server IPs": each new IP is looked up
    // once. Optional: without a key proxycheck.io allows 100 lookups a day,
    // with a free account key 1,000.
    'proxycheck' => [
        'key' => env('PROXYCHECK_KEY'),
    ],

    // "Continue with Google" for customers. The button stays hidden until
    // both keys are set. A relative redirect is made absolute from the
    // current host, so the same value works locally and on Vercel.
    'google' => [
        'client_id' => env('GOOGLE_CLIENT_ID'),
        'client_secret' => env('GOOGLE_CLIENT_SECRET'),
        'redirect' => env('GOOGLE_REDIRECT_URI', '/auth/google/callback'),
    ],

    'airwallex' => [
        // Sandbox: https://api.sandbox.airwallex.com  ·  Live: https://api.airwallex.com
        'base_url' => env('AIRWALLEX_BASE_URL', 'https://api.sandbox.airwallex.com'),
        'client_id' => env('AIRWALLEX_CLIENT_ID'),
        'api_key' => env('AIRWALLEX_API_KEY'),
        // Per-endpoint secret shown when you register the webhook URL in Airwallex.
        'webhook_secret' => env('AIRWALLEX_WEBHOOK_SECRET'),
    ],

    // Pins on the rider's route map. OpenStreetMap's free geocoder; asked once
    // per address when a task is assigned. Off under tests so nothing leaves
    // the machine.
    'geocoder' => [
        'enabled' => env('GEOCODER_ENABLED', env('APP_ENV') !== 'testing'),
        'url' => env('GEOCODER_URL', 'https://nominatim.openstreetmap.org/search'),
        'user_agent' => env('GEOCODER_USER_AGENT', 'MV-Oxygen-Trading/1.0 (rider route map)'),
    ],

    // Where deliveries start, for the drive estimate beside a delivery date
    // (TravelEstimate). The default is 0075 Rizal St., Concepcion, General
    // Tinio as OpenStreetMap places it; set the shop's exact pin to override.
    'store' => [
        'lat' => env('STORE_LAT', 15.3483982),
        'lng' => env('STORE_LNG', 121.0559195),
        'address' => env('STORE_ADDRESS', '0075 Rizal St., Concepcion, General Tinio, Nueva Ecija'),
    ],

    // OpenStreetMap's free router (OSRM): road distance and drive time. Off
    // under tests so nothing leaves the machine.
    'router' => [
        'enabled' => env('ROUTER_ENABLED', env('APP_ENV') !== 'testing'),
        'url' => env('ROUTER_URL', 'https://router.project-osrm.org/route/v1/driving'),
        // The router's time is for an open road; slower local roads, tricycles and stops.
        'time_factor' => (float) env('ROUTER_TIME_FACTOR', 1.3),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

];
