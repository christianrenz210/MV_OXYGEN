<?php

/*
|--------------------------------------------------------------------------
| Test Case
|--------------------------------------------------------------------------
|
| The closure you provide to your test functions is always bound to a specific PHPUnit test
| case class. By default, that class is "PHPUnit\Framework\TestCase". Of course, you may
| need to change it using the "pest()" function to bind a different classes or traits.
|
*/

pest()->extend(Tests\TestCase::class)
    ->use(Illuminate\Foundation\Testing\RefreshDatabase::class)
    ->in('Feature');

/*
|--------------------------------------------------------------------------
| Expectations
|--------------------------------------------------------------------------
|
| When you're writing tests, you often need to check that values meet certain conditions. The
| "expect()" function gives you access to a set of "expectations" methods that you can use
| to assert different things. Of course, you may extend the Expectation API at any time.
|
*/

expect()->extend('toBeOne', function () {
    return $this->toBe(1);
});

/*
|--------------------------------------------------------------------------
| Functions
|--------------------------------------------------------------------------
|
| While Pest is very powerful out-of-the-box, you may have some testing code specific to your
| project that you don't want to repeat in every file. Here you can also expose helpers as
| global functions to help you to reduce the number of lines of code in your test files.
|
*/

function something()
{
    // ..
}

/** The attacker's answer: a copy of Vercel's "deployment paused" error, page or text (App\Support\PausedDecoy). */
\Illuminate\Testing\TestResponse::macro('assertFakePaused', function () {
    /** @var \Illuminate\Testing\TestResponse $this */
    return $this->assertStatus(503)
        ->assertHeader('X-Vercel-Error', 'DEPLOYMENT_PAUSED')
        ->assertSee('DEPLOYMENT_PAUSED', false);
});

/*
|--------------------------------------------------------------------------
| Fleet helper
|--------------------------------------------------------------------------
|
| Tanks are one row per physical cylinder. Tests used to create a single row
| with a `quantity`, which no longer exists; this creates that many cylinders
| instead. The type is created even for zero, so an out-of-stock type still
| shows up as one.
|
*/

function cylinders(string $type, int $count, string $status = 'available', float $rate = 100, ?string $size = 'standard'): \Illuminate\Support\Collection
{
    $tankType = \App\Models\TankType::firstOrCreate(['name' => $type], ['rental_rate' => $rate]);

    return collect(range(1, $count))
        ->filter(fn () => $count > 0)
        ->map(fn () => \App\Models\Tank::create([
            'tank_type' => $tankType->name,
            'tank_type_id' => $tankType->id,
            'size' => $size,
            'status' => $status,
        ]))
        ->values();
}
