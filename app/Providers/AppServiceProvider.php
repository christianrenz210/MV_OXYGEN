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
        // not in the local .env). Use native getenv() because Laravel's env() helper is
        // replaced when config is cached, which would otherwise return a stale/null value.
        $sendgridKey = getenv('SENDGRID_API_KEY');
        if ($sendgridKey) {
            config([
                'mail.default' => 'sendgrid',
                'services.sendgrid.api_key' => $sendgridKey,
                'mail.from.address' => getenv('MAIL_FROM_ADDRESS') ?: 'christianrenzledesma210@gmail.com',
                'mail.from.name' => getenv('MAIL_FROM_NAME') ?: 'MV_OXYGEN_TRADING',
            ]);
        }
    }
}
