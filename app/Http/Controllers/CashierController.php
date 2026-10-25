<?php

namespace App\Http\Controllers;

use App\Models\Activity;
use App\Models\CashierShift;
use App\Models\StoredImage;
use App\Models\Customer;
use App\Models\RentalRequest;
use App\Models\Tank;
use App\Models\TankType;
use App\Rules\PersonName;
use App\Rules\PhilippineMobileNumber;
use App\Rules\UnusedGcashReference;
use App\Services\CounterCheckout;
use App\Services\InsufficientTanks;
use App\Services\TankInventory;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Cashier Rental Checkout.
 *
 * The till used to sell tanks from a cart under a free-text customer name,
 * taking stock off for good. It now releases rentals: a real customer, the
 * specific cylinders, a start and due date, and the payment recorded on the
 * cashier's shift — which is opened with the cash in the drawer and closed
 * with a count of it.
 */
class CashierController extends Controller
{
    public function __construct(private TankInventory $inventory)
    {
    }

    public function index(Request $request): Response
    {
        $this->authoriseCashier($request);

        return Inertia::render('cashier/index', $this->pageProps($request));
    }

    /** Select Customer: suggestions by name, phone or customer ID. */
    public function searchCustomers(Request $request): JsonResponse
    {
        $this->authoriseCashier($request);

        $q = trim((string) $request->query('q', ''));
        if (mb_strlen($q) < 2) {
            return response()->json(['customers' => []]);
        }

        $id = (int) preg_replace('/\D/', '', $q);
        $digits = preg_replace('/\D/', '', $q);

        $customers = Customer::query()
            ->where('status', '!=', 'archived')
            ->where(function ($w) use ($q, $id, $digits) {
                $w->where('name', 'like', "%{$q}%");
                if (strlen($digits) >= 4) {
                    $w->orWhere('contact_number', 'like', '%' . substr($digits, -10) . '%');
                }
                if ($id > 0 && preg_match('/^(cus-?)?0*\d+$/i', $q)) {
                    $w->orWhere('id', $id);
                }
            })
            ->orderBy('name')
            ->limit(8)
            ->get()
            ->map(fn (Customer $c) => $this->customerCard($c));

        return response()->json(['customers' => $customers]);
    }

    /** "+ Register Walk-in Customer": a customer record, no login account. */
    public function registerWalkIn(Request $request): JsonResponse
    {
        $this->authoriseCashier($request);

        // Cashiers type numbers the way customers say them: 0917…, 917…
        // Stored as +63 like every other number in the system.
        $digits = preg_replace('/\D/', '', (string) $request->input('contact_number'));
        $request->merge(['contact_number' => match (true) {
            strlen($digits) === 11 && str_starts_with($digits, '09') => '+63' . substr($digits, 1),
            strlen($digits) === 10 && str_starts_with($digits, '9') => '+63' . $digits,
            strlen($digits) === 12 && str_starts_with($digits, '639') => '+' . $digits,
            default => $request->input('contact_number'),
        }]);

        $validated = $request->validate([
            'first_name' => ['required', 'string', 'max:100', new PersonName()],
            'last_name' => ['required', 'string', 'max:100', new PersonName()],
            'contact_number' => ['required', 'string', new PhilippineMobileNumber()],
            'municipality' => ['nullable', 'string', 'max:100'],
            'address' => ['nullable', 'string', 'max:255'],
        ]);

        $customer = Customer::create($validated + [
            'account_source' => Customer::SOURCE_WALK_IN,
            'status' => 'active',
            'total_rentals' => 0,
            'join_date' => now(),
        ]);

        Activity::create([
            'user_id' => $request->user()->id,
            'customer_id' => $customer->id,
            'action' => 'walk_in_registered',
            'description' => "{$request->user()->name} registered walk-in customer {$customer->name} at the counter",
            'type' => 'success',
        ]);

        return response()->json(['customer' => $this->customerCard($customer)], 201);
    }

    /** Confirm Payment & Complete Rental Checkout. */
    public function checkout(Request $request, CounterCheckout $checkout): RedirectResponse
    {
        $this->authoriseCashier($request);

        $shift = CashierShift::openFor($request->user());
        if (! $shift) {
            return back()->with('error', 'Start your shift before checking out a rental.');
        }

        $data = $request->validate([
            // A customer on file, or just the name of a walk-in typed at the till.
            'customer_id' => ['required_without:customer_name', 'nullable', 'exists:customers,id'],
            'customer_name' => ['required_without:customer_id', 'nullable', 'string', 'max:150', new PersonName()],
            'lines' => ['required', 'array', 'min:1', 'max:20'],
            'lines.*.tank_type_id' => ['required', 'exists:tank_types,id'],
            'lines.*.tank_id' => ['nullable', 'exists:tanks,id'],
            'start_date' => ['required', 'date', 'after_or_equal:today'],
            'days' => ['required', 'integer', Rule::in(CounterCheckout::DURATIONS)],
            'payment_method' => ['required', Rule::in(['cash', 'gcash'])],
            // Full Payment only: the counter no longer takes partial payments.
            'payment_type' => ['required', Rule::in(['full'])],
            'amount_paid' => ['required', 'numeric', 'gt:0'],
            'cash_tendered' => ['nullable', 'numeric', 'min:0'],
            'gcash_reference' => ['required_if:payment_method,gcash', 'nullable', 'string', 'max:255', new UnusedGcashReference()],
            // Only a GCash payment needs the cashier's confirmation.
            'confirmed' => ['accepted_if:payment_method,gcash'],
        ], [
            'lines.required' => 'Add at least one tank to the rental.',
            'customer_id.required_without' => 'Select a customer or type the walk-in customer\'s name.',
            'customer_name.required_without' => 'Select a customer or type the walk-in customer\'s name.',
            'payment_type.in' => 'The counter takes Full Payment only.',
            'gcash_reference.required_if' => 'Enter the GCash reference number shown on the verified transaction.',
            'confirmed.accepted_if' => 'Confirm that you verified the payment details.',
            'amount_paid.gt' => 'Enter the amount paid.',
        ]);

        if (empty($data['customer_id'])) {
            $data['customer_id'] = $this->walkInNamed(trim($data['customer_name']), $request)->id;
        }

        try {
            $rental = $checkout->checkout($shift, $request->user(), $data);
        } catch (InsufficientTanks|\DomainException $e) {
            return back()->with('error', $e->getMessage());
        }

        return back()->with('success', "Rental {$rental->tracking_number} checked out: " . $rental->tanks->pluck('tank_id')->implode(', ') . '.')
            ->with('receiptId', $rental->id);
    }

    /** Start Shift, with the cash in the drawer. */
    public function startShift(Request $request): RedirectResponse
    {
        $this->authoriseCashier($request);

        $validated = $request->validate([
            'opening_cash' => ['required', 'numeric', 'min:0', 'max:1000000'],
            // Time-in proof: who was actually at the till when the shift opened.
            'selfie' => ['required', 'image', 'mimes:jpeg,jpg,png,webp', 'max:5120'],
        ], [
            'selfie.required' => 'Take a selfie to time in before starting your shift.',
            'selfie.image' => 'The time-in photo must be an image.',
        ]);

        if (CashierShift::openFor($request->user())) {
            return back()->with('error', 'Your shift is already open.');
        }

        $shift = CashierShift::create([
            'code' => CashierShift::nextCode(),
            'user_id' => $request->user()->id,
            'started_at' => now(),
            'opening_cash' => $validated['opening_cash'],
            'start_selfie' => StoredImage::store($request->file('selfie')),
        ]);

        Activity::create([
            'user_id' => $request->user()->id,
            'action' => 'shift_start',
            'description' => "Cashier {$request->user()->name} started shift {$shift->code} with ₱" . number_format((float) $shift->opening_cash, 2) . ' opening cash (time-in selfie taken)',
            'ip_address' => $request->ip(),
            'user_agent' => $request->userAgent(),
        ]);

        return back()->with('success', "Shift {$shift->code} started.");
    }

    /**
     * End Shift: the cash count. Expected = opening cash + cash taken this
     * shift; the difference against what was counted is kept on the shift.
     */
    public function endShift(Request $request): Response|RedirectResponse
    {
        $this->authoriseCashier($request);

        $validated = $request->validate([
            'counted_cash' => ['required', 'numeric', 'min:0', 'max:1000000'],
            'notes' => ['nullable', 'string', 'max:500'],
        ]);

        $shift = CashierShift::openFor($request->user());
        if (! $shift) {
            return back()->with('error', 'There is no open shift to end.');
        }

        $expected = $shift->expectedCash();
        $counted = round((float) $validated['counted_cash'], 2);

        $shift->update([
            'ended_at' => now(),
            'expected_cash' => $expected,
            'counted_cash' => $counted,
            'difference' => round($counted - $expected, 2),
            'notes' => $validated['notes'] ?? null,
        ]);

        Activity::create([
            'user_id' => $request->user()->id,
            'action' => 'shift_end',
            'description' => "Cashier {$request->user()->name} ended shift {$shift->code}: expected ₱" . number_format($expected, 2)
                . ', counted ₱' . number_format($counted, 2),
            'type' => abs($counted - $expected) < 0.01 ? 'success' : 'warning',
            'ip_address' => $request->ip(),
            'user_agent' => $request->userAgent(),
        ]);

        return Inertia::render('cashier/index', $this->pageProps($request) + [
            'endShiftReport' => $this->shiftReport($shift->fresh()),
        ]);
    }

    private function pageProps(Request $request): array
    {
        $shift = CashierShift::openFor($request->user());
        $receiptId = $request->session()->get('receiptId');

        return [
            'tanks' => $this->availableTanks(),
            'shift' => $shift ? [
                'code' => $shift->code,
                'cashier' => $request->user()->name,
                'started_at' => $shift->started_at->timezone('Asia/Manila')->format('M j, Y g:i A'),
                'opening_cash' => (float) $shift->opening_cash,
                'start_selfie' => $shift->start_selfie,
                'cash_taken' => $shift->cashTaken(),
                'gcash_taken' => $shift->gcashTaken(),
                'expected_cash' => $shift->expectedCash(),
            ] : null,
            'recent' => $shift ? $this->recent($shift) : [],
            'receipt' => $receiptId ? $this->receipt(RentalRequest::with(['tanks', 'rental', 'customer'])->find($receiptId)) : null,
            'durations' => CounterCheckout::DURATIONS,
            'rateBasisDays' => (int) config('tanks.rate_basis_days', 7),
            'today' => now()->toDateString(),
        ];
    }

    /** Tank types with what is on the shelf, and the cylinders that can be picked. */
    private function availableTanks(): array
    {
        $available = Tank::where('status', Tank::STATUS_AVAILABLE)
            ->orderByRaw('last_refilled_at IS NULL')
            ->orderBy('last_refilled_at')
            ->orderBy('id')
            ->get(['id', 'tank_id', 'tank_type', 'last_refilled_at'])
            ->groupBy('tank_type');

        return $this->inventory->stockLines()
            ->map(fn ($line) => $line + [
                'cylinders' => ($available[$line['tank_type']] ?? collect())
                    ->map(fn (Tank $t) => ['id' => $t->id, 'tank_id' => $t->tank_id])->values()->all(),
            ])
            ->all();
    }

    private function recent(CashierShift $shift): array
    {
        return RentalRequest::with(['customer', 'tanks', 'rental'])
            ->where('cashier_shift_id', $shift->id)
            ->latest('id')
            ->limit(10)
            ->get()
            ->map(fn (RentalRequest $r) => [
                'id' => $r->id,
                'number' => 'RNT-' . str_pad((string) $r->id, 4, '0', STR_PAD_LEFT),
                'time' => $r->created_at->timezone('Asia/Manila')->format('g:i A'),
                'customer' => $r->customer?->name ?? '—',
                'tanks' => $r->tanks->count(),
                'total' => (float) ($r->rental?->total_amount ?? 0),
                'paid' => (float) ($r->rental?->deposit_amount ?? 0),
                'method' => $r->payment_method === 'gcash' ? 'GCash' : 'Cash',
            ])
            ->all();
    }

    private function receipt(?RentalRequest $r): ?array
    {
        if (! $r) {
            return null;
        }

        return [
            'number' => 'RNT-' . str_pad((string) $r->id, 4, '0', STR_PAD_LEFT),
            'tracking' => $r->tracking_number,
            'customer' => $r->customer?->name,
            'contact' => $r->customer?->contact_number,
            'tanks' => $r->tanks->map(fn (Tank $t) => ['tank_id' => $t->tank_id, 'tank_type' => $t->tank_type])->all(),
            'start' => $r->start_date?->format('M j, Y'),
            'due' => $r->end_date?->format('M j, Y'),
            'total' => (float) ($r->rental?->total_amount ?? 0),
            'paid' => (float) ($r->rental?->deposit_amount ?? 0),
            'change' => (float) ($r->rental?->change_amount ?? 0),
            'method' => $r->payment_method === 'gcash' ? 'GCash' : 'Cash',
            'reference' => $r->reference_number,
            'cashier' => request()->user()?->name,
            'issued_at' => now()->timezone('Asia/Manila')->format('M j, Y g:i A'),
        ];
    }

    private function shiftReport(CashierShift $shift): array
    {
        $rentals = $shift->rentalRequests()->with(['customer', 'rental', 'tanks'])->get();

        return [
            'code' => $shift->code,
            'cashier' => $shift->user?->name,
            'started_at' => $shift->started_at->timezone('Asia/Manila')->format('M j, Y g:i A'),
            'ended_at' => $shift->ended_at->timezone('Asia/Manila')->format('M j, Y g:i A'),
            'opening_cash' => (float) $shift->opening_cash,
            'start_selfie' => $shift->start_selfie,
            'cash_taken' => $shift->cashTaken(),
            'gcash_taken' => $shift->gcashTaken(),
            'expected_cash' => (float) $shift->expected_cash,
            'counted_cash' => (float) $shift->counted_cash,
            'difference' => (float) $shift->difference,
            'notes' => $shift->notes,
            'rentals' => $rentals->count(),
            'tanks' => $rentals->sum(fn ($r) => $r->tanks->count()),
            'charged' => round((float) $rentals->sum(fn ($r) => $r->rental?->total_amount ?? 0), 2),
            'rows' => $rentals->map(fn (RentalRequest $r) => [
                'number' => 'RNT-' . str_pad((string) $r->id, 4, '0', STR_PAD_LEFT),
                'customer' => $r->customer?->name,
                'tanks' => $r->tanks->pluck('tank_id')->implode(', '),
                'total' => (float) ($r->rental?->total_amount ?? 0),
                'paid' => (float) ($r->rental?->deposit_amount ?? 0),
                'method' => $r->payment_method === 'gcash' ? 'GCash' : 'Cash',
            ])->all(),
        ];
    }

    /**
     * A walk-in known only by the name typed at the till. The same name typed
     * again is the same walk-in record, so the customers list does not fill
     * with copies; it has no phone or address.
     */
    private function walkInNamed(string $name, Request $request): Customer
    {
        $existing = Customer::where('account_source', Customer::SOURCE_WALK_IN)
            ->whereRaw('LOWER(name) = ?', [mb_strtolower($name)])
            ->first();
        if ($existing) {
            return $existing;
        }

        $customer = Customer::create([
            'name' => $name,
            'contact_number' => '',
            'address' => 'Picked up at the counter',
            'account_source' => Customer::SOURCE_WALK_IN,
            'status' => 'active',
            'total_rentals' => 0,
            'join_date' => now(),
        ]);

        Activity::create([
            'user_id' => $request->user()->id,
            'customer_id' => $customer->id,
            'action' => 'walk_in_registered',
            'description' => "{$request->user()->name} added walk-in customer {$customer->name} by name at the counter",
            'type' => 'success',
        ]);

        return $customer;
    }

    private function customerCard(Customer $c): array
    {
        return [
            'id' => $c->id,
            'code' => 'CUS-' . str_pad((string) $c->id, 4, '0', STR_PAD_LEFT),
            'name' => $c->name,
            'contact_number' => $c->contact_number,
            'address' => $c->address,
            'status' => $c->status,
            'walk_in' => $c->account_source === Customer::SOURCE_WALK_IN,
        ];
    }

    /** Cashiers and admins. The routes have no role middleware. */
    private function authoriseCashier(Request $request): void
    {
        abort_unless($request->user()?->isStaff(), 403);
    }
}
