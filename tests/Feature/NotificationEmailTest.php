<?php

use App\Mail\NotificationMail;
use App\Models\Notification;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Mail;

/**
 * Every bell notification also goes to the person's email, so
 * customers, admins, riders and suppliers hear of them with the system
 * closed. The bell keeps every notification as before.
 */

beforeEach(function () {
    Mail::fake();
});

it('emails a notification and keeps it in the bell', function () {
    $rider = User::factory()->create(['role' => 'rider', 'email' => 'rico@example.com']);

    Notification::create([
        'user_id' => $rider->id, 'type' => 'info', 'title' => 'New Delivery Assigned',
        'message' => 'DEL-2026-0001: deliver 1 Oxygen tank to Rosa Reyes.', 'link' => '/rider/tasks', 'read' => false,
    ]);

    expect(Notification::where('user_id', $rider->id)->count())->toBe(1);
    Mail::assertSent(NotificationMail::class, fn (NotificationMail $m) => $m->hasTo('rico@example.com')
        && $m->notification->title === 'New Delivery Assigned');
});

it('emails each admin at their own address', function () {
    $admins = User::factory()->count(2)->create(['role' => 'admin']);

    foreach ($admins as $admin) {
        Notification::create([
            'user_id' => $admin->id, 'type' => 'info', 'title' => 'New Rental Request',
            'message' => 'New rental request for Oxygen from Rosa Reyes', 'link' => '/rentals/1', 'read' => false,
        ]);
    }

    Mail::assertSentCount(2);
    foreach ($admins as $admin) {
        Mail::assertSent(NotificationMail::class, fn (NotificationMail $m) => $m->hasTo($admin->email));
    }
});

it('emails the everyday updates too, not only the urgent ones', function () {
    $user = User::factory()->create(['role' => 'user']);

    Notification::create([
        'user_id' => $user->id, 'type' => 'info', 'title' => 'Order Preparing',
        'message' => 'Your order is being prepared.', 'read' => false,
    ]);

    Mail::assertSent(NotificationMail::class, fn (NotificationMail $m) => $m->hasTo($user->email));
});

it('does not email what already has its own email', function (string $title) {
    $user = User::factory()->create(['role' => 'user']);

    Notification::create(['user_id' => $user->id, 'type' => 'info', 'title' => $title, 'message' => 'x', 'read' => false]);

    expect(Notification::where('user_id', $user->id)->count())->toBe(1);
    Mail::assertNothingSent();
})->with(['Rental Approved', 'Someone is signing in to your account']);

it('sends nothing when notification emails are switched off', function () {
    config(['notifications.email' => false]);
    $user = User::factory()->create(['role' => 'user']);

    Notification::create(['user_id' => $user->id, 'type' => 'success', 'title' => 'Payment Confirmed', 'message' => 'Thanks.', 'read' => false]);

    Mail::assertNothingSent();
});

it('sends nothing when the action that raised it is rolled back', function () {
    $user = User::factory()->create(['role' => 'user']);

    try {
        DB::transaction(function () use ($user) {
            Notification::create(['user_id' => $user->id, 'type' => 'success', 'title' => 'Payment Confirmed', 'message' => 'Thanks.', 'read' => false]);
            throw new RuntimeException('failed');
        });
    } catch (RuntimeException) {
    }

    Mail::assertNothingSent();
});

it('writes the message and a link back into the system in the email', function () {
    $user = User::factory()->create(['role' => 'user', 'first_name' => 'Rosa', 'name' => 'Rosa Reyes']);

    $notification = Notification::create([
        'user_id' => $user->id, 'type' => 'error', 'title' => 'Request Declined',
        'message' => 'Your request was declined: no stock.', 'link' => '/user/rentals/7', 'read' => false,
    ]);

    $mail = new NotificationMail($notification, $user);
    $mail->assertHasSubject('Request Declined - MV Oxygen Trading');
    $mail->assertSeeInHtml('Hi Rosa,');
    $mail->assertSeeInHtml('Your request was declined: no stock.');
    $mail->assertSeeInHtml(url('/user/rentals/7'));
});

it('only leaves out titles the system really sends', function () {
    $source = collect(File::allFiles(app_path()))->map(fn ($f) => $f->getContents())->implode("\n");

    foreach (config('notifications.email_except') as $title) {
        expect(str_contains($source, "'{$title}'"))->toBeTrue("No notification is titled \"{$title}\"");
    }
});
