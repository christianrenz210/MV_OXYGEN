<?php

namespace App\Mail;

use Carbon\CarbonImmutable;
use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;

/** To the admins when a flood is detected (App\Services\AttackShield). */
class ShieldAlertMail extends Mailable
{
    use Queueable;

    /** The shield was switched on automatically. */
    public const ON = 'on';

    /** A flood, but the shield could not be switched on: an admin must do it. */
    public const MANUAL = 'manual';

    /** Still flooding after max_hours: the automatic shield stopped. */
    public const CAPPED = 'capped';

    public function __construct(
        public string $kind,
        public string $why,
        public ?CarbonImmutable $until,
        public int $maxHours,
    ) {}

    public function envelope(): Envelope
    {
        return new Envelope(subject: match ($this->kind) {
            self::ON => 'Flood detected: the shield is on - MV Oxygen Trading',
            self::MANUAL => 'Flood detected: turn on Attack Challenge Mode - MV Oxygen Trading',
            default => "Still flooding after {$this->maxHours} hours - MV Oxygen Trading",
        });
    }

    public function content(): Content
    {
        return new Content(view: 'emails.shield-alert', with: [
            'kind' => $this->kind,
            'why' => $this->why,
            'until' => $this->until?->setTimezone('Asia/Manila')->format('F j, Y g:i A'),
            'maxHours' => $this->maxHours,
            'securityUrl' => url('/admin/settings/security?tab=blocked'),
        ]);
    }
}
