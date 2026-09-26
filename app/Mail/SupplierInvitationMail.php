<?php

namespace App\Mail;

use App\Models\Supplier;
use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

/**
 * Tells a supplier their portal account has been opened, and how to get in.
 *
 * The invite previously went out as Laravel's stock password-reset notice,
 * which opens "we received a password reset request for your account" — wrong
 * on both counts for someone who never had an account and never asked for
 * anything. This says who invited them, which supplier record it is, and what
 * the link is for.
 *
 * Not queued: QUEUE_CONNECTION is database and nothing runs a worker on
 * Vercel, so a queued invite would simply never be delivered.
 */
class SupplierInvitationMail extends Mailable
{
    use Queueable, SerializesModels;

    public function __construct(
        public Supplier $supplier,
        public string $setPasswordUrl,
        public int $expiresInHours,
        public bool $isResend = false,
    ) {}

    public function envelope(): Envelope
    {
        return new Envelope(
            subject: $this->isResend
                ? 'Your supplier portal link - MV Oxygen Trading'
                : 'You have been invited to the MV Oxygen Trading supplier portal',
        );
    }

    public function content(): Content
    {
        return new Content(
            view: 'emails.supplier-invitation',
            with: [
                'supplierName' => $this->supplier->name,
                'supplierCode' => $this->supplier->supplier_code,
                'contactPerson' => $this->supplier->contact_person,
                'plantName' => $this->supplier->plant_name,
                'loginEmail' => $this->supplier->email,
                'setPasswordUrl' => $this->setPasswordUrl,
                'expiresInHours' => $this->expiresInHours,
                'isResend' => $this->isResend,
            ]
        );
    }
}
