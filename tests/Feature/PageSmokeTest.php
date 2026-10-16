<?php

use App\Models\Customer;
use App\Models\RentalRequest;
use App\Models\User;
use App\Services\TankInventory;

/**
 * Every page opens, for every role, against the physical-cylinder schema.
 *
 * Moving tanks to one row per cylinder dropped tanks.quantity, price,
 * last_refilled and image. The customer dashboard still queried
 * tanks.quantity and went live that way — no test had ever opened it. This
 * opens each page with real data behind it, so a query left on a dropped
 * column fails here instead of on the site.
 */

beforeEach(function () {
    cylinders('Acetylene', 6, 'available', 1100);
    cylinders('Argon Big', 2, 'available', 2200);

    $this->customerUser = User::factory()->create(['role' => 'user', 'name' => 'Mario Cruz']);
    $this->customer = Customer::create([
        'first_name' => 'Mario', 'last_name' => 'Cruz', 'email' => $this->customerUser->email,
        'contact_number' => '+639171234567', 'municipality' => 'Gapan',
        'status' => 'active', 'total_rentals' => 0, 'join_date' => now(),
    ]);

    // One request at each stage a page might show.
    $inventory = app(TankInventory::class);
    $this->requests = collect(['pending', 'approved', 'delivered', 'completed'])->map(function ($status) use ($inventory) {
        $request = RentalRequest::create([
            'customer_id' => $this->customer->id,
            'tank_type' => 'Acetylene', 'quantity' => 1,
            'contact_number' => '+639171234567', 'address' => '12 Tinio St',
            'purpose' => 'Welding', 'status' => 'pending',
            'start_date' => now(), 'end_date' => now()->addDays(7),
        ]);
        if ($status !== 'pending') {
            $inventory->reserve($request, 1);
            if ($status !== 'approved') {
                $inventory->markRented($request);
            }
            if ($status === 'completed') {
                $inventory->release($request);
            }
            $request->update(['status' => $status]);
        }

        return $request;
    });

    [$tank] = cylinders('Acetylene', 1)->all();
    $inventory->sendToMaintenance($tank, 'Fair', 'Leaking valve');
});

function opensCleanly(User $user, array $uris): void
{
    foreach ($uris as $uri) {
        $status = test()->actingAs($user)->get($uri)->getStatusCode();
        expect($status)->toBeLessThan(500, "{$uri} returned {$status} for a {$user->role}");
    }
}

it('opens every admin page', function () {
    $admin = User::factory()->create(['role' => 'admin']);
    $id = $this->requests->first()->id;

    opensCleanly($admin, [
        '/', '/dashboard', '/inventory', '/inventory?status=maintenance', '/rentals', "/rentals/{$id}",
        '/customer', '/suppliers', '/suppliers/create', '/purchase-order', '/purchase-requests',
        '/admin/supplier-orders', '/reports', '/activity-logs', '/users', '/notifications',
        '/search?query=ACE', '/admin/settings',
    ]);
});

it('opens every customer page', function () {
    $pending = $this->requests->first()->id;
    $approved = $this->requests[1]->id;

    opensCleanly($this->customerUser, [
        '/user/dashboard', '/user/rentals', '/user/rentals/create', '/user/history', '/user/settings',
        "/user/rentals/{$pending}", "/user/rentals/{$pending}/edit", "/user/rentals/{$approved}",
        "/user/rentals/{$approved}/track",
    ]);
});

it('opens the cashier, rider and supplier pages', function () {
    opensCleanly(User::factory()->create(['role' => 'cashier']), ['/cashier', '/cashier/end-shift', '/dashboard']);
    opensCleanly(User::factory()->create(['role' => 'rider']), ['/rider/dashboard']);
    opensCleanly(User::factory()->create(['role' => 'supplier']), ['/supplier/dashboard', '/supplier/orders', '/supplier/products']);
});

it('opens the public pages', function () {
    foreach (['/', '/faq', '/contact', '/terms', '/privacy', '/track'] as $uri) {
        expect($this->get($uri)->getStatusCode())->toBeLessThan(500, $uri);
    }
});

/**
 * Paying the remaining balance flashes the transaction id, and the rental
 * page shows its receipt only when the id arrives. It was flashed but never
 * shared with the page, so the receipt never appeared.
 */
it('hands the payment transaction id to the page for its receipt', function () {
    $this->actingAs($this->customerUser)
        ->withSession(['transaction_id' => 'TXN-20261016-0001'])
        ->get('/user/rentals/' . $this->requests->first()->id)
        ->assertInertia(fn ($page) => $page->where('flash.transaction_id', 'TXN-20261016-0001'));
});
