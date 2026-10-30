<?php

namespace App\Services;

use App\Mail\NotificationMail;
use App\Models\Notification;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Throwable;

/**
 * Sends each bell notification to the person's email too, except the few
 * that already have an email of their own (config/notifications.php). The
 * bell notification is already saved; a mail problem is logged and never
 * stops the action that raised it.
 */
class NotificationMailer
{
    public function emails(Notification $notification): bool
    {
        return config('notifications.email')
            && ! in_array($notification->title, config('notifications.email_except', []), true);
    }

    public function send(Notification $notification): void
    {
        if (! $this->emails($notification)) {
            return;
        }

        $user = $notification->user;
        if (! $user || ! filter_var($user->email, FILTER_VALIDATE_EMAIL)) {
            return;
        }

        try {
            Mail::to($user->email)->send(new NotificationMail($notification, $user));
        } catch (Throwable $e) {
            Log::error('Notification email failed: '.$e->getMessage(), ['notification_id' => $notification->id, 'user_id' => $user->id]);
        }
    }
}
