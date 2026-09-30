<?php

use App\Models\User;
use App\Services\ServerErrorPage;
use Illuminate\Http\Request;
use Illuminate\Log\Events\MessageLogged;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Route;
use Inertia\Testing\AssertableInertia;

/**
 * A server error shows a "Something went wrong" modal and then sends the
 * visitor to their dashboard (signed in) or the home page (signed out),
 * locally and on Vercel — never Laravel's raw error page.
 */

beforeEach(function () {
    config(['app.debug' => false]);

    Route::middleware('web')->group(function () {
        Route::get('/__boom', fn () => throw new RuntimeException('secret SQL: select * from users'));
        Route::post('/__boom', fn () => throw new RuntimeException('secret SQL: select * from users'));
        Route::get('/__down', fn () => abort(503));
        Route::get('/__missing', fn () => abort(404));
        Route::get('/__forbidden', fn () => abort(403));
    });
});

function inertiaHeaders(): array
{
    return ['X-Inertia' => 'true', 'X-Requested-With' => 'XMLHttpRequest', 'Accept' => 'text/html, application/xhtml+xml'];
}

it('shows the modal page with a reference instead of the raw error', function () {
    $response = $this->get('/__boom');

    $response->assertStatus(500)
        ->assertSee('Something went wrong on our side')
        ->assertSee($response->headers->get('X-Error-Reference'))
        ->assertDontSee('secret SQL')
        ->assertDontSee('Show details');

    expect($response->headers->get('X-Error-Reference'))->toMatch('/^ERR-[A-Z0-9]{6}$/');
});

it('sends a signed-in user to their own dashboard', function (string $role, string $routeName) {
    $user = User::factory()->create(['role' => $role]);

    $this->actingAs($user)->get('/__boom')
        ->assertHeader('X-Error-Redirect', route($routeName))
        ->assertSee('Go to Dashboard now');
})->with([
    'admin' => ['admin', 'dashboard'],
    'customer' => ['user', 'user.dashboard'],
    'cashier' => ['cashier', 'cashier.index'],
    'rider' => ['rider', 'rider.dashboard'],
]);

it('sends a visitor who is not signed in to the home page', function () {
    $this->get('/__boom')
        ->assertHeader('X-Error-Redirect', route('home'))
        ->assertSee('Go to Home now');
});

it('covers 503 too, and leaves 404 and 403 alone', function () {
    $this->get('/__down')->assertStatus(503)->assertSee('Something went wrong on our side');

    foreach (['/__missing', '/__forbidden'] as $url) {
        $response = $this->get($url);
        expect($response->headers->has('X-Error-Reference'))->toBeFalse();
        $response->assertDontSee('Something went wrong on our side');
    }
});

it('never redirects to the page that failed', function () {
    $admin = User::factory()->create(['role' => 'admin']);
    $this->actingAs($admin);

    // The dashboard itself failed: home instead.
    $dashboard = Request::create('/dashboard');
    $dashboard->setUserResolver(fn () => $admin);
    expect(ServerErrorPage::target($dashboard))->toBe(route('home'));

    // The home page failed: no automatic redirect at all.
    expect(ServerErrorPage::target(Request::create('/')))->toBeNull();
});

it('gives a click inside the app the headers the modal reads', function () {
    $this->actingAs(User::factory()->create(['role' => 'admin']));

    $this->post('/__boom', [], inertiaHeaders())
        ->assertStatus(500)
        ->assertHeader('X-Error-Redirect', route('dashboard'))
        ->assertHeader('X-Error-Reference')
        ->assertHeaderMissing('X-Error-Details')
        ->assertDontSee('secret SQL');
});

it('keeps the full error behind "Show details" locally', function () {
    config(['app.debug' => true]);

    // A refresh: the modal page with the details folded away.
    $this->get('/__boom')->assertSee('Show details (local only)')->assertSee('secret SQL');

    // A click: Laravel's own error page stays in the body for the modal to open.
    $this->post('/__boom', [], inertiaHeaders())
        ->assertHeader('X-Error-Details', '1')
        ->assertDontSee('id="error-title"', false);
});

it('leaves JSON callers their JSON', function () {
    $this->getJson('/__boom')
        ->assertStatus(500)
        ->assertJsonStructure(['message'])
        ->assertHeader('X-Error-Reference');
});

it('writes the same reference to the log', function () {
    $logged = [];
    Log::listen(function (MessageLogged $event) use (&$logged) {
        $logged[] = $event->context['error_reference'] ?? null;
    });

    $reference = $this->get('/__boom')->headers->get('X-Error-Reference');

    expect($logged)->toContain($reference);
});

it('shares where to go with every page', function () {
    $this->get('/')->assertInertia(fn (AssertableInertia $page) => $page
        ->where('serverError.dashboard', null)
        ->where('serverError.home', route('home'))
    );

    $this->actingAs(User::factory()->create(['role' => 'cashier']))
        ->get('/cashier')->assertInertia(fn (AssertableInertia $page) => $page
            ->where('serverError.dashboard', route('cashier.index'))
        );
});
