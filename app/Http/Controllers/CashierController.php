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
use App\Rules\UnusedGcashReference;
use App\Models\CounterRefill;
use App\Services\CounterCheckout;
use App\Services\CounterRefillCheckout;
use App\Services\InsufficientTanks;
use App\Services\TankInventory;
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
            // The same two ways to pay as Request a Rental.
            'payment_type' => ['required', Rule::in(['full', \App\Services\DepositPlan::TYPE])],
            // Only for a type with no deposit price of its own, paid by Deposit.
            'deposit_amount' => ['nullable', 'numeric', 'min:0', new \App\Rules\Money()],
            'amount_paid' => ['required', 'numeric', 'gt:0', new \App\Rules\Money()],
            'cash_tendered' => ['nullable', 'numeric', 'min:0', new \App\Rules\Money()],
            'gcash_reference' => ['required_if:payment_method,gcash', 'nullable', 'string', 'max:255', new UnusedGcashReference()],
            // Only a GCash payment needs the cashier's confirmation.
            'confirmed' => ['accepted_if:payment_method,gcash'],
        ], [
            'lines.required' => 'Add at least one tank to the rental.',
            'customer_id.required_without' => 'Select a customer or type the walk-in customer\'s name.',
            'customer_name.required_without' => 'Select a customer or type the walk-in customer\'s name.',
            'payment_type.in' => 'Choose Full Payment or Deposit.',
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

    /**
     * Walk-in Refill: the customer's tanks refilled at the counter, paid in
     * full on the spot. No approval and no delivery; Inventory is untouched.
     */
    public function refill(Request $request, CounterRefillCheckout $checkout): RedirectResponse
    {
        $this->authoriseCashier($request);

        $shift = CashierShift::openFor($request->user());
        if (! $shift) {
            return back()->with('error', 'Start your shift before taking a refill.');
        }

        $data = $request->validate([
            'customer_name' => ['required', 'string', 'max:150', new PersonName()],
            'contact_number' => ['nullable', 'string', 'max:20', new \App\Rules\PhilippineMobileNumber()],
            'arrival' => ['required', Rule::in(CounterRefill::ARRIVALS)],
            'lines' => ['required', 'array', 'min:1', 'max:20'],
            'lines.*.tank_type_id' => ['required', 'exists:tank_types,id'],
            'lines.*.quantity' => ['required', 'integer', 'min:1', 'max:100'],
            'lines.*.fill_litres' => ['nullable', 'integer'],
            'payment_method' => ['required', Rule::in(['cash', 'gcash'])],
            'amount_paid' => ['required', 'numeric', 'gt:0', new \App\Rules\Money()],
            'cash_tendered' => ['nullable', 'numeric', 'min:0', new \App\Rules\Money()],
            'gcash_reference' => ['required_if:payment_method,gcash', 'nullable', 'string', 'max:255', new UnusedGcashReference()],
            'confirmed' => ['accepted_if:payment_method,gcash'],
        ], [
            'customer_name.required' => 'Type the customer\'s name.',
            'lines.required' => 'Add at least one tank to refill.',
            'lines.*.quantity.min' => 'Each tank needs a quantity of at least 1.',
            'gcash_reference.required_if' => 'Enter the GCash reference number shown on the verified transaction.',
            'confirmed.accepted_if' => 'Confirm that you verified the payment details.',
        ]);

        $data['customer_id'] = $this->walkInNamed(trim($data['customer_name']), $request)->id;

        $refill = $checkout->checkout($shift, $request->user(), $data);

        return back()->with('success', "Refill {$refill->number} recorded: ₱" . number_format((float) $refill->total, 2) . '.')
            ->with('refillReceiptId', $refill->id);
    }

    /** Start Shift, with the cash in the drawer. */
    public function startShift(Request $request): RedirectResponse
    {
        $this->authoriseCashier($request);

        $validated = $request->validate([
            'opening_cash' => ['required', 'numeric', 'min:0', 'max:1000000', new \App\Rules\Money()],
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
            'counted_cash' => ['required', 'numeric', 'min:0', 'max:1000000', new \App\Rules\Money()],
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
            // Walk-in Refill tab: the tank types with a refill (content) price.
            'refillTypes' => CounterRefillCheckout::options(),
            'recentRefills' => $shift ? $this->recentRefills($shift) : [],
            'refillReceipt' => ($id = $request->session()->get('refillReceiptId')) ? $this->refillReceipt(CounterRefill::find($id)) : null,
            'durations' => CounterCheckout::DURATIONS,
            // Priced like Request a Rental: the deposit plan's limits and rate.
            'depositTerms' => \App\Services\DepositPlan::terms(),
            'minimumDeposit' => (float) config('tanks.minimum_deposit', 0),
            'vatOnDeposit' => \App\Services\Vat::onDeposit(),
            'rateBasisDays' => (int) config('tanks.rate_basis_days', 7),
            // 12% VAT on top of the rental charge, as CounterCheckout charges it.
            'vatRate' => \App\Services\Vat::rate(),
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
                // Content / refill and tank deposit per cylinder, when the type has them (RentalQuote).
                'terms' => ($terms = \App\Services\RentalQuote::priceTerms($line['tank_type']))
                    ? ['content' => (float) $terms['contract'], 'deposit' => (float) $terms['deposit']] : null,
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

    private function recentRefills(CashierShift $shift): array
    {
        return $shift->counterRefills()->latest('id')->limit(10)->get()
            ->map(fn (CounterRefill $r) => [
                'id' => $r->id,
                'number' => $r->number,
                'time' => $r->created_at->timezone('Asia/Manila')->format('g:i A'),
                'customer' => $r->customer_name,
                'arrival' => $r->arrivalLabel(),
                'tanks' => $r->quantity,
                'total' => (float) $r->total,
                'method' => $r->payment_method === 'gcash' ? 'GCash' : 'Cash',
            ])
            ->all();
    }

    private function refillReceipt(?CounterRefill $r): ?array
    {
        if (! $r) {
            return null;
        }

        return [
            'number' => $r->number,
            'tracking' => $r->tracking_number,
            'customer' => $r->customer_name,
            'contact' => $r->contact_number,
            'arrival' => $r->arrivalLabel(),
            'lines' => $r->lines,
            'total' => (float) $r->total,
            'paid' => (float) $r->amount_paid,
            'tendered' => $r->cash_tendered !== null ? (float) $r->cash_tendered : null,
            'change' => (float) ($r->change_amount ?? 0),
            'method' => $r->payment_method === 'gcash' ? 'GCash' : 'Cash',
            'reference' => $r->gcash_reference,
            'cashier' => $r->cashier?->name ?? request()->user()?->name,
            'issued_at' => $r->created_at->timezone('Asia/Manila')->format('M j, Y g:i A'),
        ];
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
            'payment_type' => $r->payment_type === \App\Services\DepositPlan::TYPE ? 'Deposit' : 'Full Payment',
            'content' => (float) $r->rental_charge,
            'deposit' => (float) $r->security_deposit,
            'deposit_terms' => $r->payment_type === \App\Services\DepositPlan::TYPE ? \App\Services\DepositPlan::terms() : null,
            'vat' => $r->vat_amount,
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
        $refills = $shift->counterRefills()->get();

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
            // Walk-in refills taken on the shift.
            'refills' => $refills->count(),
            'refill_tanks' => (int) $refills->sum('quantity'),
            'refill_total' => round((float) $refills->sum('total'), 2),
            'refill_rows' => $refills->map(fn (CounterRefill $r) => [
                'number' => $r->number,
                'customer' => $r->customer_name,
                'tanks' => $r->quantity,
                'total' => (float) $r->total,
                'method' => $r->payment_method === 'gcash' ? 'GCash' : 'Cash',
            ])->all(),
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

    /** Cashiers and admins. The routes have no role middleware. */
    private function authoriseCashier(Request $request): void
    {
        abort_unless($request->user()?->isStaff(), 403);
    }
}
