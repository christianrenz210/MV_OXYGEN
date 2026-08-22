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
        // Detect Render via its built-in RENDER env var (reliable), or the
        // SENDGRID_API_KEY we set in render.yaml. Use native getenv() because
        // Laravel's env() helper is replaced when config is cached.
        $onRender = getenv('RENDER') || getenv('SENDGRID_API_KEY');

        if ($onRender) {
            URL::forceScheme('https');
        }

        // Use the failover mailer: SMTP is tried first, and if it gets
        // blocked (Render blocks outbound SMTP ports) Laravel automatically
        // retries through the SendGrid API transport.
        if (getenv('SENDGRID_API_KEY')) {
            config([
                'mail.default' => 'failover',
                'mail.mailers.sendgrid' => [
                    'transport' => 'sendgrid',
                ],
                'services.sendgrid.api_key' => getenv('SENDGRID_API_KEY'),
                'mail.from.address' => getenv('MAIL_FROM_ADDRESS') ?: 'christianrenzledesma210@gmail.com',
                'mail.from.name' => getenv('MAIL_FROM_NAME') ?: 'MV_OXYGEN_TRADING',
            ]);
        }
    }
}
