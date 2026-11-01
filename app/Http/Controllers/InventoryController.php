<?php

namespace App\Http\Controllers;

use App\Models\StoredImage;
use App\Models\Maintenance;
use App\Models\Tank;
use App\Models\TankType;
use App\Services\TankInventory;
use App\Support\TankSize;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Inventory: tank types and the physical cylinders that belong to them.
 *
 * This page used to edit aggregate rows directly — quantity, status and last
 * refilled were all typed into one form. None of those can be set by hand any
 * more: quantity is counted, status moves only through rentals, maintenance
 * and retirement, and a refill is recorded as it happens. What is left to edit
 * is the type itself.
 */
class InventoryController extends Controller
{
    public function __construct(private TankInventory $inventory)
    {
    }

    public function index(): Response
    {
        $counts = $this->inventory->countsByType();
        $bySize = $this->inventory->availableBySize();

        $types = TankType::orderBy('name')
            ->with(['tanks' => fn ($q) => $q->orderBy('tank_id')])
            ->get()
            ->map(function (TankType $type) use ($counts, $bySize) {
                $c = $counts[$type->name] ?? [];

                return [
                    'id' => $type->id,
                    'name' => $type->name,
                    'rental_rate' => (float) $type->rental_rate,
                    'rate_label' => $type->rate_label,
                    'image_url' => $type->image_url,
                    'artwork_url' => $type->artwork_url,
                    'counts' => [
                        'available' => $c['available'] ?? 0,
                        'reserved' => $c['reserved'] ?? 0,
                        'rented' => $c['rented'] ?? 0,
                        'maintenance' => $c['maintenance'] ?? 0,
                        'retired' => $c['retired'] ?? 0,
                    ],
                    // On the shelf per size, and how many cylinders still need one set.
                    'available_by_size' => (object) ($bySize[$type->name] ?? []),
                    'unsized' => $type->tanks->where('status', '!=', Tank::STATUS_RETIRED)->whereNull('size')->count(),
                    'tanks' => $type->tanks->map(fn (Tank $tank) => [
                        'id' => $tank->id,
                        'tank_id' => $tank->tank_id,
                        'size' => $tank->size,
                        'status' => $tank->status,
                        'last_refilled_at' => $tank->last_refilled_at?->toDateString(),
                    ])->values(),
                ];
            });

        $maintenances = Maintenance::with('tank:id,tank_id')
            ->orderByRaw("status = 'done'")
            ->orderByDesc('created_at')
            ->limit(50)
            ->get()
            ->map(fn (Maintenance $m) => [
                'id' => $m->id,
                'tank_id' => $m->tank?->tank_id,
                'tank_type' => $m->tank_type,
                'condition' => $m->condition,
                'issue' => $m->issue,
                'status' => $m->status,
                'started_at' => $m->started_at?->toDateString(),
                'completed_at' => $m->completed_at?->toDateString(),
            ]);

        return Inertia::render('inventory/index', [
            'tankTypes' => $types,
            'maintenances' => $maintenances,
            'conditions' => Maintenance::CONDITIONS,
            'issues' => Maintenance::ISSUES,
            'rateBasisDays' => (int) config('tanks.rate_basis_days', 7),
            'lowStockThreshold' => (int) config('tanks.low_stock_threshold', 10),
            'tankSizes' => TankSize::options(),
        ]);
    }

    /** Add Tank Type: name, rental rate, representative image. */
    public function storeType(Request $request)
    {
        $this->authoriseStaff();

        $validated = $request->validate([
            'name' => 'required|string|max:255|unique:tank_types,name',
            // At least ₱1: a rentable tank type with a ₱0 rate is a pricing
            // mistake, and it showed on the customer's tank picker as "₱0 / 7 days".
            'rental_rate' => ['required', 'numeric', 'min:1', new \App\Rules\Money()],
            'image' => 'nullable|image|mimes:jpeg,png,jpg,webp|max:10240',
        ]);

        TankType::create([
            'name' => trim($validated['name']),
            'rental_rate' => $validated['rental_rate'],
            'image' => $this->storeImage($request),
        ]);

        return redirect()->back()->with('success', "Tank type {$validated['name']} added. Register its cylinders next.");
    }

    /**
     * Edit Tank Type.
     *
     * Only the type's own fields. There is deliberately no quantity, status or
     * last-refilled here: the old form let all three be typed over, so a
     * count could be set to anything and a whole type flipped to maintenance.
     */
    public function updateType(Request $request, TankType $tankType)
    {
        $this->authoriseStaff();

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255', Rule::unique('tank_types', 'name')->ignore($tankType->id)],
            // At least ₱1: a rentable tank type with a ₱0 rate is a pricing
            // mistake, and it showed on the customer's tank picker as "₱0 / 7 days".
            'rental_rate' => ['required', 'numeric', 'min:1', new \App\Rules\Money()],
            'image' => 'nullable|image|mimes:jpeg,png,jpg,webp|max:10240',
        ]);

        $tankType->name = trim($validated['name']);
        $tankType->rental_rate = $validated['rental_rate'];

        if ($path = $this->storeImage($request)) {
            $tankType->image = $path;
        }

        $tankType->save();

        return redirect()->back()->with('success', "{$tankType->name} updated.");
    }

    /**
     * Register Product: units of a product already in Inventory, or of a new product
     * named here (with its price and picture), each with its own ID — so a
     * new product does not need Add Tank Type first.
     */
    public function registerUnits(Request $request)
    {
        $this->authoriseStaff();

        $validated = $request->validate([
            'tank_type_id' => 'required_without:name|nullable|exists:tank_types,id',
            'name' => 'required_without:tank_type_id|nullable|string|max:255|unique:tank_types,name',
            // At least ₱1, as on Add Tank Type: a ₱0 product shows customers ₱0.
            'rental_rate' => ['required_with:name', 'nullable', 'numeric', 'min:1', new \App\Rules\Money()],
            'image' => 'nullable|image|mimes:jpeg,png,jpg,webp|max:10240',
            'count' => 'required|integer|min:1|max:200',
            'size' => ['required', Rule::in(TankSize::keys())],
        ], [
            'size.required' => 'Choose the size of these units.',
            'name.unique' => 'A product with this name is already in Inventory. Choose it from the list instead.',
            'rental_rate.required_with' => 'Enter the price of the new product.',
        ]);

        $type = filled($validated['tank_type_id'] ?? null)
            ? TankType::findOrFail($validated['tank_type_id'])
            : TankType::create([
                'name' => trim($validated['name']),
                'rental_rate' => $validated['rental_rate'],
                'image' => $this->storeImage($request),
            ]);
        $tanks = $this->inventory->receive($type->name, (int) $validated['count'], 'Registered in Inventory', $validated['size']);

        $ids = $tanks->pluck('tank_id');
        $range = $ids->count() > 1 ? "{$ids->first()} to {$ids->last()}" : $ids->first();

        $size = TankSize::label($validated['size']);

        return redirect()->back()->with('success', "Registered {$ids->count()} {$size} {$type->name}: {$range}.");
    }

    /**
     * Set Size: mark cylinders Small, Medium or Large. Cylinders out with a
     * customer keep theirs until they come back, so a rental is never
     * changed under it.
     */
    public function setSize(Request $request)
    {
        $this->authoriseStaff();

        $validated = $request->validate([
            'tank_ids' => 'required|array|min:1',
            'tank_ids.*' => 'integer|exists:tanks,id',
            'size' => ['required', Rule::in(TankSize::keys())],
        ], [
            'tank_ids.required' => 'Pick at least one cylinder.',
            'size.required' => 'Choose a size.',
        ]);

        $tanks = Tank::whereIn('id', $validated['tank_ids'])->get();

        $refused = $tanks->whereIn('status', [Tank::STATUS_RESERVED, Tank::STATUS_RENTED, Tank::STATUS_RETIRED]);
        if ($refused->isNotEmpty()) {
            return redirect()->back()->with(
                'error',
                'Only cylinders on the shelf or in maintenance can be resized: ' . $refused->pluck('tank_id')->implode(', ') . ' are not.'
            );
        }

        Tank::whereIn('id', $tanks->pluck('id'))->update(['size' => $validated['size']]);

        return redirect()->back()->with('success', 'Set to ' . TankSize::label($validated['size']) . ': ' . $tanks->pluck('tank_id')->implode(', ') . '.');
    }

    /** Record Refill — the only way Last Refilled changes. */
    public function recordRefill(Request $request, Tank $tank)
    {
        $this->authoriseStaff();

        $validated = $request->validate(['notes' => 'nullable|string|max:255']);

        $this->inventory->recordRefill($tank, $validated['notes'] ?? null);

        return redirect()->back()->with('success', "Refill recorded for {$tank->tank_id}.");
    }

    /**
     * Send Tank to Maintenance — named cylinders, not a type and a quantity.
     * Condition (the state it is in) and issue (why it is going) are separate.
     */
    public function sendToMaintenance(Request $request)
    {
        $this->authoriseStaff();

        $validated = $request->validate([
            'tank_ids' => 'required|array|min:1',
            'tank_ids.*' => 'integer|exists:tanks,id',
            'condition' => ['required', Rule::in(Maintenance::CONDITIONS)],
            'issue' => ['required', 'string', 'max:255'],
        ], [
            'tank_ids.required' => 'Pick at least one cylinder.',
        ]);

        $tanks = Tank::whereIn('id', $validated['tank_ids'])->get();

        $refused = $tanks->where('status', '!=', Tank::STATUS_AVAILABLE);
        if ($refused->isNotEmpty()) {
            return redirect()->back()->with(
                'error',
                'Only cylinders on the shelf can be sent: ' . $refused->pluck('tank_id')->implode(', ') . ' are not.'
            );
        }

        foreach ($tanks as $tank) {
            $this->inventory->sendToMaintenance($tank, $validated['condition'], $validated['issue']);
        }

        return redirect()->back()->with('success', 'Sent to maintenance: ' . $tanks->pluck('tank_id')->implode(', ') . '.');
    }

    public function completeMaintenance(Maintenance $maintenance)
    {
        $this->authoriseStaff();

        try {
            $this->inventory->completeMaintenance($maintenance);
        } catch (\DomainException $e) {
            return redirect()->back()->with('error', $e->getMessage());
        }

        $id = $maintenance->tank?->tank_id ?? 'The cylinder';

        return redirect()->back()->with('success', "{$id} is back on the shelf.");
    }

    /** Retire — out of service for good. Cylinders are never deleted. */
    public function retire(Tank $tank)
    {
        $this->authoriseStaff();

        try {
            $this->inventory->retire($tank);
        } catch (\DomainException $e) {
            return redirect()->back()->with('error', $e->getMessage());
        }

        return redirect()->back()->with('success', "{$tank->tank_id} retired.");
    }

    /**
     * Kept in the database: the public disk is read-only on Vercel, so the
     * picture was never saved there. Without one the type shows its catalogue
     * drawing.
     */
    private function storeImage(Request $request): ?string
    {
        return $request->hasFile('image') ? StoredImage::store($request->file('image')) : null;
    }

    /**
     * Every route sits in one flat auth group with no role middleware, so
     * staff-only actions check for themselves.
     */
    private function authoriseStaff(): void
    {
        if (! auth()->user()?->isStaff()) {
            abort(403);
        }
    }
}
