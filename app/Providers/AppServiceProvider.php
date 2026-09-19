<?php

namespace App\Providers;

use Illuminate\Support\ServiceProvider;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\URL;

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
