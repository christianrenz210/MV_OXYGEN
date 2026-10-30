<?php

namespace App\Mail;

use App\Models\Notification;
use App\Models\User;
use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

/** An important bell notification, sent to the person's email as well. */
class NotificationMail extends Mailable
{
    use Queueable, SerializesModels;

    public function __construct(
        public Notification $notification,
        public User $recipient,
    ) {}

    public function envelope(): Envelope
    {
        return new Envelope(
            subject: $this->notification->title.' - MV Oxygen Trading',
        );
    }

    public function content(): Content
    {
        return new Content(
            view: 'emails.notification',
            with: [
                'name' => $this->recipient->first_name ?: $this->recipient->name,
                'title' => $this->notification->title,
                'body' => $this->notification->message,
                'kind' => $this->notification->type,
                'openUrl' => url($this->notification->link ?: '/dashboard'),
            ],
        );
    }
}
