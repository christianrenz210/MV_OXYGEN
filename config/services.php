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
    ],

    'recaptcha' => [
        'site_key' => env('RECAPTCHA_SITE_KEY'),
        'secret_key' => env('RECAPTCHA_SECRET_KEY'),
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

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

];
