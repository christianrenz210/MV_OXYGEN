<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Addresses mail could not be delivered to, as SendGrid reports them.
 *
 * A sign-up with an address that does not exist (a made-up Gmail) bounces
 * the verification code. Recording it lets the verification screen say so
 * at once, lets the unverified account be removed so its email and number
 * are free again, and refuses the same dead address next time.
 *
 * Production (Vercel skips migrations) — run by hand in Supabase:
 *   create table if not exists email_bounces (
 *     id bigserial primary key,
 *     email varchar(255) not null,
 *     event varchar(32) not null,
 *     reason text null,
 *     user_id bigint null,
 *     created_at timestamp(0) null,
 *     updated_at timestamp(0) null
 *   );
 *   create index if not exists email_bounces_email_index on email_bounces (email);
 *   create index if not exists email_bounces_user_id_index on email_bounces (user_id);
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('email_bounces', function (Blueprint $table) {
            $table->id();
            $table->string('email')->index();
            $table->string('event', 32);
            $table->text('reason')->nullable();
            // The sign-up the bounce cancelled; kept after that account is gone
            // so its verification screen can still be told why.
            $table->unsignedBigInteger('user_id')->nullable()->index();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('email_bounces');
    }
};
