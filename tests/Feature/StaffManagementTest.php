<?php

use App\Models\CashierShift;
use App\Models\StaffProfile;
use App\Models\StaffRequirement;
use App\Models\User;
use Illuminate\Http\UploadedFile;

/**
 * Admin → Staff: cashiers and delivery riders on one page, their details,
 * pre-employment requirements and what they are doing.
 */

beforeEach(function () {
    $this->travelTo('2026-10-20 02:00:00'); // 10:00 in Manila
    $this->admin = User::factory()->create(['role' => 'admin']);
    $this->cashier = User::factory()->create(['role' => 'cashier', 'name' => 'Carla Cruz', 'phone' => '+639171110001']);
    $this->rider = User::factory()->create(['role' => 'rider', 'name' => 'Rico Reyes', 'phone' => '+639171110002']);
});

/** A real 1×1 PNG: UploadedFile::fake()->image() needs GD, which CI may lack. */
function staffDocument(string $name = 'nbi.png'): UploadedFile
{
    $path = tempnam(sys_get_temp_dir(), 'doc');
    file_put_contents($path, base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='));

    return new UploadedFile($path, $name, 'image/png', null, true);
}

/**
 * The shipped list asks for one valid ID. Dated and rider-only documents
 * still work if the business adds some back, so those are tested with a
 * fuller list.
 */
function fullerRequirements(): void
{
    config(['staff.requirements' => [
        'valid_id' => ['label' => 'Valid ID', 'hint' => '', 'roles' => ['cashier', 'rider'], 'required' => true, 'expires' => false],
        'nbi_clearance' => ['label' => 'NBI Clearance', 'hint' => '', 'roles' => ['cashier', 'rider'], 'required' => true, 'expires' => true],
        'barangay_clearance' => ['label' => 'Barangay Clearance', 'hint' => '', 'roles' => ['cashier', 'rider'], 'required' => true, 'expires' => true],
        'drivers_license' => ['label' => "Driver's License", 'hint' => '', 'roles' => ['rider'], 'required' => true, 'expires' => true],
    ]]);
}

it('is for admins only', function () {
    $this->actingAs($this->cashier)->get('/admin/staff')->assertForbidden();
    $this->actingAs($this->rider)->get("/admin/staff/{$this->cashier->id}")->assertForbidden();
});

it('lists every cashier and rider at once, and nobody else', function () {
    User::factory()->create(['role' => 'user']);

    $this->actingAs($this->admin)->get('/admin/staff')->assertInertia(fn ($page) => $page
        ->component('admin/staff/index')
        ->has('staff', 2)
        ->where('staff.0.name', 'Carla Cruz')
        ->where('staff.0.role_label', 'Cashier')
        ->where('staff.0.requirements.required_total', 1)
        ->where('staff.1.name', 'Rico Reyes')
        ->where('staff.1.role_label', 'Delivery Rider')
        ->where('staff.1.requirements.required_total', 1)
        ->where('stats.total', 2)
        ->where('stats.incomplete', 2)
    );
});

it('asks cashiers and riders for one valid ID only', function () {
    $this->actingAs($this->admin)->get("/admin/staff/{$this->rider->id}")->assertInertia(fn ($page) => $page
        ->has('requirements', 1)
        ->where('requirements.0.key', 'valid_id')
        ->where('requirements.0.label', 'Valid ID')
    );

    // Which ID it is comes from the list of Philippine government IDs.
    $url = "/my-requirements/valid_id";
    $this->actingAs($this->cashier)->post($url, ['file' => staffDocument('id.png')])->assertSessionHasErrors('document_type');
    $this->actingAs($this->cashier)->post($url, ['file' => staffDocument('id.png'), 'document_type' => 'Library card'])->assertSessionHasErrors('document_type');
    $this->actingAs($this->cashier)->post($url, ['file' => staffDocument('id.png'), 'document_type' => 'Passport'])->assertSessionHasNoErrors();
    expect(StaffRequirement::sole()->document_type)->toBe('Passport');

    $this->actingAs($this->admin)->get("/admin/staff/{$this->cashier->id}")->assertInertia(fn ($page) => $page
        ->where('requirements.0.document.document_type', 'Passport')
        ->where('requirements.0.types', fn ($types) => collect($types)->contains("Driver's License") && collect($types)->contains('UMID'))
    );

    $this->actingAs($this->admin)->get('/admin/staff')->assertInertia(fn ($page) => $page
        ->where('staff.0.requirements.complete', true)
        ->where('staff.1.requirements.complete', false)
        ->where('stats.incomplete', 1)
    );

    // The clearances dropped from the list are no longer accepted.
    $this->actingAs($this->cashier)->post("/my-requirements/nbi_clearance", [
        'file' => staffDocument(), 'expires_at' => '2027-06-30',
    ])->assertNotFound();
});

it('lets cashiers and riders upload their own valid ID, which admins then verify', function () {
    $this->actingAs($this->rider)->get('/my-requirements')->assertInertia(fn ($page) => $page
        ->component('staff/my-requirements')
        ->where('role', 'rider')
        ->where('requirements.0.key', 'valid_id')
        ->where('requirements.0.status', 'missing')
    );

    $this->actingAs($this->rider)->post('/my-requirements/valid_id', ['file' => staffDocument('id.png'), 'document_type' => 'UMID'])
        ->assertSessionHasNoErrors();
    $doc = StaffRequirement::sole();
    expect($doc->user_id)->toBe($this->rider->id)->and($doc->verified_at)->toBeNull();

    // The admins are told it is there to check.
    expect(\App\Models\Notification::where('user_id', $this->admin->id)->where('link', "/admin/staff/{$this->rider->id}")->exists())->toBeTrue();

    // The rider opens their own file; nobody else opens it through their page.
    $this->actingAs($this->rider)->get('/my-requirements')->assertInertia(fn ($page) => $page
        ->where('requirements.0.status', 'pending')
        ->where('requirements.0.document.url', route('my-requirements.file', $doc->id))
    );
    $this->actingAs($this->rider)->get("/my-requirements/documents/{$doc->id}/file")->assertOk()->assertHeader('Cache-Control', 'no-store, private');
    $this->actingAs($this->cashier)->get("/my-requirements/documents/{$doc->id}/file")->assertNotFound();

    // Admins no longer upload on the staff member's behalf.
    $this->actingAs($this->admin)->post("/admin/staff/{$this->rider->id}/requirements/valid_id", ['file' => staffDocument(), 'document_type' => 'UMID'])
        ->assertNotFound();

    // Customers and admins have no My Requirements page.
    $this->actingAs(User::factory()->create(['role' => 'user']))->get('/my-requirements')->assertForbidden();
    $this->actingAs($this->admin)->get('/my-requirements')->assertForbidden();
});

it('shows a cashier on duty while their shift is open', function () {
    CashierShift::create(['code' => 'SH-261020-0001', 'user_id' => $this->cashier->id, 'started_at' => now(), 'opening_cash' => 1000]);

    $this->actingAs($this->admin)->get('/admin/staff')->assertInertia(fn ($page) => $page
        ->where('staff.0.activity.on_duty', true)
        ->where('staff.0.activity.shift_code', 'SH-261020-0001')
        ->where('stats.on_duty', 1)
    );

    $this->actingAs($this->admin)->get("/admin/staff/{$this->cashier->id}")->assertInertia(fn ($page) => $page
        ->component('admin/staff/show')
        ->where('activity.type', 'cashier')
        ->where('activity.open_shift', 'SH-261020-0001')
        ->has('activity.shifts', 1)
    );
});

it('adds a rider who can sign in straight away', function () {
    $this->actingAs($this->admin)->post('/admin/staff', [
        'first_name' => 'Danilo', 'last_name' => 'Santos', 'email' => 'danilo.rider@example.com',
        'phone' => '+639171110003', 'role' => 'rider', 'date_hired' => '2026-10-01',
        'password' => 'rider1234', 'password_confirmation' => 'rider1234',
    ])->assertRedirect();

    $rider = User::where('email', 'danilo.rider@example.com')->sole();
    expect($rider->role)->toBe('rider')
        ->and($rider->name)->toBe('Danilo Santos')
        ->and($rider->hasVerifiedEmail())->toBeTrue()
        ->and($rider->staffProfile->date_hired->toDateString())->toBe('2026-10-01');
});

it('refuses a staff account with an email or number already in use', function () {
    $this->actingAs($this->admin)->post('/admin/staff', [
        'first_name' => 'Twin', 'last_name' => 'Number', 'email' => $this->rider->email,
        'phone' => '+639171110001', 'role' => 'cashier',
        'password' => 'cashier123', 'password_confirmation' => 'cashier123',
    ])->assertSessionHasErrors(['email', 'phone']);

    $this->actingAs($this->admin)->post('/admin/staff', [
        'first_name' => 'Not', 'last_name' => 'Staff', 'email' => 'boss@example.com',
        'role' => 'admin', 'password' => 'admin12345', 'password_confirmation' => 'admin12345',
    ])->assertSessionHasErrors('role');
});

it('keeps a requirement on file, private to admins, until it is verified', function () {
    fullerRequirements();

    // A dated clearance needs its validity date.
    $this->actingAs($this->cashier)->post("/my-requirements/nbi_clearance", ['file' => staffDocument()])
        ->assertSessionHasErrors('expires_at');

    $this->actingAs($this->cashier)->post("/my-requirements/nbi_clearance", [
        'file' => staffDocument(), 'expires_at' => '2027-06-30',
    ])->assertSessionHasNoErrors();

    $doc = StaffRequirement::sole();
    expect($doc->verified_at)->toBeNull();

    // Served through the admin route, never cached, and not to anyone else.
    $this->actingAs($this->admin)->get("/admin/staff/{$this->cashier->id}/documents/{$doc->id}/file")
        ->assertOk()->assertHeader('Content-Type', 'image/png')->assertHeader('Cache-Control', 'no-store, private');
    $this->actingAs($this->cashier)->get("/admin/staff/{$this->cashier->id}/documents/{$doc->id}/file")->assertForbidden();

    $this->actingAs($this->admin)->post("/admin/staff/{$this->cashier->id}/documents/{$doc->id}/verify");
    expect($doc->fresh()->verified_by)->toBe($this->admin->id);

    $this->actingAs($this->admin)->get("/admin/staff/{$this->cashier->id}")->assertInertia(fn ($page) => $page
        ->where('requirements.1.key', 'nbi_clearance')
        ->where('requirements.1.status', 'verified')
        ->missing('requirements.1.document.file_path')
    );
});

it('flags a lapsed or soon-to-lapse document', function () {
    fullerRequirements();

    $this->actingAs($this->rider)->post("/my-requirements/drivers_license", [
        'file' => staffDocument('license.png'), 'expires_at' => '2026-10-01',
    ]);
    $this->actingAs($this->rider)->post("/my-requirements/barangay_clearance", [
        'file' => staffDocument('brgy.png'), 'expires_at' => '2026-11-05',
    ]);

    $this->actingAs($this->admin)->get('/admin/staff')->assertInertia(fn ($page) => $page
        ->where('staff.1.requirements.expired', ["Driver's License"])
        ->where('staff.1.requirements.expiring', ['Barangay Clearance'])
        ->where('staff.1.requirements.complete', false)
    );
});

it('asks a cashier only for cashier requirements', function () {
    fullerRequirements();

    $this->actingAs($this->cashier)->post("/my-requirements/drivers_license", [
        'file' => staffDocument(), 'expires_at' => '2027-01-01',
    ])->assertNotFound();
});

it('replaces an earlier document and drops its file', function () {
    $url = "/my-requirements/valid_id";
    $this->actingAs($this->rider)->post($url, ['file' => staffDocument('old.png'), 'document_type' => 'UMID']);
    $old = StaffRequirement::sole()->file_path;

    $this->actingAs($this->rider)->post($url, ['file' => staffDocument('new.png'), 'document_type' => "Driver's License"]);

    expect(StaffRequirement::sole()->file_name)->toBe('new.png');
    expect(\App\Models\StoredImage::forPath($old))->toBeNull();
});

it('keeps the address, date hired and, for riders only, the license number', function () {
    $details = [
        'first_name' => 'Rico', 'last_name' => 'Reyes', 'email' => $this->rider->email, 'phone' => '+639171110002',
        'address' => 'Bago, General Tinio', 'date_hired' => '2026-05-20', 'license_no' => 'N01-23-456789',
        // No longer kept: sent anyway, it is ignored.
        'sss_no' => '34-1234567-8', 'plate_no' => 'ABC 1234',
    ];

    $this->actingAs($this->admin)->put("/admin/staff/{$this->rider->id}", $details)->assertSessionHasNoErrors();
    $profile = StaffProfile::where('user_id', $this->rider->id)->sole();
    expect($profile->address)->toBe('Bago, General Tinio')
        ->and($profile->date_hired->toDateString())->toBe('2026-05-20')
        ->and($profile->license_no)->toBe('N01-23-456789')
        ->and($profile->sss_no)->toBeNull()
        ->and($profile->plate_no)->toBeNull();

    $this->actingAs($this->admin)->get("/admin/staff/{$this->rider->id}")->assertInertia(fn ($page) => $page
        ->where('staff.profile', ['address' => 'Bago, General Tinio', 'date_hired' => '2026-05-20', 'license_no' => 'N01-23-456789', 'notes' => null])
    );

    $this->actingAs($this->admin)->put("/admin/staff/{$this->cashier->id}", ['first_name' => 'Carla', 'last_name' => 'Cruz', 'email' => $this->cashier->email] + $details)
        ->assertSessionHasErrors('phone'); // the rider's number

    $this->actingAs($this->admin)->put("/admin/staff/{$this->cashier->id}", ['first_name' => 'Carla', 'last_name' => 'Cruz', 'email' => $this->cashier->email, 'phone' => '+639171110001'] + array_diff_key($details, ['first_name' => 1, 'last_name' => 1, 'email' => 1, 'phone' => 1]))
        ->assertSessionHasNoErrors();
    expect(StaffProfile::where('user_id', $this->cashier->id)->sole()->license_no)->toBeNull();
});

it('archives with a reason, which stops the sign-in, and restores', function () {
    $this->actingAs($this->admin)->post("/admin/staff/{$this->rider->id}/archive")->assertSessionHasErrors('reason');

    $this->actingAs($this->admin)->post("/admin/staff/{$this->rider->id}/archive", ['reason' => 'Resigned'])->assertSessionHasNoErrors();
    expect($this->rider->fresh()->status)->toBe('archived');

    $this->actingAs($this->admin)->post("/admin/staff/{$this->rider->id}/restore");
    expect($this->rider->fresh()->status)->toBe('active');
});

it('does not treat a customer as staff', function () {
    $customer = User::factory()->create(['role' => 'user']);

    $this->actingAs($this->admin)->get("/admin/staff/{$customer->id}")->assertNotFound();
});
