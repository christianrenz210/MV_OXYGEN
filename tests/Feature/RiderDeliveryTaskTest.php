<?php

use App\Models\Customer;
use App\Models\DeliveryTask;
use App\Models\Notification;
use App\Models\Rental;
use App\Models\RentalRequest;
use App\Models\Tank;
use App\Models\User;
use App\Services\TankInventory;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia;

/**
 * Section K — Delivery Rider.
 *
 * The admin gives a prepared order to a rider; the rider starts, delivers or
 * fails it; returns are collected the same way and confirmed by the admin.
 */

beforeEach(function () {
    // 1 Oct 2026, 09:00 in Manila (01:00 UTC).
    $this->travelTo(\Carbon\Carbon::parse('2026-10-01 01:00:00', 'UTC'));
    config(['tanks.minimum_deposit' => 0]);
    Storage::fake('public');

    $this->admin = User::factory()->create(['role' => 'admin']);
    $this->rider = User::factory()->create(['role' => 'rider', 'name' => 'Daniel Reyes', 'first_name' => 'Daniel', 'status' => 'active']);
    // Riders are assigned only with a verified valid ID.
    \App\Models\StaffRequirement::create(['user_id' => $this->rider->id, 'requirement' => 'valid_id', 'file_path' => 'media/x', 'verified_at' => now(), 'verified_by' => $this->admin->id]);
    $this->customer = Customer::create([
        'name' => 'Christian Ledesma', 'first_name' => 'Christian', 'last_name' => 'Ledesma',
        'contact_number' => '+639171234567', 'address' => 'Block 4, Lot 12, Rizal St, Concepcion, General Tinio, Nueva Ecija',
        'status' => 'active', 'join_date' => now(),
    ]);
    cylinders('Medical Oxygen', 3, 'available', 1100);

    $this->request = RentalRequest::create([
        'customer_id' => $this->customer->id,
        'request_type' => 'rental',
        'tank_type' => 'Medical Oxygen',
        'quantity' => 1,
        'start_date' => '2026-10-01',
        'end_date' => '2026-10-08',
        'contact_number' => '+639171234567',
        'address' => 'Block 4, Lot 12, Rizal St, Concepcion, General Tinio, Nueva Ecija',
        'status' => 'preparing',
        'admin_notes' => 'Blue gate beside the pharmacy.',
    ]);
    app(TankInventory::class)->reserve($this->request, 1);
    Rental::create([
        'rental_request_id' => $this->request->id, 'customer_id' => $this->customer->id,
        'start_date' => '2026-10-01', 'end_date' => '2026-10-08', 'status' => 'active',
        'total_amount' => 1100, 'deposit_amount' => 1100, 'deposit_status' => 'paid',
    ]);
});

function assignRider(string $date = '2026-10-01')
{
    return test()->actingAs(test()->admin)->post('/rentals/' . test()->request->id . '/assign-rider', [
        'rider_id' => test()->rider->id,
        'scheduled_date' => $date,
    ]);
}

function tanksOf(RentalRequest $request): array
{
    return Tank::whereIn('id', $request->tanks()->pluck('tanks.id'))->pluck('status')->unique()->values()->all();
}

it('assigns a prepared order to a rider without sending it out', function () {
    assignRider()->assertSessionHas('success');

    $task = DeliveryTask::sole();
    expect($task->code)->toBe('DEL-2026-0001');
    expect($task->status)->toBe('assigned');
    expect($task->rider_id)->toBe($this->rider->id);
    expect($this->request->fresh()->status)->toBe('preparing');
    expect(tanksOf($this->request))->toBe(['reserved']);
    expect(Notification::where('user_id', $this->rider->id)->where('title', 'New Delivery Assigned')->exists())->toBeTrue();
});

it('refuses a past date, a non-rider, and a second rider on the same order', function () {
    assignRider('2026-09-30')->assertSessionHasErrors('scheduled_date');

    $this->actingAs($this->admin)->post("/rentals/{$this->request->id}/assign-rider", [
        'rider_id' => User::factory()->create(['role' => 'user'])->id, 'scheduled_date' => '2026-10-01',
    ])->assertSessionHas('error');

    assignRider()->assertSessionHas('success');
    assignRider()->assertSessionHas('error');
    expect(DeliveryTask::count())->toBe(1);
});

it('starts the delivery: out for delivery, tanks leave, customer told', function () {
    assignRider();
    $task = DeliveryTask::sole();

    $this->actingAs($this->rider)->post("/rider/tasks/{$task->id}/start")->assertSessionHas('success');

    expect($task->fresh()->status)->toBe('in_progress');
    expect($this->request->fresh()->status)->toBe('in_transit');
    expect(tanksOf($this->request))->toBe(['rented']);
});

it('delivers with proof: rental active, history kept on the task', function () {
    assignRider();
    $task = DeliveryTask::sole();
    $this->actingAs($this->rider)->post("/rider/tasks/{$task->id}/start");

    $this->actingAs($this->rider)->post("/rider/tasks/{$task->id}/complete", [
        'pod_signed_by' => 'Christian Ledesma',
        'pod_notes' => 'Left with the guard',
        // A file with an image type (fake()->image() needs GD, which this PHP lacks).
        'pod_photo' => \Illuminate\Http\UploadedFile::fake()->create('pod.jpg', 120, 'image/jpeg'),
    ])->assertSessionHas('success');

    $task->refresh();
    expect($task->status)->toBe('completed');
    expect($task->pod_signed_by)->toBe('Christian Ledesma');
    // Kept in the database (Vercel's disk is read-only) and served from there.
    expect(\App\Models\StoredImage::isStored($task->pod_photo))->toBeTrue();
    $this->actingAs($this->rider)->get('/storage/' . $task->pod_photo)->assertOk();

    $request = $this->request->fresh();
    expect($request->status)->toBe('delivered');
    expect($request->pod_signed_by)->toBe('Christian Ledesma');
    expect($request->rental->status)->toBe('active');
});

it('cannot deliver before starting', function () {
    assignRider();
    $task = DeliveryTask::sole();

    $this->actingAs($this->rider)->post("/rider/tasks/{$task->id}/complete", ['pod_signed_by' => 'X'])->assertSessionHas('error');
    expect($task->fresh()->status)->toBe('assigned');
});

it('fails a delivery with a reason: back to preparing, tanks reserved, admin told', function () {
    assignRider();
    $task = DeliveryTask::sole();
    $this->actingAs($this->rider)->post("/rider/tasks/{$task->id}/start");

    $this->actingAs($this->rider)->post("/rider/tasks/{$task->id}/fail", ['reason' => 'Other'])->assertSessionHasErrors('note');
    $this->actingAs($this->rider)->post("/rider/tasks/{$task->id}/fail", ['reason' => 'Customer not home', 'note' => 'Gate locked'])
        ->assertSessionHas('success');

    $task->refresh();
    expect($task->status)->toBe('failed');
    expect($task->failed_reason)->toBe('Customer not home');
    expect($this->request->fresh()->status)->toBe('preparing');
    expect(tanksOf($this->request))->toBe(['reserved']);
    expect(Notification::where('user_id', $this->admin->id)->where('title', 'Delivery Failed')->exists())->toBeTrue();
});

it('reschedules a failed delivery as a new task, keeping the failed one', function () {
    assignRider();
    $first = DeliveryTask::sole();
    $this->actingAs($this->rider)->post("/rider/tasks/{$first->id}/fail", ['reason' => 'Wrong or incomplete address']);

    assignRider('2026-10-02')->assertSessionHas('success');

    expect(DeliveryTask::orderBy('id')->pluck('status')->all())->toBe(['failed', 'assigned']);
    expect(DeliveryTask::latest('id')->first()->code)->toBe('DEL-2026-0002');
});

it('collects a return: pickup task, admin confirms, tanks back on the shelf', function () {
    assignRider();
    $delivery = DeliveryTask::sole();
    $this->actingAs($this->rider)->post("/rider/tasks/{$delivery->id}/start");
    $this->actingAs($this->rider)->post("/rider/tasks/{$delivery->id}/complete", ['pod_signed_by' => 'Christian Ledesma']);

    $this->actingAs($this->admin)->post("/rentals/{$this->request->id}/assign-pickup", [
        'rider_id' => $this->rider->id, 'scheduled_date' => '2026-10-08',
    ])->assertSessionHas('success');
    $pickup = DeliveryTask::where('type', 'pickup')->sole();
    expect($pickup->code)->toBe('RET-2026-0001');

    $this->actingAs($this->rider)->post("/rider/tasks/{$pickup->id}/start");
    $this->actingAs($this->rider)->post("/rider/tasks/{$pickup->id}/complete", ['pod_signed_by' => 'Christian Ledesma'])->assertSessionHas('success');

    // Collected, but the tanks only go back on the shelf when the admin confirms.
    expect($pickup->fresh()->status)->toBe('completed');
    expect($this->request->fresh()->status)->toBe('delivered');
    expect(tanksOf($this->request))->toBe(['rented']);

    $this->actingAs($this->admin)->post("/rentals/{$this->request->id}/return");
    expect($this->request->fresh()->status)->toBe('completed');
    expect(tanksOf($this->request))->toBe(['available']);
});

it('only lets a pickup be assigned on a delivered rental', function () {
    $this->actingAs($this->admin)->post("/rentals/{$this->request->id}/assign-pickup", [
        'rider_id' => $this->rider->id, 'scheduled_date' => '2026-10-08',
    ])->assertSessionHas('error');

    expect(DeliveryTask::count())->toBe(0);
});

it('keeps riders to their own tasks', function () {
    assignRider();
    $task = DeliveryTask::sole();
    $other = User::factory()->create(['role' => 'rider', 'status' => 'active']);

    $this->actingAs($other)->post("/rider/tasks/{$task->id}/start")->assertForbidden();
    $this->actingAs($other)->get('/rider/dashboard')->assertInertia(fn (AssertableInertia $page) => $page->has('tasks', 0));
    $this->actingAs($this->admin)->get('/rider/dashboard')->assertForbidden();
});

it('keeps riders off the customer screens and the admin rentals', function () {
    $this->actingAs($this->rider)->get('/user/rentals/create')->assertRedirect('/rider/dashboard');
    $this->actingAs($this->rider)->post('/user/rentals', [])->assertRedirect('/rider/dashboard');
    $this->actingAs($this->rider)->get('/user/history')->assertRedirect('/rider/dashboard');

    $this->actingAs($this->rider)->get('/dashboard')->assertRedirect('/rider/dashboard');
    $this->actingAs($this->rider)->get('/rentals')->assertForbidden();
    $this->actingAs($this->rider)->post("/rentals/{$this->request->id}/assign-rider", ['rider_id' => $this->rider->id, 'scheduled_date' => '2026-10-01'])->assertForbidden();
    $this->actingAs(User::factory()->create(['role' => 'user']))->get('/rentals')->assertForbidden();

    $this->actingAs(User::factory()->create(['role' => 'cashier']))->get('/rentals')->assertOk();
});

it('shows the rider today\'s tasks and KPIs in Manila time', function () {
    assignRider('2026-10-01');
    $today = DeliveryTask::sole();
    $this->actingAs($this->rider)->post("/rider/tasks/{$today->id}/start");
    $this->actingAs($this->rider)->post("/rider/tasks/{$today->id}/complete", ['pod_signed_by' => 'C. Ledesma']);

    // A second order, due tomorrow.
    $tomorrow = RentalRequest::create($this->request->only(['customer_id', 'request_type', 'tank_type', 'quantity', 'contact_number', 'address']) + [
        'start_date' => '2026-10-02', 'end_date' => '2026-10-09', 'status' => 'preparing',
    ]);
    app(TankInventory::class)->reserve($tomorrow, 1);
    $this->actingAs($this->admin)->post("/rentals/{$tomorrow->id}/assign-rider", ['rider_id' => $this->rider->id, 'scheduled_date' => '2026-10-02']);

    $this->actingAs($this->rider)->get('/rider/dashboard')->assertInertia(fn (AssertableInertia $page) => $page
        ->component('rider/dashboard')
        ->where('rider.first_name', 'Daniel')
        ->where('kpis.pending', 1)
        ->where('kpis.due_today', 0)
        ->where('kpis.completed_today', 1)
        ->where('kpis.upcoming', 1)
        ->has('tasks', 0)
        ->has('history', 1)
    );

    // 23:30 Manila is still the same day, though it is already 15:30 UTC.
    $this->travelTo(\Carbon\Carbon::parse('2026-10-01 15:30:00', 'UTC'));
    $this->actingAs($this->rider)->get('/rider/dashboard')->assertInertia(fn (AssertableInertia $page) => $page->where('kpis.completed_today', 1));

    // Next morning in Manila: tomorrow's task is due today.
    $this->travelTo(\Carbon\Carbon::parse('2026-10-01 17:00:00', 'UTC'));
    $this->actingAs($this->rider)->get('/rider/dashboard')->assertInertia(fn (AssertableInertia $page) => $page
        ->where('today', '2026-10-02')
        ->where('kpis.due_today', 1)
        ->where('kpis.completed_today', 0)
        ->where('tasks.0.recipient', 'Christian Ledesma')
        ->where('tasks.0.sequence', 1)
    );
});

it('lists tasks by type and the history', function () {
    assignRider();
    $task = DeliveryTask::sole();

    $this->actingAs($this->rider)->get('/rider/tasks?type=pickup')->assertInertia(fn (AssertableInertia $page) => $page
        ->component('rider/tasks')->has('tasks', 0)->where('counts.all', 1)->where('counts.delivery', 1));
    $this->actingAs($this->rider)->get('/rider/tasks?type=delivery')->assertInertia(fn (AssertableInertia $page) => $page
        ->has('tasks', 1)
        ->where('tasks.0.code', 'DEL-2026-0001')
        ->where('tasks.0.address', 'Block 4, Lot 12, Rizal St, Concepcion, General Tinio, Nueva Ecija')
        ->where('tasks.0.contact', '+639171234567')
        ->where('tasks.0.tank_type', 'Medical Oxygen')
        ->where('tasks.0.notes', 'Blue gate beside the pharmacy.')
        ->has('tasks.0.tank_ids', 1));

    $this->actingAs($this->rider)->post("/rider/tasks/{$task->id}/fail", ['reason' => 'Customer refused the delivery']);
    $this->actingAs($this->rider)->get('/rider/history')->assertInertia(fn (AssertableInertia $page) => $page
        ->component('rider/history')->where('totals.failed', 1)->has('history.data', 1));
});

it('pins the address on the map when the task is assigned', function () {
    config(['services.geocoder.enabled' => true]);
    Http::fake(['nominatim.openstreetmap.org/*' => Http::response([['lat' => '15.3501', 'lon' => '121.0502']])]);

    assignRider();

    $request = $this->request->fresh();
    expect((float) $request->delivery_lat)->toBe(15.3501);
    expect((float) $request->delivery_lng)->toBe(121.0502);
});

it('still assigns when the address cannot be placed', function () {
    config(['services.geocoder.enabled' => true]);
    Http::fake(['nominatim.openstreetmap.org/*' => Http::response([])]);

    assignRider()->assertSessionHas('success');

    expect($this->request->fresh()->delivery_lat)->toBeNull();
});

it('uses the panelists\' wording and drops the customer form from the rider', function () {
    $pages = collect(['pages/rider/dashboard.tsx', 'pages/rider/tasks.tsx', 'pages/rider/history.tsx', 'components/rider/task-details.tsx', 'components/rider-sidebar.tsx'])
        ->map(fn ($f) => file_get_contents(resource_path("js/{$f}")))->implode("\n");

    foreach ([
        'Here are your assigned deliveries and return pickups.',
        'Pending Assignments', 'Out for Delivery / In Progress', 'Due Today', 'Completed Today',
        'Assigned Tasks', 'Delivery History', 'Service Type', 'Assigned Task Details',
        'Start Delivery', 'Mark as Delivered', 'Mark as Failed',
    ] as $text) {
        expect($pages)->toContain($text);
    }

    // The dashboard's two quick-action buttons were removed at the owner's request.
    foreach (["View Today&apos;s Assignments", 'View All Assigned Tasks', 'New Rental Request', 'Request Type', 'Priority Level', 'Submit Request', 'Pickup Type', "'My Rentals'", "title: 'History'"] as $old) {
        expect($pages)->not->toContain($old);
    }
});

it('will not assign a rider whose valid ID is not verified', function () {
    \App\Models\StaffRequirement::where('user_id', $this->rider->id)->update(['verified_at' => null]);

    assignRider()->assertSessionHas('error', fn ($m) => str_contains($m, 'valid ID is not verified'));
    expect(DeliveryTask::count())->toBe(0);
});

it('sends no rider for a Store Pickup, which is released at the counter instead', function () {
    $this->request->update(['fulfillment_method' => 'pickup', 'address' => 'Pickup at Store']);

    assignRider()->assertSessionHas('error', fn ($m) => str_contains($m, 'Store Pickup'));
    expect(DeliveryTask::count())->toBe(0);

    $this->actingAs($this->admin)->post("/rentals/{$this->request->id}/release-at-store", ['received_by' => ''])->assertSessionHasErrors('received_by');
    $this->actingAs($this->admin)->post("/rentals/{$this->request->id}/release-at-store", ['received_by' => 'Christian Ledesma'])->assertSessionHas('success');

    $this->request->refresh();
    expect($this->request->status)->toBe('delivered')
        ->and($this->request->pod_signed_by)->toBe('Christian Ledesma')
        ->and(Tank::where('status', 'rented')->count())->toBe(1);
});

it('releases at the store only a Store Pickup order', function () {
    $this->actingAs($this->admin)->post("/rentals/{$this->request->id}/release-at-store", ['received_by' => 'Christian Ledesma'])
        ->assertSessionHas('error');
    expect($this->request->fresh()->status)->toBe('preparing');
});

it('tells the rider how much cash to collect on a delivery, and nothing on a return pickup', function () {
    // Deposit, cash: deposit and delivery fee now; the content is paid later.
    $this->request->update([
        'payment_type' => 'deposit', 'payment_method' => 'cash', 'rental_charge' => 500, 'security_deposit' => 5000,
        'delivery_fee' => 50, 'estimated_total' => 5550, 'amount_paid' => 5050, 'cash_amount' => 6000,
    ]);
    $this->request->rental->update(['total_amount' => 5550, 'deposit_amount' => 5050, 'deposit_status' => 'partial_paid']);
    assignRider()->assertSessionHas('success');
    $delivery = DeliveryTask::sole();

    $this->actingAs($this->rider)->get('/rider/tasks')->assertInertia(fn (AssertableInertia $page) => $page
        ->where('tasks.0.collection.method', 'cash')
        ->where('tasks.0.collection.collect', 5050)
        ->where('tasks.0.collection.cash_amount', 6000)
        ->where('tasks.0.collection.change', 950)
        ->where('tasks.0.collection.balance_later', 500)
    );

    $this->actingAs($this->rider)->post("/rider/tasks/{$delivery->id}/start");
    $this->actingAs($this->rider)->post("/rider/tasks/{$delivery->id}/complete", ['pod_signed_by' => 'Christian Ledesma']);
    $this->actingAs($this->admin)->post("/rentals/{$this->request->id}/assign-pickup", [
        'rider_id' => $this->rider->id, 'scheduled_date' => '2026-10-08',
    ])->assertSessionHas('success');

    $this->actingAs($this->rider)->get('/rider/tasks')->assertInertia(fn (AssertableInertia $page) => $page
        ->where('tasks.0.type', 'pickup')
        ->where('tasks.0.collection', null)
    );
});

it('tells the rider there is nothing to collect when it was paid by GCash', function () {
    $this->request->update([
        'payment_type' => 'full', 'payment_method' => 'gcash', 'estimated_total' => 1150, 'amount_paid' => 1150, 'reference_number' => '1012345678909',
    ]);
    $this->request->rental->update(['total_amount' => 1150, 'deposit_amount' => 1150]);
    assignRider()->assertSessionHas('success');

    $this->actingAs($this->rider)->get('/rider/tasks')->assertInertia(fn (AssertableInertia $page) => $page
        ->where('tasks.0.collection.method', 'gcash')
        ->where('tasks.0.collection.collect', 0)
        ->where('tasks.0.collection.balance_later', 0)
    );
});

it('shows the drive from the store beside the delivery date, with the arrival time once started', function () {
    config(['services.store.lat' => 15.3487, 'services.store.lng' => 121.0469, 'services.router.enabled' => true]);
    $this->request->update(['delivery_lat' => 15.3600, 'delivery_lng' => 121.0800]);
    // 12.34 km, 21 minutes 40 seconds by road: × 1.3 for local roads is 28 minutes, shown as 30.
    Http::fake([
        'router.project-osrm.org/*' => Http::response(['routes' => [['distance' => 12340, 'duration' => 1300]]]),
        '*' => Http::response([], 200),
    ]);
    assignRider()->assertSessionHas('success');

    $this->actingAs($this->rider)->get('/rider/tasks')->assertInertia(fn (AssertableInertia $page) => $page
        ->where('tasks.0.eta.km', 12.3)
        ->where('tasks.0.eta.minutes', 30)
        ->where('tasks.0.eta.label', '≈ 30 min · 12.3 km')
        ->where('tasks.0.eta.arrival', null)
        ->where('tasks.0.eta.source', 'route'));

    // Started at 09:00 Manila: about 09:30.
    $task = DeliveryTask::sole();
    $this->actingAs($this->rider)->post("/rider/tasks/{$task->id}/start")->assertSessionHas('success');
    $this->actingAs($this->rider)->get('/rider/tasks')->assertInertia(fn (AssertableInertia $page) => $page
        ->where('tasks.0.eta.arrival', '9:30 AM'));

    // The route is asked for once.
    Http::assertSentCount(1);
});

it('falls back to a straight-line guess when the router cannot be reached', function () {
    config(['services.store.lat' => 15.3487, 'services.store.lng' => 121.0469, 'services.router.enabled' => true]);
    $this->request->update(['delivery_lat' => 15.3600, 'delivery_lng' => 121.0800]);
    Http::fake(['router.project-osrm.org/*' => Http::response([], 500), '*' => Http::response([], 200)]);
    assignRider()->assertSessionHas('success');

    $this->actingAs($this->rider)->get('/rider/tasks')->assertInertia(fn (AssertableInertia $page) => $page
        ->where('tasks.0.eta.source', 'estimate')
        ->where('tasks.0.eta.km', 5.1));
});

it('shows no drive estimate for an address that is not on the map', function () {
    config(['services.store.lat' => 15.3487, 'services.store.lng' => 121.0469]);
    assignRider()->assertSessionHas('success');

    $this->actingAs($this->rider)->get('/rider/tasks')->assertInertia(fn (AssertableInertia $page) => $page
        ->where('tasks.0.eta', null));
});

it('gives the rental page what Status & Actions needs for the next step', function () {
    $this->request->update(['status' => 'approved']);
    assignRider()->assertSessionHasNoErrors();

    $this->actingAs($this->admin)->get('/rentals/' . $this->request->id)
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->component('rentals/show')
            ->where('rentalRequest.status', 'preparing')
            ->where('rentalRequest.delivery_tasks.0.rider.name', 'Daniel Reyes')
            ->where('riders.0.id', $this->rider->id)
            ->where('riders.0.id_verified', true)
            ->has('today'));
});
