<?php

namespace App\Providers;

use Illuminate\Support\ServiceProvider;
use Illuminate\Support\Facades\URL;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        //
    }

    public function boot(): void
    {
        if (app()->environment('production')) {
            URL::forceScheme('https');
        }

        // Force SendGrid mailer whenever SENDGRID_API_KEY is present (set in render.yaml,
        // not in the local .env). This bypasses any config cached or baked from a local
        // .env during the Docker build, and works even if APP_ENV was overridden to local.
        if (env('SENDGRID_API_KEY')) {
            config([
                'mail.default' => 'sendgrid',
                'services.sendgrid.api_key' => env('SENDGRID_API_KEY'),
                'mail.from.address' => env('MAIL_FROM_ADDRESS', 'christianrenzledesma210@gmail.com'),
                'mail.from.name' => env('MAIL_FROM_NAME', 'MV_OXYGEN_TRADING'),
            ]);
        }
    }
}
