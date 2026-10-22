<?php

/**
 * The service is described as Oxygen Tank, and that is deliberate.
 *
 * The panelists asked: if the business is oxygen-only, drop Acetylene; if it
 * rents several gas types, rename everything to Gas Cylinder Rental. The
 * business trades as MV OXYGEN TRADING and its own signage leads with Medical
 * Oxygen and Industrial Oxygen, with acetylene, CO2 for airgun refill,
 * regulators and pellets as secondary lines. The oxygen-led wording is how the
 * business presents itself publicly, so it is kept — and the other gases stay
 * available, listed in the FAQ, and properly labelled in inventory.
 *
 * These assert against the component sources rather than rendered output: the
 * pages are an Inertia SPA, so the server returns a shell and the copy lives
 * in the bundle.
 */

function source(string $relative): string
{
    $path = base_path($relative);
    expect(file_exists($path))->toBeTrue("missing file: {$relative}");

    return file_get_contents($path);
}

it('describes the service as oxygen-led', function () {
    // The customer pays a refundable deposit for a tank rather than renting
    // it, so the home page hero leaves "Rental" out but still leads with Oxygen.
    expect(source('resources/js/pages/welcome.tsx'))
        ->toContain('Oxygen Tank Services')
        ->toContain('Pay a refundable deposit')
        ->not->toContain('Oxygen Tank Rental Services');

    expect(source('resources/js/components/site-footer.tsx'))
        ->toContain('Oxygen Tank Rental Management System');
});

it('uses the registration subtitle the panelists specified', function () {
    // Page 1 of the revision document gives this wording verbatim, and
    // section A item 2 is ticked against it.
    expect(source('resources/js/pages/auth/register.tsx'))
        ->toContain('Create an account to request and track oxygen tank rentals.');
});

it('still tells customers about the other gases', function () {
    // Oxygen-led branding must not harden into an oxygen-only claim: the
    // business genuinely sells acetylene and argon, and the FAQ is where a
    // customer finds that out.
    expect(source('resources/js/pages/faq.tsx'))
        ->toContain('acetylene')
        ->toContain('argon');
});

it('keeps the company name wherever it appears', function () {
    foreach ([
        'resources/js/pages/welcome.tsx',
        'resources/js/pages/contact.tsx',
        'resources/js/components/site-footer.tsx',
        'resources/views/emails/rental-approved.blade.php',
    ] as $file) {
        expect(str_contains(source($file), 'MV Oxygen Trading'))
            ->toBeTrue("brand missing from {$file}");
    }
});

it('labels a cylinder correctly for every gas the business carries', function () {
    // Prefixes identify a physical cylinder. Oxygen-led wording must not stop
    // the system labelling an acetylene or argon cylinder properly.
    $expected = [
        'Medical Oxygen Big' => 'OXY-',
        'Industrial Oxygen' => 'OXY-',
        'Acetylene' => 'ACE-',
        'Argon Big' => 'ARG-',
        'Nitro' => 'NIT-',
        'Flask Type Small' => 'FLS-',
    ];

    foreach ($expected as $type => $prefix) {
        expect(\App\Models\Tank::create([
            'tank_type' => $type, 'quantity' => 1, 'price' => 100, 'status' => 'available',
        ])->tank_id)->toStartWith($prefix);
    }
});

it('tells the customer their rental was approved', function () {
    expect(source('app/Mail/RentalApprovedMail.php'))
        ->toContain('Oxygen Tank Rental Request Has Been Approved');

    expect(source('resources/views/emails/rental-approved.blade.php'))
        ->toContain('oxygen tank rental request has been approved');
});
