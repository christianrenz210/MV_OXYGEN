<?php

use App\Models\Activity;
use App\Models\Supplier;
use App\Models\SupplierProduct;
use App\Models\User;
use App\Mail\SupplierInvitationMail;
use Illuminate\Support\Facades\Mail;

/**
 * Section F of the panelist notes.
 *
 * Three of the rows are defects rather than wording: adding a supplier forced
 * you to issue a login, Delete was a hard delete that cascaded away the
 * supplier's entire product catalogue, and a boolean status had nowhere to
 * record why a supplier was retired.
 */

beforeEach(function () {
    $this->admin = User::factory()->create(['role' => 'admin', 'name' => 'Ana Reyes']);
});

function supplierPayload(array $overrides = []): array
{
    return array_merge([
        'name' => 'Gapan Gas Supply',
        'plant_name' => 'Main Plant',
        'address' => '12 Tinio St, Gapan',
        'contact_person' => 'Rosa Lim',
        'contact_number' => '+639171234567',
        'email' => 'orders@gapangas.test',
        // How the supplier is paid is now required on the form.
        'payment_methods' => ['cash'],
    ], $overrides);
}

function makeSupplier(array $overrides = []): Supplier
{
    return Supplier::create(array_merge([
        'name' => 'Gapan Gas Supply',
        'plant_name' => 'Main Plant',
        'address' => '12 Tinio St, Gapan',
        'contact_person' => 'Rosa Lim',
        'contact_number' => '+639171234567',
        'email' => 'orders@gapangas.test',
    ], $overrides));
}

// ------------------------------------------------- rows 9 & 10: no password

it('adds a supplier with no password at all', function () {
    $this->actingAs($this->admin)->post('/suppliers', supplierPayload());

    expect(Supplier::count())->toBe(1);
});

it('creates no user account when a supplier is added', function () {
    // Recording a supplier and giving them a login are separate decisions.
    $before = User::count();

    $this->actingAs($this->admin)->post('/suppliers', supplierPayload());

    expect(User::count())->toBe($before);
    expect(Supplier::first()->user_id)->toBeNull();
    expect(Supplier::first()->hasPortalAccess())->toBeFalse();
});

// ------------------------------------------------------- row 2: supplier code

it('gives every supplier a code', function () {
    $this->actingAs($this->admin)->post('/suppliers', supplierPayload());

    expect(Supplier::first()->supplier_code)->toMatch('/^SUP-\d{4}$/');
});

it('does not hand two suppliers the same code', function () {
    $a = makeSupplier();
    $b = makeSupplier(['email' => 'second@gapangas.test']);

    expect($a->supplier_code)->not->toBe($b->supplier_code);
});

it('does not reuse a code after an earlier supplier is removed', function () {
    $first = makeSupplier();
    $second = makeSupplier(['email' => 'second@gapangas.test']);
    $code = $second->supplier_code;

    // Counting rows instead of reading the highest code would reissue this one.
    $second->forceDelete();
    $third = makeSupplier(['email' => 'third@gapangas.test']);

    expect($third->supplier_code)->not->toBe($code);
    expect($third->supplier_code)->not->toBe($first->supplier_code);
});

// ------------------------------------------------------ row 11: defaults active

it('makes a new supplier active without being asked', function () {
    $this->actingAs($this->admin)->post('/suppliers', supplierPayload());

    expect(Supplier::first()->status)->toBe(Supplier::STATUS_ACTIVE);
});

it('keeps is_active in step with status', function () {
    $supplier = makeSupplier();
    expect($supplier->is_active)->toBeTrue();

    // SupplierOrderController still filters on is_active, so it must follow.
    $supplier->update(['status' => Supplier::STATUS_ARCHIVED]);
    expect($supplier->fresh()->is_active)->toBeFalse();
});

// ------------------------------------------------------------ row 4: archive

it('keeps the product catalogue when a supplier is archived', function () {
    $supplier = makeSupplier();
    SupplierProduct::create([
        'supplier_id' => $supplier->id,
        'product_name' => 'Argon Big',
        'product_type' => 'Argon Big',
        'price' => 2200,
        'stock_quantity' => 4,
        'unit' => 'pcs',
    ]);

    $this->actingAs($this->admin)
        ->post("/suppliers/{$supplier->id}/archive", ['reason' => 'Contract ended']);

    expect($supplier->fresh()->status)->toBe(Supplier::STATUS_ARCHIVED);
    // The old hard delete cascaded this away. That is the Must Fix.
    expect(SupplierProduct::where('supplier_id', $supplier->id)->count())->toBe(1);
});

it('requires a reason to archive', function () {
    $supplier = makeSupplier();

    $this->actingAs($this->admin)
        ->post("/suppliers/{$supplier->id}/archive", [])
        ->assertSessionHasErrors('reason');

    expect($supplier->fresh()->status)->toBe(Supplier::STATUS_ACTIVE);
});

it('records who archived a supplier and why', function () {
    $supplier = makeSupplier();

    $this->actingAs($this->admin)
        ->post("/suppliers/{$supplier->id}/archive", ['reason' => 'No longer trading']);

    expect($supplier->fresh()->status_reason)->toBe('No longer trading');

    $activity = Activity::where('action', 'supplier_status_changed')->first();
    expect($activity)->not->toBeNull();
    expect($activity->description)->toContain('Ana Reyes');
    expect($activity->description)->toContain('No longer trading');
    expect($activity->description)->toContain($supplier->supplier_code);
});

it('hides archived suppliers from the list but keeps them reachable', function () {
    $supplier = makeSupplier();
    $this->actingAs($this->admin)
        ->post("/suppliers/{$supplier->id}/archive", ['reason' => 'Contract ended']);

    expect(Supplier::visible()->count())->toBe(0);
    expect(Supplier::count())->toBe(1);
});

it('restores an archived supplier', function () {
    $supplier = makeSupplier();
    $this->actingAs($this->admin)
        ->post("/suppliers/{$supplier->id}/archive", ['reason' => 'Contract ended']);

    $this->actingAs($this->admin)->post("/suppliers/{$supplier->id}/restore");

    expect($supplier->fresh()->status)->toBe(Supplier::STATUS_ACTIVE);
    expect($supplier->fresh()->status_reason)->toBeNull();
});

it('no longer exposes a delete route', function () {
    $supplier = makeSupplier();

    // Hiding the button while leaving the endpoint alive is the hole this row
    // is about, so the route itself must be gone.
    $this->actingAs($this->admin)
        ->delete("/suppliers/{$supplier->id}")
        ->assertStatus(405);

    expect(Supplier::count())->toBe(1);
});

// ------------------------------------------------------------- invite

it('creates the portal account and emails a set-password link', function () {
    Mail::fake();
    $supplier = makeSupplier();

    $this->actingAs($this->admin)->post("/suppliers/{$supplier->id}/invite");

    $supplier->refresh();
    expect($supplier->hasPortalAccess())->toBeTrue();
    expect($supplier->user->role)->toBe('supplier');

    Mail::assertSent(SupplierInvitationMail::class, fn ($mail) => $mail->hasTo($supplier->email));
});

/**
 * The invite used to go out as Laravel's stock password-reset notice, which
 * told a brand-new supplier that "we received a password reset request for
 * your account". These assertions pin the invitation to saying what it is.
 */
it('names the supplier and what the link is for', function () {
    Mail::fake();
    $supplier = makeSupplier(['plant_name' => 'Main Plant']);

    $this->actingAs($this->admin)->post("/suppliers/{$supplier->id}/invite");

    Mail::assertSent(SupplierInvitationMail::class, function ($mail) use ($supplier) {
        $mail->supplier->refresh();
        $rendered = $mail->render();

        return str_contains($mail->envelope()->subject, 'invited')
            && str_contains($rendered, $supplier->name)
            && str_contains($rendered, $supplier->fresh()->supplier_code)
            && str_contains($rendered, 'Main Plant')
            && str_contains($rendered, $supplier->email)
            && str_contains($rendered, 'supplier portal')
            // The stock reset wording must not come back.
            && ! str_contains($rendered, 'password reset request');
    });
});

it('tells the supplier the link expires and that nobody knows their password', function () {
    Mail::fake();
    $supplier = makeSupplier();

    $this->actingAs($this->admin)->post("/suppliers/{$supplier->id}/invite");

    Mail::assertSent(SupplierInvitationMail::class, function ($mail) {
        $rendered = $mail->render();

        return str_contains($rendered, 'expires in')
            && str_contains($rendered, 'Forgot password')
            && str_contains($rendered, 'reset-password/');
    });
});

it('resends the link instead of refusing when they already have access', function () {
    Mail::fake();
    $supplier = makeSupplier();
    $this->actingAs($this->admin)->post("/suppliers/{$supplier->id}/invite");

    // The account is created before the email goes out, so refusing a second
    // press would strand a supplier whose first invite failed to send.
    // Laravel throttles reset links for a minute, so a genuine resend is a
    // later action rather than an immediate one.
    $this->travel(61)->seconds();

    $this->actingAs($this->admin)
        ->post("/suppliers/{$supplier->id}/invite")
        ->assertSessionHas('success');

    expect(User::where('email', $supplier->email)->count())->toBe(1);
    Mail::assertSent(SupplierInvitationMail::class, 2);
    // The second one says so rather than repeating the first-time wording.
    Mail::assertSent(SupplierInvitationMail::class, fn ($mail) => $mail->isResend === true);
});

it('says a resend was throttled rather than claiming it sent', function () {
    Mail::fake();
    $supplier = makeSupplier();
    $this->actingAs($this->admin)->post("/suppliers/{$supplier->id}/invite");

    // Pressed again straight away. sendResetLink reports this by return value
    // rather than by throwing, so ignoring it would show "invite sent" when
    // nothing went out — which is how this whole flow failed silently before.
    $this->actingAs($this->admin)
        ->post("/suppliers/{$supplier->id}/invite")
        ->assertSessionHas('error');

    Mail::assertSent(SupplierInvitationMail::class, 1);
});

/**
 * Having an account is not the same as having used one. An invited supplier
 * who never opens the email needs chasing, and a card that said "has login"
 * for them hid exactly that.
 */
it('separates invited from actually signed in', function () {
    Mail::fake();
    $supplier = makeSupplier();

    expect($supplier->portal_state)->toBe(Supplier::PORTAL_NONE);

    $this->actingAs($this->admin)->post("/suppliers/{$supplier->id}/invite");
    expect($supplier->fresh()->portal_state)->toBe(Supplier::PORTAL_INVITED);

    // Only a real sign-in moves it on.
    $supplier->fresh()->user->forceFill(['last_login_at' => now()])->save();
    expect($supplier->fresh()->portal_state)->toBe(Supplier::PORTAL_ACTIVE);
});

it('records last_login_at when a supplier signs in', function () {
    // The column existed from the first migration but nothing ever wrote to
    // it, so every account looked as though it had never been used.
    $user = User::factory()->create([
        'role' => 'supplier',
        'password' => bcrypt('set-by-supplier'),
        'last_login_at' => null,
    ]);

    $this->post('/login', ['email' => $user->email, 'password' => 'set-by-supplier']);

    expect($user->fresh()->last_login_at)->not->toBeNull();
});

/**
 * Inviting a supplier was taken off the admin card on request, so no portal
 * login can be handed out through the interface.
 *
 * The endpoint behind it is intentionally left in place and still tested: it
 * is staff-only and harmless, unlike the hard delete that was removed
 * outright, and restoring the button is all it takes to turn the feature back
 * on. This test records that the absence is deliberate rather than a
 * regression.
 */
it('offers no way to invite a supplier from the interface', function () {
    $source = file_get_contents(resource_path('js/pages/suppliers/index.tsx'));

    expect(str_contains($source, 'handleInvite'))->toBeFalse('the invite action is back on the card');
    expect(str_contains($source, 'Using portal'))->toBeFalse('the portal status chip is back');

    // The card is down to the three actions that remain.
    expect(str_contains($source, 'ArchiveSupplierDialog'))->toBeTrue();
    expect(str_contains($source, 'Edit'))->toBeTrue();
});

/**
 * All three card actions carry a word. Archive shipped as a bare icon beside
 * two labelled buttons, which read as decoration rather than an action.
 */
it('labels every action on the supplier card', function (string $file, string $icon, string $label) {
    // Each trigger is an icon immediately followed by its word. Matched by
    // shape rather than exact indentation, which reformatting would break.
    $source = file_get_contents(resource_path("js/{$file}"));

    expect(preg_match("/<{$icon}[^>]*\/>\s*\n\s*{$label}\s*\n/", $source))
        ->toBe(1, "the {$label} action has no visible label");
})->with([
    // View and Archive open dialogs, so their triggers live with them.
    ['components/view-supplier-modal.tsx', 'Eye', 'View'],
    ['pages/suppliers/index.tsx', 'Edit', 'Edit'],
    ['components/archive-supplier-dialog.tsx', 'Archive', 'Archive'],
]);

/**
 * The modal and the standalone detail page must show the same supplier the
 * same way. The rentals module already drifted like this once, where a request
 * read differently depending on which screen you opened it from.
 */
it('draws supplier details from one shared component', function () {
    foreach (['pages/suppliers/show.tsx', 'components/view-supplier-modal.tsx'] as $file) {
        $source = file_get_contents(resource_path("js/{$file}"));

        expect(str_contains($source, "from '@/components/supplier-details'"))
            ->toBeTrue("{$file} does not use the shared details component");
        expect(str_contains($source, '<SupplierDetails supplier={supplier} />'))
            ->toBeTrue("{$file} does not render the shared fields");
    }
});

it('says whose account an email already belongs to', function () {
    // The real failure: a supplier was given a customer's address, the invite
    // was correctly refused, and the page said nothing at all.
    User::factory()->create(['email' => 'taken@example.test', 'role' => 'customer']);
    $supplier = makeSupplier(['email' => 'taken@example.test']);

    $response = $this->actingAs($this->admin)->post("/suppliers/{$supplier->id}/invite");

    $response->assertSessionHas('error');
    expect(session('error'))->toContain('taken@example.test');
    expect(session('error'))->toContain('customer');
    expect($supplier->fresh()->user_id)->toBeNull();
});

it('reports a message for every invite outcome', function () {
    // Each guard returns a flash message; none of them is silent.
    $noEmail = makeSupplier(['email' => null]);
    $this->actingAs($this->admin)
        ->post("/suppliers/{$noEmail->id}/invite")
        ->assertSessionHas('error');

    $archived = makeSupplier(['email' => 'archived@example.test']);
    $this->actingAs($this->admin)
        ->post("/suppliers/{$archived->id}/archive", ['reason' => 'Contract ended']);
    $this->actingAs($this->admin)
        ->post("/suppliers/{$archived->id}/invite")
        ->assertSessionHas('error');
});

/**
 * The page shared flash messages but rendered none of them, so a refused
 * invite and a successful one looked identical: nothing happened.
 */
it('renders flash messages on the supplier list', function () {
    $source = file_get_contents(resource_path('js/pages/suppliers/index.tsx'));

    expect(str_contains($source, 'flash'))->toBeTrue('the page ignores flash messages');
    expect(str_contains($source, 'showAlert'))->toBeTrue('nothing surfaces the message to the user');
});

it('refuses to invite an archived supplier', function () {
    $supplier = makeSupplier();
    $this->actingAs($this->admin)
        ->post("/suppliers/{$supplier->id}/archive", ['reason' => 'Contract ended']);

    $this->actingAs($this->admin)->post("/suppliers/{$supplier->id}/invite");

    expect($supplier->fresh()->hasPortalAccess())->toBeFalse();
});

it('suspends and restores portal access along with the supplier', function () {
    $supplier = makeSupplier();
    $this->actingAs($this->admin)->post("/suppliers/{$supplier->id}/invite");

    $this->actingAs($this->admin)
        ->post("/suppliers/{$supplier->id}/archive", ['reason' => 'Contract ended']);
    expect($supplier->fresh()->user->status)->toBe('archived');

    $this->actingAs($this->admin)->post("/suppliers/{$supplier->id}/restore");
    expect($supplier->fresh()->user->status)->toBe('active');
});

// ------------------------------------------------------------ authorisation

it('keeps archive and invite to staff', function (string $route) {
    $supplier = makeSupplier();
    $customer = User::factory()->create(['role' => 'customer']);

    $this->actingAs($customer)
        ->post("/suppliers/{$supplier->id}/{$route}", ['reason' => 'Contract ended'])
        ->assertForbidden();
})->with(['archive', 'restore', 'invite']);

// ------------------------------------------------------------- edit safety

it('does not let the edit form change the status or the code', function () {
    $supplier = makeSupplier();
    $code = $supplier->supplier_code;

    $this->actingAs($this->admin)->put("/suppliers/{$supplier->id}", supplierPayload([
        'name' => 'Renamed Supply',
        'status' => Supplier::STATUS_ARCHIVED,
        'supplier_code' => 'SUP-9999',
    ]));

    $supplier->refresh();
    expect($supplier->name)->toBe('Renamed Supply');
    expect($supplier->status)->toBe(Supplier::STATUS_ACTIVE);
    expect($supplier->supplier_code)->toBe($code);
});
