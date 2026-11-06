<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Tank Sizes / Capacity
    |--------------------------------------------------------------------------
    |
    | A tank's size is part of its type's name: Argon Small and Argon Big are
    | two tank types, each with its own price and stock. Request a Rental
    | shows them as one "Argon" card with a Size dropdown (Small / Big).
    | 'words' are the size words read off the end of a name; the name itself
    | is never changed, so "Medical Oxygen Medium" still reads "Medium".
    |
    | After the size, the customer picks how much it is filled with: up to
    | the size's own capacity, and a bigger size also offers the smaller
    | sizes' amounts (Standard/Medium: 10,000 L or 20,000 L; Small: 10,000 L
    | only). App\Support\TankSize reads this list.
    |
    | Small = 10,000 L and Standard = 20,000 L as the team agreed. BIG IS STILL
    | A PLACEHOLDER: replace its litres with the real figure.
    |
    */

    'sizes' => [
        'small' => ['label' => 'Small', 'litres' => 10000, 'words' => ['small']],
        'standard' => ['label' => 'Standard', 'litres' => 20000, 'words' => ['standard', 'std', 'medium']],
        'big' => ['label' => 'Big', 'litres' => 30000, 'words' => ['big']],
    ],

    /*
    |--------------------------------------------------------------------------
    | Low Stock Threshold
    |--------------------------------------------------------------------------
    |
    | A tank type is "low stock" at or below this many cylinders. One number
    | for the whole app: the public availability badges, the inventory alert,
    | the cashier dashboard and the reports all read it, so the customer and
    | the admin can never be told different things about the same tank.
    |
    */

    'low_stock_threshold' => 10,

    /*
    |--------------------------------------------------------------------------
    | Stock Movement
    |--------------------------------------------------------------------------
    |
    | The Inventory labels, counted over the last 'movement_days'. Fast Moving
    | is at least 'fast_moving_min' cylinders rented in that time; Non-Moving
    | is in stock with none rented; Most Rented is the highest count.
    |
    */

    'movement_days' => 30,
    'fast_moving_min' => 10,

    /*
    |--------------------------------------------------------------------------
    | Minimum Security Deposit
    |--------------------------------------------------------------------------
    |
    | A tank is not released until at least this much deposit has been taken.
    | The rentals list already flagged anything under ₱1,000 as "below
    | minimum" without stopping it; this is the number that flag was written
    | against, now enforced at dispatch as well as displayed.
    |
    | Set to 0 to release without requiring a deposit.
    |
    */

    'minimum_deposit' => 1000,

    // Owner's Deposit | Contract prices per cylinder, used by Request a Rental.
    'deposit_contract_rates' => [
        ['tank_type' => 'MO2 (Medical Oxygen Big)', 'deposit' => 7000, 'contract' => 600],
        ['tank_type' => 'Flask Type Standard', 'deposit' => 3500, 'contract' => 400],
        ['tank_type' => 'MO2 Medium', 'deposit' => 5000, 'contract' => 500],
        ['tank_type' => 'Flask Type Small', 'deposit' => 3000, 'contract' => 350],
        ['tank_type' => 'IO2 (Industrial Oxygen)', 'deposit' => 7000, 'contract' => 570],
        ['tank_type' => 'Acetylene', 'deposit' => 7000, 'contract' => 1700],
        ['tank_type' => 'Argon Big', 'deposit' => 7000, 'contract' => 2000],
        ['tank_type' => 'Argon Small', 'deposit' => 4000, 'contract' => 1100],
        ['tank_type' => 'Nitro Big (Nitrogen)', 'deposit' => 7000, 'contract' => 900],
        ['tank_type' => 'Nitro Small (Nitrogen)', 'deposit' => 4000, 'contract' => 700],
    ],

    'rental_price_aliases' => [
        'medical oxygen big' => 'MO2 (Medical Oxygen Big)',
        'mo2' => 'MO2 (Medical Oxygen Big)',
        'mo2 big' => 'MO2 (Medical Oxygen Big)',
        'medical oxygen medium' => 'MO2 Medium',
        'medical oxygen meduim' => 'MO2 Medium',
        'industrial oxygen' => 'IO2 (Industrial Oxygen)',
        'io2' => 'IO2 (Industrial Oxygen)',
        'nitro' => 'Nitro Big (Nitrogen)',
        'nitro big' => 'Nitro Big (Nitrogen)',
        'nitrogen big' => 'Nitro Big (Nitrogen)',
        'nitro small' => 'Nitro Small (Nitrogen)',
        'nitrogen small' => 'Nitro Small (Nitrogen)',
    ],

    /*
    |--------------------------------------------------------------------------
    | Deposit Payment
    |--------------------------------------------------------------------------
    |
    | Listed tank types use deposit_contract_rates per cylinder. Types outside
    | that list retain the configurable ₱3,000–₱7,000 deposit for the request.
    | The deposit and the delivery fee are paid up front; the content charge
    | stays as the balance, paid later. Every full 30 days the tank is out,
    | ₱100 is taken from the deposit — counted from the day it was delivered
    | or released at the store. What is left comes back when the tank is
    | returned. Full Payment pays content, deposit and delivery fee at once.
    |
    */

    'deposit_plan' => [
        'minimum' => 3000,
        'maximum' => 7000,
        'deduction' => 100,
        'every_days' => 30,
    ],

    /*
    |--------------------------------------------------------------------------
    | VAT
    |--------------------------------------------------------------------------
    |
    | 12% VAT, added on top of the listed prices (they are VAT-exclusive), on
    | Request a Rental and at the counter. It is charged on the content and
    | the delivery fee. The refundable tank deposit is left out unless
    | on_deposit is turned on: check with the accountant before changing it.
    | Refill requests are not taxed yet. App\Services\Vat reads these.
    |
    */

    'vat' => [
        'rate' => (float) env('VAT_RATE', 0.12),
        'on_deposit' => (bool) env('VAT_ON_DEPOSIT', false),
    ],

    /*
    |--------------------------------------------------------------------------
    | Rental Rate Basis
    |--------------------------------------------------------------------------
    |
    | How many days one rental rate covers, shown as "₱1,100 / 7 days".
    |
    | NOT CONFIRMED BY THE OWNER. The figure is read off what the code already
    | does: a rental is charged a flat rate per cylinder
    | (RentalRequest::getBillingSummary) and defaults to seven days
    | (UserRentalController). The panelists' own cashier mockup shows the same.
    |
    | Note the gap this exposes: keeping a tank longer does not cost more. A
    | fourteen-day rental is charged exactly as a seven-day one. Changing this
    | number changes the label only — per-day billing would be separate work.
    |
    */

    'rate_basis_days' => 7,

    /*
    |--------------------------------------------------------------------------
    | Cancellation Reasons
    |--------------------------------------------------------------------------
    |
    | Offered when staff cancel a rental request. The dropdown and the
    | validation both read this list, so they cannot drift apart.
    |
    | Only a request still awaiting review can be cancelled. Once a tank has
    | been approved and released it is closed off through Return instead, so
    | every reason here describes something that happened before the cylinder
    | left the premises.
    |
    */

    'cancellation_reasons' => [
        'Customer changed their mind',
        'Customer unreachable',
        'Duplicate request',
        'Tank type unavailable',
        'Delivery area not serviceable',
        'Other',
    ],

    /*
    |--------------------------------------------------------------------------
    | Supplier Product Catalogue
    |--------------------------------------------------------------------------
    |
    | The shop's own price board, in board order. The supplier "Add Product"
    | dropdown, the name auto-fill and the cylinder artwork all read this list,
    | so a product cannot appear on one screen under a name or picture that
    | another screen disagrees with.
    |
    | The names are spelled exactly as Supplier::getFixedPrice() spells them
    | (`Argon Small`, not the board's shorthand `Argon sm`) so the catalogue
    | and the per-supplier price columns on the suppliers table line up. Those
    | columns were added in 2026_04_29_145529 and match this board item for
    | item — they are the pricing side of this same list, not dead code.
    |
    | Capacity is part of the name here: the business sells an "Argon Big", not
    | an argon in a 50 L. That is why there is no separate size field — 'scale'
    | carries it instead, as the drawn height relative to the largest cylinder,
    | since one drawing covers every variant of a gas.
    |
    | 'artwork' names a file in public/images/tanks (without .png), or null
    | where no drawing exists yet — the form shows a neutral placeholder and
    | the product still works. Medical and Industrial Oxygen deliberately share
    | one drawing: the cylinder is the same, only the grade of gas differs.
    |
    | An item with no size word in its name sits at full height, because the
    | business has not said it comes in more than one.
    |
    */

    // Photos supplied by the owner on 20 Oct 2026, one per board item. Each is
    // cropped to the cylinder, so 'scale' is its photographed height relative
    // to the tallest (Argon Big, 686 px) and keeps the sizes honest side by side.
    // 'rate' is the price on the owner's board: the rental rate a type starts
    // with when it first appears, e.g. when a Purchase Order brings in a gas
    // not yet in Inventory. Before, such a type started at ₱0 and showed to
    // customers as ₱0.00. Change a type's rate in Inventory afterwards.
    'catalogue' => [
        'Argon Small' => ['artwork' => 'argon-small', 'scale' => 0.59, 'rate' => 1100],
        'Argon Big' => ['artwork' => 'argon-big', 'scale' => 1.00, 'rate' => 2200],
        // Big and Small, as on the owner's Deposit / Content list. One drawing
        // for both until a photo of the small cylinder is supplied.
        'Nitro Big' => ['artwork' => 'nitrogen-cylinder', 'scale' => 1.00, 'rate' => 900],
        'Nitro Small' => ['artwork' => 'nitrogen-cylinder', 'scale' => 0.59, 'rate' => 700],
        'Medical Oxygen Big' => ['artwork' => 'medical-oxygen-big', 'scale' => 0.97, 'rate' => 550],
        'Medical Oxygen Medium' => ['artwork' => 'medical-oxygen-medium', 'scale' => 0.78, 'rate' => 500],
        'Flask Type Standard' => ['artwork' => 'flask-type-standard', 'scale' => 0.66, 'rate' => 350],
        'Flask Type Small' => ['artwork' => 'flask-type-small', 'scale' => 0.52, 'rate' => 300],
        'Industrial Oxygen' => ['artwork' => 'industrial-oxygen', 'scale' => 0.95, 'rate' => 550],
        'Acetylene' => ['artwork' => 'acetylene-cylinder', 'scale' => 0.87, 'rate' => 1700],
    ],

    /*
    |--------------------------------------------------------------------------
    | Artwork Keywords
    |--------------------------------------------------------------------------
    |
    | Physical cylinders in inventory predate the catalogue and carry free-text
    | types like "Argon Big", "Medical Oxygen Medium" and "Nitro", so an exact
    | catalogue lookup finds nothing for them. Matching on the gas word instead
    | means every existing tank still gets the right picture.
    |
    | Matched case-insensitively, in order, so put the specific before the
    | general. This mirrors how Tank::prefixFor already derives OXY/ACE/ARG
    | codes from the same strings.
    |
    */

    'artwork_keywords' => [
        // Board items first, each to its own photo.
        'argon small' => 'argon-small',
        'argon sm' => 'argon-small',
        'argon big' => 'argon-big',
        'medical oxygen big' => 'medical-oxygen-big',
        'medical oxygen med' => 'medical-oxygen-medium', // also catches "Meduim"
        'flask type standard' => 'flask-type-standard',
        'flask type small' => 'flask-type-small',
        'industrial oxygen' => 'industrial-oxygen',
        // Then the gas word, for anything else.
        'carbon dioxide' => 'carbon-dioxide',
        'co2' => 'carbon-dioxide',
        'acetylene' => 'acetylene-cylinder',
        'argon' => 'argon-big',
        'nitro' => 'nitrogen-cylinder',
        'hydrogen' => 'hydrogen',
        'oxygen' => 'industrial-oxygen',
    ],

    /*
    |--------------------------------------------------------------------------
    | Product Descriptions
    |--------------------------------------------------------------------------
    |
    | What the home page shows when a visitor opens a tank: what is inside the
    | cylinder and what it is for, so someone sent to buy one knows they have
    | the right tank before signing in. Matched like artwork_keywords — on the
    | type's name, case-insensitively, first match wins, specific before
    | general. A type with no match simply shows no description.
    |
    | Written from what each gas is generally used for. The owner should read
    | them over, above all the Flask Type entries.
    |
    */

    'descriptions' => [
        'medical oxygen' => [
            'contents' => 'Medical-grade oxygen (O2)',
            'description' => 'Breathable oxygen for patients who need oxygen therapy at home or in a clinic, as prescribed by a doctor. Used with an oxygen regulator and flowmeter.',
        ],
        'mo2' => [
            'contents' => 'Medical-grade oxygen (O2)',
            'description' => 'Breathable oxygen for patients who need oxygen therapy at home or in a clinic, as prescribed by a doctor. Used with an oxygen regulator and flowmeter.',
        ],
        'flask type' => [
            'contents' => 'Oxygen (O2), portable flask-type cylinder',
            'description' => 'A smaller, lighter oxygen cylinder that is easy to carry and store — handy for home use, travel or as a back-up supply.',
        ],
        'industrial oxygen' => [
            'contents' => 'Industrial-grade oxygen (O2)',
            'description' => 'Oxygen for welding, cutting and heating, usually paired with acetylene. Not for breathing or medical use.',
        ],
        'io2' => [
            'contents' => 'Industrial-grade oxygen (O2)',
            'description' => 'Oxygen for welding, cutting and heating, usually paired with acetylene. Not for breathing or medical use.',
        ],
        'acetylene' => [
            'contents' => 'Acetylene gas (C2H2)',
            'description' => 'Fuel gas for oxy-acetylene welding, cutting, brazing and heating. Used together with an industrial oxygen tank.',
        ],
        'argon' => [
            'contents' => 'Argon gas (Ar)',
            'description' => 'Inert shielding gas for MIG and TIG welding, especially stainless steel and aluminum. It keeps air away from the weld for a clean finish.',
        ],
        'nitro' => [
            'contents' => 'Nitrogen gas (N2)',
            'description' => 'Dry, inert gas for purging and pressure-testing aircon and refrigeration lines, inflating tires, and other industrial uses. Not for breathing.',
        ],
    ],

];
