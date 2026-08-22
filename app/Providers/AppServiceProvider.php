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

            // Force SendGrid mailer in production. This bypasses any config that may have
            // been cached or baked from a local .env during the Docker build.
            config([
                'mail.default' => 'sendgrid',
                'services.sendgrid.api_key' => env('SENDGRID_API_KEY'),
                'mail.from.address' => env('MAIL_FROM_ADDRESS', 'christianrenzledesma210@gmail.com'),
                'mail.from.name' => env('MAIL_FROM_NAME', 'MV_OXYGEN_TRADING'),
            ]);
        }
    }
}
