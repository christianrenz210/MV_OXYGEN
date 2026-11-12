<?php

use App\Models\Customer;
use App\Models\Rental;
use App\Models\RentalRequest;
use App\Models\User;
use App\Services\DeliveryDispatch;
use Inertia\Testing\AssertableInertia;

beforeEach(function () {
    $this->travelTo('2026-10-23 02:00:00');
    $this->customer = Customer::create(['name' => 'Diego Santos', 'contact_number' => '+639171234567',
        'address' => '12 Rizal St, Bago', 'status' => 'active', 'join_date' => now()]);
    $this->user = User::factory()->create(['role' => 'user', 'name' => 'Diego Santos', 'phone' => '+639171234567', 'customer_id' => $this->customer->id]);
    $this->tanks = cylinders('Medical Oxygen Medium', 2, 'rented', 999);
    $this->tanks->first()->type->update(['content_price' => 625.50, 'deposit_price' => 4800]);
    $this->original = RentalRequest::create(['customer_id' => $this->customer->id, 'tank_type' => 'Medical Oxygen Medium',
        'tank_size' => '20 L', 'quantity' => 2, 'status' => 'delivered', 'assigned_tank_id' => $this->tanks->first()->tank_id,
        'contact_number' => '+639171234567', 'address' => 'Original delivery address', 'fulfillment_method' => 'delivery',
        'start_date' => '2026-10-20', 'end_date' => '2026-10-30']);
    $this->original->tanks()->attach($this->tanks->pluck('id'));
    $this->rental = Rental::create(['customer_id' => $this->customer->id, 'rental_request_id' => $this->original->id,
        'tank_id' => $this->tanks->first()->tank_id, 'status' => 'active', 'start_date' => '2026-10-20', 'end_date' => '2026-10-30']);
});

function refillPayload(array $overrides = []): array
{
    return array_merge(['rental_id' => test()->rental->id, 'tank_id' => test()->tanks->last()->id,
        'request_type' => 'refill', 'fulfillment_method' => 'delivery', 'recipient_name' => 'Diego Santos',
        'contact_number' => '+639171234567', 'purpose' => 'Medical Use', 'payment_method' => 'cash',
        'amount_paid' => 625.50, 'cash_amount' => 700, 'terms_accepted' => true], $overrides);
}

it('lists only the customer active cylinders including all tanks on a rental', function () {
    $this->actingAs($this->user)->get('/user/refills')->assertInertia(fn (AssertableInertia $page) => $page
        ->component('user/refills/index')->has('activeTanks', 2)
        ->where('activeTanks.1.tank_id', $this->tanks->last()->id)
        ->where('activeTanks.0.content_price', 625.5)->where('activeTanks.0.deposit_price', 4800));
    $this->original->update(['status' => 'completed']);
    $this->actingAs($this->user)->get('/user/refills')->assertInertia(fn (AssertableInertia $page) => $page->has('activeTanks', 0));
});

it('saves content-only refill pricing and immutable rental links, ignoring spoofed fields', function (string $method) {
    $this->actingAs($this->user)->post('/user/refills', refillPayload(['fulfillment_method' => $method,
        'customer_id' => 999, 'tank_type' => 'Forged type', 'security_deposit' => 10000, 'estimated_total' => 1,
        'payment_type' => 'deposit', 'quantity' => 100, 'address' => 'Forged destination',
        'start_date' => 'invalid', 'end_date' => 'invalid']))->assertSessionHasNoErrors()->assertSessionHas('success');
    $order = RentalRequest::latest('id')->first();
    expect($order->source_rental_id)->toBe($this->rental->id)
        ->and($order->customer_id)->toBe($this->customer->id)
        ->and($order->assigned_tank_id)->toBe($this->tanks->last()->tank_id)
        ->and($order->tanks()->pluck('tanks.id')->all())->toBe([$this->tanks->last()->id])
        ->and((float) $order->rental_charge)->toBe(625.5)
        ->and((float) $order->security_deposit)->toBe(0.0)
        ->and((float) $order->estimated_total)->toBe(625.5)
        ->and((float) $order->amount_paid)->toBe(625.5)
        ->and($order->payment_type)->toBe('full')->and($order->quantity)->toBe(1)
        ->and($order->start_date)->toBeNull()->and($order->end_date)->toBeNull()
        ->and($order->address)->toBe($method === 'delivery' ? 'Original delivery address' : 'Pickup at Store');
})->with(['delivery', 'pickup']);

it('only takes refills: a new rental is requested from Request a Rental', function () {
    $this->actingAs($this->user)->post('/user/refills', refillPayload(['request_type' => 'rental',
        'start_date' => '2026-10-23', 'end_date' => '2026-11-23', 'address' => 'New delivery address',
        'amount_paid' => 5425.50, 'cash_amount' => 5500]))->assertSessionHasErrors('request_type');
    expect(RentalRequest::count())->toBe(1);
});

it('opens a receipt on tracking immediately after a refill is submitted', function () {
    $response = $this->actingAs($this->user)->post('/user/refills', refillPayload())->assertSessionHasNoErrors();
    $order = RentalRequest::latest('id')->first();
    $response->assertRedirect("/user/rentals/{$order->id}/track")->assertSessionHas('new_request_id', $order->id);
    $this->get("/user/rentals/{$order->id}/track")->assertInertia(fn (AssertableInertia $page) => $page
        ->where('flash.new_request_id', $order->id)
        ->where('rental.receipt.title', 'Request Receipt')
        ->where('rental.receipt.total', 625.5)
        ->where('rental.receipt.payment_due', 625.5)
        ->where('rental.receipt.paid', 0)
        ->where('rental.receipt.tanks.0.tank_id', $this->tanks->last()->tank_id)
        ->where('rental.receipt.due', null));
    expect($order->rental)->toBeNull();
});

it('refuses someone else rental or a cylinder outside the selected rental', function () {
    $other = User::factory()->create(['role' => 'user', 'customer_id' => Customer::create([
        'name' => 'Other Customer', 'contact_number' => '+639181234567', 'address' => 'Other address', 'status' => 'active', 'join_date' => now(),
    ])->id]);
    $this->actingAs($other)->get('/user/refills')->assertInertia(fn (AssertableInertia $page) => $page->has('activeTanks', 0));
    $this->actingAs($other)->post('/user/refills', refillPayload())->assertSessionHasErrors('tank_id');
    $foreignTank = cylinders('Argon', 1, 'rented')->first();
    $this->actingAs($this->user)->post('/user/refills', refillPayload(['tank_id' => $foreignTank->id]))->assertSessionHasErrors('tank_id');
    expect(RentalRequest::count())->toBe(1);
});

it('does not match a different account by name alone', function () {
    $impostor = User::factory()->create(['role' => 'user', 'name' => 'Diego Santos', 'phone' => '+639189999999']);
    $this->actingAs($impostor)->get('/user/refills')->assertInertia(fn (AssertableInertia $page) => $page->has('activeTanks', 0));
    $this->actingAs($impostor)->post('/user/refills', refillPayload())->assertForbidden();
});

it('rechecks active status at submission', function () {
    $this->rental->update(['return_date' => now()]);
    $this->actingAs($this->user)->post('/user/refills', refillPayload())->assertSessionHasErrors('tank_id');
    expect(RentalRequest::count())->toBe(1);
});

it('validates payment', function () {
    $this->actingAs($this->user)->post('/user/refills', refillPayload(['amount_paid' => 1]))->assertSessionHasErrors('amount_paid');
    $this->actingAs($this->user)->post('/user/refills', refillPayload(['cash_amount' => 1]))->assertSessionHasErrors('cash_amount');
    $this->tanks->first()->type->update(['content_price' => 700]);
    $this->actingAs($this->user)->post('/user/refills', refillPayload())->assertSessionHasErrors('amount_paid');
    expect(RentalRequest::count())->toBe(1);
});

it('uses the saved profile address when the original rental was picked up', function () {
    $this->original->update(['address' => 'Pickup at Store']);
    $this->actingAs($this->user)->post('/user/refills', refillPayload())->assertSessionHasNoErrors();
    expect(RentalRequest::latest('id')->first()->address)->toBe('12 Rizal St, Bago');
});

it('rejects Deliver without a saved destination while still allowing Pickup', function () {
    $this->original->update(['address' => 'Pickup at Store']);
    $this->customer->update(['address' => 'Pickup']);
    $this->actingAs($this->user)->post('/user/refills', refillPayload())->assertSessionHasErrors('fulfillment_method');
    $this->actingAs($this->user)->post('/user/refills', refillPayload(['fulfillment_method' => 'pickup']))->assertSessionHasNoErrors();
});

it('prevents duplicate pending submissions and legacy edits', function () {
    $this->actingAs($this->user)->post('/user/refills', refillPayload())->assertSessionHasNoErrors();
    $order = RentalRequest::latest('id')->first();
    $this->actingAs($this->user)->post('/user/refills', refillPayload())->assertSessionHasErrors('tank_id');
    $this->actingAs($this->user)->put('/user/rentals/'.$order->id, ['tank_type' => 'Argon'])->assertRedirect('/user/refills');
    expect($order->fresh()->tank_type)->toBe('Medical Oxygen Medium')->and(RentalRequest::count())->toBe(2);
});

it('approves and fulfils the exact rented tank without reserving another or closing the source', function () {
    $this->actingAs($this->user)->post('/user/refills', refillPayload(['fulfillment_method' => 'pickup']))->assertSessionHasNoErrors();
    $order = RentalRequest::latest('id')->first();
    $staff = User::factory()->create(['role' => 'admin']);
    $this->actingAs($staff)->post('/rentals/'.$order->id.'/approve')->assertSessionHasNoErrors()->assertSessionHas('success');
    expect($order->fresh()->status)->toBe('approved')->and(Rental::count())->toBe(1);
    app(DeliveryDispatch::class)->releaseAtStore($order->fresh(), $staff, 'Diego Santos');
    expect($order->fresh()->status)->toBe('completed')
        ->and($this->rental->fresh()->status)->toBe('active')
        ->and($this->tanks->last()->fresh()->status)->toBe('rented')
        ->and($this->tanks->last()->refills()->count())->toBe(1)
        ->and($this->tanks->first()->refills()->count())->toBe(0);
});

it('requires authentication', function () {
    $this->get('/user/refills')->assertRedirect('/login');
    $this->post('/user/refills', refillPayload())->assertRedirect('/login');
});

it('takes a cash refill without a cash amount', function () {
    $payload = refillPayload();
    unset($payload['cash_amount']);
    $this->actingAs($this->user)->post('/user/refills', $payload)->assertSessionHasNoErrors();
    expect(RentalRequest::latest('id')->first()->cash_amount)->toBeNull();
});

it('lists the refills on the rental detail pages for the customer and staff', function () {
    $this->actingAs($this->user)->post('/user/refills', refillPayload(['fulfillment_method' => 'pickup']))->assertSessionHasNoErrors();
    $order = RentalRequest::latest('id')->first();
    $staff = User::factory()->create(['role' => 'admin']);
    $this->actingAs($staff)->post('/rentals/'.$order->id.'/approve')->assertSessionHasNoErrors();
    app(DeliveryDispatch::class)->releaseAtStore($order->fresh(), $staff, 'Diego Santos');

    $this->actingAs($this->user)->get('/user/rentals/'.$this->original->id)->assertInertia(fn (AssertableInertia $page) => $page
        ->has('refills', 1)
        ->where('refills.0.id', $order->id)
        ->where('refills.0.tank_id', $this->tanks->last()->tank_id)
        ->where('refills.0.status', 'completed')
        ->where('refills.0.total', 625.5)
        ->whereNot('refills.0.refilled_at', null));

    $this->actingAs($staff)->get('/rentals/'.$this->original->id)->assertInertia(fn (AssertableInertia $page) => $page
        ->has('refills', 1)->where('refills.0.id', $order->id));

    // The refill's own page has no history of its own.
    $this->actingAs($this->user)->get('/user/rentals/'.$order->id)->assertInertia(fn (AssertableInertia $page) => $page->has('refills', 0));
});
