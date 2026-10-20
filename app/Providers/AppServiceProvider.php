<?php

namespace App\Providers;

use Illuminate\Support\ServiceProvider;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\URL;
use Symfony\Component\Mailer\Bridge\Brevo\Transport\BrevoTransportFactory;
use Symfony\Component\Mailer\Transport\Dsn;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        //
    }

    public function boot(): void
    {
        // Backs the resend cooldown on the verification screen. Without this the
        // countdown is only a disabled button, which a page reload clears.
        RateLimiter::for('otp-resend', function ($request) {
            $cooldown = max(1, (int) config('otp.resend_cooldown_seconds'));
            $perMinute = max(1, (int) floor(60 / $cooldown));

            return Limit::perMinute($perMinute)
                ->by($request->user()?->id ?: $request->ip());
        });

        // Brevo, over its HTTPS API: serverless hosts are unkind to SMTP.
        Mail::extend('brevo', function (array $config) {
            return (new BrevoTransportFactory)->create(
                new Dsn('brevo+api', 'default', (string) ($config['key'] ?? ''))
            );
        });

        // Once a Brevo key exists, every email (sign-up and login codes,
        // password resets) goes through Brevo, with SendGrid behind it while
        // its key is still set. With no Brevo key nothing changes.
        if (getenv('BREVO_API_KEY') && ! $this->app->runningUnitTests()) {
            config(['mail.default' => getenv('SENDGRID_API_KEY') ? 'brevo_failover' : 'brevo']);
        }

        // Use native getenv() so this still works when Laravel config is cached.
        $onRender = in_array(strtolower((string) getenv('RENDER')), ['1', 'true', 'yes'], true);
        $sendgridApiKey = getenv('SENDGRID_API_KEY') ?: null;

        if ($onRender) {
            URL::forceScheme('https');

            // Render blocks outbound SMTP ports, so use SendGrid's HTTPS API
            // directly instead of waiting for an SMTP timeout first.
            config([
                'mail.default' => 'sendgrid',
                'mail.mailers.sendgrid' => [
                    'transport' => 'sendgrid',
                    // Keep the driver construction safe when the Render
                    // secret is missing; the API will return a clear auth
                    // error instead of PHP throwing a TypeError.
                    'api_key' => $sendgridApiKey ?: '',
                ],
                'services.sendgrid.api_key' => $sendgridApiKey ?: '',
                'mail.from.address' => getenv('MAIL_FROM_ADDRESS') ?: 'christianrenzledesma210@gmail.com',
                'mail.from.name' => getenv('MAIL_FROM_NAME') ?: 'MV_OXYGEN_TRADING',
            ]);

            if (!$sendgridApiKey) {
                \Log::warning('SENDGRID_API_KEY is not configured; email delivery is unavailable.');
            }
        }
    }
}
