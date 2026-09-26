<?php

use App\Models\Tank;
use Inertia\Testing\AssertableInertia;

/**
 * The public tank cards showed a grey outline instead of a cylinder.
 *
 * Two separate causes, both covered here. Argon had no uploaded photo at all.
 * Acetylene had one — tanks.image pointed at
 * storage/tank-images/1779078349_0_OIP.jpg — but that file does not exist, so
 * the card requested it, got a 404 and fell through to the outline. Vercel's
 * filesystem is read-only outside /tmp, so uploads never survive there and
 * this will keep happening.
 *
 * Catalogue artwork now stands behind both cases.
 */

it('sends catalogue artwork for every tank on the landing page', function () {
    Tank::create([
        'tank_type' => 'Acetylene', 'quantity' => 12, 'price' => 1100,
        'status' => 'available',
    ]);
    Tank::create([
        'tank_type' => 'Argon Big', 'quantity' => 5, 'price' => 2200,
        'status' => 'available',
    ]);

    $this->get('/')->assertInertia(fn (AssertableInertia $page) => $page
        ->where('tanks.0.tank_type', 'Acetylene')
        ->where('tanks.0.artwork_url', '/images/tanks/acetylene.png')
        ->where('tanks.1.tank_type', 'Argon Big')
        ->where('tanks.1.artwork_url', '/images/tanks/argon.png')
    );
});

it('still sends artwork when the uploaded photo is missing', function () {
    // The real row: an image path whose file was never persisted.
    Tank::create([
        'tank_type' => 'Acetylene', 'quantity' => 12, 'price' => 1100,
        'status' => 'available',
        'image' => '/storage/tank-images/1779078349_0_OIP.jpg',
    ]);

    $this->get('/')->assertInertia(fn (AssertableInertia $page) => $page
        // The broken upload is still sent — the card tries it first — but the
        // drawing travels with it so there is something to fall back to.
        ->where('tanks.0.image', '/storage/tank-images/1779078349_0_OIP.jpg')
        ->where('tanks.0.artwork_url', '/images/tanks/acetylene.png')
    );
});

/**
 * The fallback itself lives in the component. Inertia returns a shell rather
 * than rendered HTML, so this asserts against the source: the card must prefer
 * the upload, then the catalogue drawing, and only then the grey outline.
 */
it('wires the fallback through the tank art component', function () {
    $component = file_get_contents(resource_path('js/components/tank-art.tsx'));

    expect(str_contains($component, 'fallbackSrc'))->toBeTrue('TankArt takes no fallback');
    expect(str_contains($component, '(!failed && src) || fallbackSrc'))
        ->toBeTrue('the upload must be preferred, with the drawing behind it');

    foreach (['pages/welcome.tsx', 'components/all-tanks-modal.tsx'] as $file) {
        $source = file_get_contents(resource_path("js/{$file}"));
        expect(str_contains($source, 'fallbackSrc={tank.artwork_url}'))
            ->toBeTrue("{$file} does not pass the catalogue drawing");
    }
});
