<?php

namespace App\Http\Controllers;

use App\Models\Rental;
use App\Models\RentalRequest;
use App\Models\Customer;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Mail;
use App\Mail\RentalApprovedMail;
use Inertia\Inertia;
use App\Rules\UnusedGcashReference;

class RentalController extends Controller
{
    public function __construct(private \App\Services\TankInventory $inventory)
    {
    }

    public function index()
    {
        $rentalRequests = RentalRequest::with(['customer', 'product', 'rental', 'deliveryTasks.rider:id,name'])
            ->orderBy('created_at', 'desc')
            ->get()
            // What the customer pays on delivery or pickup, for the Approve summary,
            // and the tank deposit of an approved rental for Tank Deposits.
            ->each(fn (RentalRequest $r) => $r->setAttribute('collection', $r->collection())
                ->setAttribute('deposit_info', $r->rental ? $r->depositInfo() : null));

        // An open delivery shows the drive from the store beside its date.
        $travel = app(\App\Services\TravelEstimate::class);
        foreach ($rentalRequests as $r) {
            foreach ($r->deliveryTasks as $task) {
                if ($task->isDelivery() && $task->isOpen()) {
                    $task->setAttribute('eta', $travel->for($r, $task->status === 'in_progress' ? $task->started_at : null));
                }
            }
        }

        return Inertia::render('rentals/index', [
            'rentalRequests' => $rentalRequests,
            'riders' => $this->riderOptions(),
            'today' => \App\Services\DeliveryDispatch::today()->toDateString(),
            'cancellationReasons' => config('tanks.cancellation_reasons'),
            'auth' => [
                'user' => auth()->user()
            ]
        ]);
    }

    public function approve(RentalRequest $rentalRequest, Request $request)
    {
        // Only a request still awaiting a decision can be approved. A list page
        // left open could otherwise approve one cancelled in the meantime — for
        // instance because its GCash receipt was rejected.
        if ($rentalRequest->status !== 'pending') {
            return redirect()->back()->with('error', 'Only a pending request can be approved, and this one is no longer pending.');
        }

        // The GCash receipt is checked against the order before a tank is promised.
        if ($rentalRequest->payment_review === 'awaiting') {
            return redirect()->back()->with(
                'error',
                'Check the GCash payment first: open the request, compare the receipt with the order, then confirm or reject the payment.',
            );
        }

        $rentalRequest->load('product');

        if ($rentalRequest->source_rental_id) {
            return \Illuminate\Support\Facades\DB::transaction(function () use ($rentalRequest) {
                $rentalRequest = RentalRequest::whereKey($rentalRequest->id)->lockForUpdate()->firstOrFail();
                if ($rentalRequest->status !== 'pending') {
                    return back()->with('error', 'This request is no longer pending.');
                }
                app(\App\Services\ActiveRentalRequests::class)->selection(
                    $rentalRequest->customer, $rentalRequest->source_rental_id, $rentalRequest->tanks()->firstOrFail()->id,
                );
                // The customer already holds this cylinder. Keep its original rental
                // and assignment, and let the existing preparation/payment flow continue.
                $rentalRequest->update(['status' => 'approved']);
                \App\Models\Activity::create([
                    'user_id' => auth()->id(), 'customer_id' => $rentalRequest->customer_id,
                    'rental_request_id' => $rentalRequest->id, 'action' => 'rental_approved',
                    'description' => 'Approved '.$rentalRequest->request_type.' for active tank '.$rentalRequest->assigned_tank_id,
                    'type' => 'success',
                ]);

                return back()->with('success', 'Request approved for the selected active tank.');
            });
        }

        \Log::info('Approving rental request: ' . $rentalRequest->id . ' with status: ' . $rentalRequest->status);

        // tank_type may be a comma-separated list when multiple tanks were
        // selected; the primary (first) type is the one cylinders are drawn from.
        $primaryTankType = $rentalRequest->primary_tank_type;
        $cylinders = max((int) $rentalRequest->quantity, 1);

        // Reserve one specific cylinder per unit requested.
        //
        // This used to take a single tank however many were asked for, and to
        // approve anyway when none were left — "approved without tank ID
        // assignment" — producing a rental with nothing behind it. It now
        // refuses and says why.
        try {
            $reserved = $this->inventory->reserve($rentalRequest, $cylinders);
        } catch (\App\Services\InsufficientTanks $e) {
            return redirect()->back()->with('error', $e->getMessage() . ' The request is still pending.');
        }

        $rentalRequest->update(['status' => 'approved']);
        $rentalRequest->refresh();

        \Log::info('Reserved ' . $reserved->pluck('tank_id')->implode(', ') . ' for rental request ' . $rentalRequest->id);

        \Log::info('Updated rental request status to approved');

        // Log activity
        $admin = auth()->user();
        \App\Models\Activity::create([
            'user_id' => $admin->id,
            'customer_id' => $rentalRequest->customer_id,
            'rental_request_id' => $rentalRequest->id,
            'action' => 'rental_approved',
            'description' => "Admin {$admin->name} approved rental request for {$rentalRequest->tank_type} from {$rentalRequest->customer->name}",
            'type' => 'success',
        ]);

        // Create notification for customer
        $customerUser = \App\Models\User::where('name', $rentalRequest->customer->name)->first();
        if ($customerUser) {
            \App\Models\Notification::create([
                'user_id' => $customerUser->id,
                'type' => 'success',
                'title' => 'Rental Approved',
                // A rental is active from approval; its tank follows (Preparing, Out for Delivery, Delivered).
                'message' => $rentalRequest->source_rental_id
                    ? "Your request for {$rentalRequest->tank_type} has been approved"
                    : "Your rental for {$rentalRequest->tank_type} is approved and now active. We'll let you know as your tank is prepared and delivered.",
                'link' => "/user/rentals/{$rentalRequest->id}",
                'read' => false,
            ]);
        }

        // The rate belongs to the type, and the rental covers every cylinder.
        // This used to record one cylinder's price whatever the quantity, so
        // two Acetylene at ₱1,100 were billed ₱1,100 — while the same request
        // had shown ₱2,200 before approval (RentalRequest::getBillingSummary).
        $rate = (float) (\App\Models\TankType::where('name', $primaryTankType)->value('rental_rate') ?? 0);

        $totalAmount = $rate > 0
            ? $rate * $cylinders
            : ($rentalRequest->product ? $rentalRequest->product->price : 0);

        // A request made on the Request a Rental form carries its own quote
        // (rental period, security deposit, delivery fee) — bill that.
        if ($rentalRequest->estimated_total !== null) {
            $totalAmount = (float) $rentalRequest->estimated_total;
        }

        $rentalData = [
            'rental_request_id' => $rentalRequest->id,
            'customer_id' => $rentalRequest->customer_id,
            'product_id' => $rentalRequest->product_id,
            'tank_id' => $rentalRequest->assigned_tank_id,
            'start_date' => $rentalRequest->start_date ?? now(),
            'end_date' => $rentalRequest->end_date ?? now()->addDays(30),
            'status' => 'active',
            'pickup_date' => now(),
            'total_amount' => $totalAmount,
            'deposit_type' => 'Security Deposit',
            'deposit_amount' => 0,
            'deposit_payment_date' => now(),
            'deposit_status' => 'pending',
        ];

        // Carry over the payment the customer already claimed at order-submission
        // time (see UserRentalController::store), unless the admin overrides it
        // with an explicit deposit_amount on the confirm request.
        $depositAmount = $request->input('deposit_amount', $rentalRequest->amount_paid);
        $paymentMethod = $request->input('payment_method', $rentalRequest->payment_method);
        $referenceNumber = $request->input('deposit_reference_number', $rentalRequest->reference_number);
        $paymentType = $request->input('payment_type', $rentalRequest->payment_type);

        // Chosen by the customer; the approval dialog's Full / Partial toggle does not change it.
        if (\App\Services\DepositPlan::applies($rentalRequest)) {
            $paymentType = \App\Services\DepositPlan::TYPE;
            $rentalData['deposit_type'] = 'Deposit';
        }
        $cashAmount = $request->input('cash_amount', $rentalRequest->cash_amount);

        if ($depositAmount) {
            // Validate against the configured minimum, not a hard-coded figure,
            // so this agrees with the dispatch gate and config('tanks.minimum_deposit')
            // — including 0, which turns the requirement off.
            $minimumDeposit = $rentalRequest->minimum_release_payment;
            if ($minimumDeposit > 0 && $depositAmount < $minimumDeposit) {
                return redirect()->back()
                    ->with('error', 'Minimum deposit amount is PHP ' . number_format($minimumDeposit, 0) . '. Deposits below this amount are not allowed.')
                    ->withInput();
            }

            if ($paymentMethod && !in_array($paymentMethod, ['cash', 'gcash'], true)) {
                return redirect()->back()
                    ->with('error', 'Payment method must be Cash or GCash.')
                    ->withInput();
            }

            if ($paymentMethod === 'gcash' && !$referenceNumber) {
                return redirect()->back()
                    ->with('error', 'Reference number is required for GCash payments.')
                    ->withInput();
            }

            $rentalData['deposit_amount'] = $depositAmount;
            $rentalData['deposit_payment_method'] = $paymentMethod ?? 'cash';
            $rentalData['deposit_payment_date'] = now();
            // Paid by Deposit the deposit covers the rental, so the payment is
            // complete as soon as the deposit is in.
            $rentalData['deposit_status'] = $paymentType === \App\Services\DepositPlan::TYPE
                || ($depositAmount >= $totalAmount && $totalAmount > 0) ? 'paid' : 'partial_paid';
            $rentalData['deposit_reference_number'] = $referenceNumber;
            $rentalData['payment_type'] = $paymentType ?? ($depositAmount >= $totalAmount && $totalAmount > 0 ? 'full' : 'partial');
            $rentalData['cash_amount'] = $paymentMethod === 'cash' ? $cashAmount : null;
            $rentalData['change_amount'] = ($paymentMethod === 'cash' && $cashAmount) ? max($cashAmount - $depositAmount, 0) : null;
        }

        // Create transaction record
        \App\Models\Transaction::create([
            'customer_id' => $rentalRequest->customer_id,
            'tank_id' => $rentalRequest->assigned_tank_id ?: $rentalRequest->primary_tank_type,
            'transaction_type' => 'Rent',
            'transaction_date' => now(),
        ]);

        \Log::info('Creating rental with data: ', $rentalData);

        $rental = Rental::create($rentalData);
        \Log::info('Created rental record: ' . $rental->id . ' with status: ' . $rental->status);

        // Create deposit record if deposit information is provided
        if ($request->has('deposit_amount') && $request->deposit_amount) {
            \App\Models\Deposit::create([
                'rental_id' => $rental->id,
                'customer_id' => $rentalRequest->customer_id,
                'amount' => $request->deposit_amount,
                'payment_method' => $request->deposit_payment_method ?? 'cash',
                'reference_number' => $request->deposit_reference_number,
                'status' => 'paid',
                'payment_date' => now(),
                'notes' => $request->notes,
            ]);
        }

        // Send notification to customer
        try {
            Mail::to($rentalRequest->customer->email)->send(new RentalApprovedMail($rentalRequest));
        } catch (\Exception $e) {
            \Log::error('Failed to send approval email: ' . $e->getMessage());
        }

        return redirect()->back()->with('success', 'Rental request approved and customer notified.');
    }

    public function markPreparing(RentalRequest $rentalRequest)
    {
        if ($rentalRequest->status !== 'approved') {
            return redirect()->back()->with('error', 'Only confirmed requests can be moved to preparing.');
        }

        $rentalRequest->update(['status' => 'preparing']);

        $admin = auth()->user();
        \App\Models\Activity::create([
            'user_id' => $admin->id,
            'customer_id' => $rentalRequest->customer_id,
            'rental_request_id' => $rentalRequest->id,
            'action' => 'rental_preparing',
            'description' => "Admin {$admin->name} started preparing {$rentalRequest->tank_type} for {$rentalRequest->customer->name}",
            'type' => 'info',
        ]);

        $customerUser = \App\Models\User::where('name', $rentalRequest->customer->name)->first();
        if ($customerUser) {
            \App\Models\Notification::create([
                'user_id' => $customerUser->id,
                'type' => 'info',
                'title' => 'Order Preparing',
                'message' => "Your order for {$rentalRequest->tank_type} is being prepared",
                'link' => "/user/rentals/{$rentalRequest->id}",
                'read' => false,
            ]);
        }

        return redirect()->back()->with('success', 'Order marked as preparing.');
    }

    public function dispatchDelivery(Request $request, RentalRequest $rentalRequest)
    {
        // Only allow dispatching of requests that are being prepared (or already-approved, for backwards compatibility)
        if (!in_array($rentalRequest->status, ['preparing', 'approved'], true)) {
            return redirect()->back()->with('error', 'Only orders that are preparing can be dispatched.');
        }

        // A tank does not leave until the deposit is covered. The list already
        // flagged anything under the minimum; nothing stopped it going out.
        $minimumDeposit = $rentalRequest->minimum_release_payment;

        if ($minimumDeposit > 0) {
            $depositPaid = $rentalRequest->getBillingSummary()['amount_paid'];

            if ($depositPaid < $minimumDeposit) {
                return redirect()->back()->with(
                    'error',
                    'Cannot dispatch: deposit of ₱' . number_format($depositPaid, 2) .
                    ' is below the ₱' . number_format($minimumDeposit, 2) . ' minimum required before release.',
                );
            }
        }

        $riderId = $request->input('rider_id');

        $rentalRequest->update([
            'status' => 'in_transit',
            'rider_id' => $riderId ?: $rentalRequest->rider_id,
        ]);

        // The reserved cylinders leave the premises.
        $this->inventory->markRented($rentalRequest);

        // Log activity
        $admin = auth()->user();
        $requestType = 'rental';
        \App\Models\Activity::create([
            'user_id' => $admin->id,
            'customer_id' => $rentalRequest->customer_id,
            'rental_request_id' => $rentalRequest->id,
            'action' => 'rental_dispatched',
            'description' => "Admin {$admin->name} dispatched delivery for {$rentalRequest->tank_type} to {$rentalRequest->customer->name}",
            'type' => 'info',
        ]);

        // Create notification for customer
        $customerUser = \App\Models\User::where('name', $rentalRequest->customer->name)->first();
        if ($customerUser) {
            \App\Models\Notification::create([
                'user_id' => $customerUser->id,
                'type' => 'info',
                'title' => 'Out for Delivery',
                'message' => "Your {$requestType} for {$rentalRequest->tank_type} is out for delivery",
                'link' => "/user/rentals/{$rentalRequest->id}",
                'read' => false,
            ]);
        }

        // Its rider still gets a task to finish it from (kept for any older screen that dispatches).
        app(\App\Services\DeliveryDispatch::class)->ensureDeliveryTask($rentalRequest->fresh());

        return redirect()->back()->with('success', 'Order has been dispatched for delivery.');
    }

    /**
     * Section K: the admin gives a prepared order to a rider for a date; the
     * rider starts the trip. Also used to reschedule or reassign after a
     * failed attempt.
     */
    public function assignRider(Request $request, RentalRequest $rentalRequest, \App\Services\DeliveryDispatch $dispatch)
    {
        $data = $request->validate([
            'rider_id' => 'required|exists:users,id',
            'scheduled_date' => 'required|date|after_or_equal:' . \App\Services\DeliveryDispatch::today()->toDateString(),
        ]);

        try {
            $task = $dispatch->assign($rentalRequest, \App\Models\User::findOrFail($data['rider_id']), $data['scheduled_date'], $request->user());
        } catch (\App\Services\DispatchRefused $e) {
            return redirect()->back()->with('error', $e->getMessage());
        }

        return redirect()->back()->with('success', "{$task->code} assigned to {$task->rider->name} for " . $task->scheduled_date->format('M j, Y') . '.');
    }

    /** A Store Pickup order handed to the customer at the counter. */
    public function releaseAtStore(Request $request, RentalRequest $rentalRequest, \App\Services\DeliveryDispatch $dispatch)
    {
        $data = $request->validate([
            'received_by' => ['required', 'string', 'max:255', new \App\Rules\PersonName()],
        ], [
            'received_by.required' => 'Enter the name of the person who took the tanks.',
        ]);

        try {
            $dispatch->releaseAtStore($rentalRequest, $request->user(), trim($data['received_by']));
        } catch (\App\Services\DispatchRefused $e) {
            return redirect()->back()->with('error', $e->getMessage());
        }

        return redirect()->back()->with('success', "Released at the store to {$data['received_by']}. The rental is now active.");
    }

    /** Section K: send a rider to collect the tanks of a delivered rental. */
    public function assignPickup(Request $request, RentalRequest $rentalRequest, \App\Services\DeliveryDispatch $dispatch)
    {
        $data = $request->validate([
            'rider_id' => 'required|exists:users,id',
            'scheduled_date' => 'required|date|after_or_equal:' . \App\Services\DeliveryDispatch::today()->toDateString(),
        ]);

        try {
            $task = $dispatch->assignPickup($rentalRequest, \App\Models\User::findOrFail($data['rider_id']), $data['scheduled_date'], $request->user());
        } catch (\App\Services\DispatchRefused $e) {
            return redirect()->back()->with('error', $e->getMessage());
        }

        return redirect()->back()->with('success', "Return pickup {$task->code} assigned to {$task->rider->name} for " . $task->scheduled_date->format('M j, Y') . '.');
    }

    public function reject(Request $request, RentalRequest $rentalRequest)
    {
        $request->validate([
            'rejected_reason' => 'required|string|max:500'
        ]);

        $rentalRequest->update([
            'status' => 'rejected',
            'rejected_reason' => $request->rejected_reason
        ]);

        // Log activity
        $admin = auth()->user();
        $requestType = 'rental';
        \App\Models\Activity::create([
            'user_id' => $admin->id,
            'customer_id' => $rentalRequest->customer_id,
            'rental_request_id' => $rentalRequest->id,
            'action' => 'rental_rejected',
            'description' => "Admin {$admin->name} rejected {$requestType} request for {$rentalRequest->tank_type} from {$rentalRequest->customer->name}. Reason: {$request->rejected_reason}",
            'type' => 'error',
        ]);

        // Create notification for customer
        $customerUser = \App\Models\User::where('name', $rentalRequest->customer->name)->first();
        if ($customerUser) {
            \App\Models\Notification::create([
                'user_id' => $customerUser->id,
                'type' => 'error',
                'title' => 'Request Declined',
                'message' => "Your {$requestType} request for {$rentalRequest->tank_type} has been rejected",
                'link' => "/user/rentals/{$rentalRequest->id}",
                'read' => false,
            ]);
        }

        return redirect()->back()->with('success', 'Rental request rejected.');
    }

    /**
     * The GCash receipt matches the order: the request may now be approved.
     */
    public function confirmPayment(RentalRequest $rentalRequest)
    {
        if ($rentalRequest->status !== 'pending' || $rentalRequest->payment_review !== 'awaiting') {
            return redirect()->back()->with('error', 'This payment has already been checked, or the request is no longer pending.');
        }

        $staff = auth()->user();

        $rentalRequest->forceFill([
            'payment_verified_at' => now(),
            'payment_reviewed_by' => $staff->id,
        ])->save();

        $amount = '₱' . number_format((float) $rentalRequest->amount_paid, 2);
        $customer = $rentalRequest->customer->name ?? 'a customer';

        \App\Models\Activity::create([
            'user_id' => $staff->id,
            'customer_id' => $rentalRequest->customer_id,
            'rental_request_id' => $rentalRequest->id,
            'action' => 'payment_confirmed',
            'description' => "{$staff->name} confirmed the GCash payment of {$amount} (ref {$rentalRequest->reference_number}) "
                . "for the {$rentalRequest->tank_type} request from {$customer}",
            'type' => 'success',
        ]);

        if ($customerUser = $this->customerUser($rentalRequest)) {
            \App\Models\Notification::create([
                'user_id' => $customerUser->id,
                'type' => 'success',
                'title' => 'Payment Confirmed',
                'message' => "Your GCash payment of {$amount} for {$rentalRequest->tank_type} was confirmed.",
                'link' => "/user/rentals/{$rentalRequest->id}",
                'read' => false,
            ]);
        }

        return redirect()->back()->with('success', 'Payment confirmed. You can approve the request now.');
    }

    /**
     * The GCash receipt does not match the order: the request is cancelled and
     * the customer is told why, with a warning that fake receipts are refused.
     */
    public function rejectPayment(Request $request, RentalRequest $rentalRequest)
    {
        $validated = $request->validate([
            'reason' => 'required|string|max:500',
        ], [
            'reason.required' => 'Choose why the payment is being rejected.',
        ]);

        // Pending only: nothing has been reserved or released yet, so cancelling
        // undoes nothing (RentalRequest::CANCELLABLE_STATUSES).
        if (! $rentalRequest->isCancellable() || $rentalRequest->payment_review !== 'awaiting') {
            return redirect()->back()->with('error', 'Only an unchecked GCash payment on a pending request can be rejected.');
        }

        $staff = auth()->user();
        $previousStatus = $rentalRequest->status;

        $rentalRequest->forceFill([
            // 'canceled' with one L — the enum was created that way.
            'status' => 'canceled',
            'rejected_reason' => 'GCash payment rejected: ' . $validated['reason'],
            'payment_rejected_at' => now(),
            'payment_rejected_reason' => $validated['reason'],
            'payment_reviewed_by' => $staff->id,
        ])->save();

        $amount = '₱' . number_format((float) $rentalRequest->amount_paid, 2);
        $customer = $rentalRequest->customer->name ?? 'a customer';

        \App\Models\Activity::create([
            'user_id' => $staff->id,
            'customer_id' => $rentalRequest->customer_id,
            'rental_request_id' => $rentalRequest->id,
            'action' => 'payment_rejected',
            'description' => "{$staff->name} rejected the GCash payment of {$amount} (ref {$rentalRequest->reference_number}) "
                . "for the {$rentalRequest->tank_type} request from {$customer} and cancelled it while it was {$previousStatus} "
                . "\u{2014} " . RentalRequest::cancellationStage($previousStatus) . ". Reason: {$validated['reason']}",
            'type' => 'error',
            'ip_address' => request()->ip(),
            'user_agent' => request()->userAgent(),
        ]);

        if ($customerUser = $this->customerUser($rentalRequest)) {
            \App\Models\Notification::create([
                'user_id' => $customerUser->id,
                'type' => 'error',
                'title' => 'Payment Rejected — Request Cancelled',
                'message' => "The GCash receipt you sent for {$rentalRequest->tank_type} was not accepted: {$validated['reason']}. "
                    . 'Your request was cancelled. Sending a fake or edited receipt is not allowed.',
                'link' => "/user/rentals/{$rentalRequest->id}",
                'read' => false,
            ]);
        }

        return redirect()->back()->with('success', 'Payment rejected. The request was cancelled and the customer was warned.');
    }

    /**
     * The sign-in that belongs to the request's customer, for notifications:
     * the account linked to the customer record, else one with the same name
     * (how the older notifications here find it).
     */
    private function customerUser(RentalRequest $rentalRequest): ?\App\Models\User
    {
        if (! $rentalRequest->customer) {
            return null;
        }

        return \App\Models\User::where('customer_id', $rentalRequest->customer_id)->first()
            ?? \App\Models\User::where('name', $rentalRequest->customer->name)->first();
    }

    public function show(RentalRequest $rentalRequest)
    {
        $rentalRequest->load(['customer', 'product', 'rental', 'paymentReviewer:id,name', 'deliveryTasks.rider:id,name']);

        // Status & Actions shows the next step: an open delivery shows its drive from the store.
        $travel = app(\App\Services\TravelEstimate::class);
        foreach ($rentalRequest->deliveryTasks as $task) {
            if ($task->isDelivery() && $task->isOpen()) {
                $task->setAttribute('eta', $travel->for($rentalRequest, $task->status === 'in_progress' ? $task->started_at : null));
            }
        }

        // Use customer address from directory table as delivery address
        if ($rentalRequest->customer && $rentalRequest->customer->address) {
            $rentalRequest->delivery_address = $rentalRequest->customer->address;
        } else {
            // Fallback to rental request address if customer address is not available
            $rentalRequest->delivery_address = $rentalRequest->address;
        }

        return Inertia::render('rentals/show', [
            'rentalRequest' => $rentalRequest,
            // Total / paid / balance, so staff can see whether it is settled.
            'billing' => $rentalRequest->getBillingSummary(),
            // Paid by Deposit: deductions so far and the refund due on return.
            'depositPlan' => \App\Services\DepositPlan::applies($rentalRequest)
                ? \App\Services\DepositPlan::status($rentalRequest) + \App\Services\DepositPlan::terms()
                : null,
            // What the customer pays on delivery or pickup, as they chose it.
            'collection' => $rentalRequest->collection(),
            // Every refill asked for on this rental's tanks.
            'refills' => $rentalRequest->refillHistory(),
            // A receipt for online orders too, not only counter sales.
            'receipt' => $rentalRequest->receipt(),
            'paymentRejectionReasons' => config('gcash.rejection_reasons'),
            // For Assign Rider / Assign Pickup in Status & Actions.
            'riders' => $this->riderOptions(),
            'today' => \App\Services\DeliveryDispatch::today()->toDateString(),
            'auth' => [
                'user' => auth()->user()
            ]
        ]);
    }

    /** The riders to assign; each says whether their valid ID is verified, as only those can be chosen. */
    private function riderOptions()
    {
        return \App\Models\User::riders()->where('status', 'active')->get(['id', 'name'])
            ->map(fn ($r) => [
                'id' => $r->id,
                'name' => $r->name,
                'id_verified' => \App\Models\StaffRequirement::where('user_id', $r->id)->where('requirement', 'valid_id')->whereNotNull('verified_at')->exists(),
            ])->values();
    }

    public function updateNotes(Request $request, RentalRequest $rentalRequest)
    {
        $request->validate([
            'admin_notes' => 'nullable|string|max:1000'
        ]);

        $rentalRequest->update(['admin_notes' => $request->admin_notes]);

        return redirect()->back()->with('success', 'Notes updated successfully.');
    }

    /**
     * Record a cancellation in the activity log.
     *
     * Cancel was the only lifecycle transition that left no trace: approve,
     * preparing, dispatch, reject and complete all write one. The status the
     * request was cancelled from is named explicitly rather than left to be
     * inferred, so the entry still reads correctly if the rule that only
     * pending requests may be cancelled is ever loosened.
     */
    private function logCancellation(RentalRequest $rentalRequest, string $from, string $reason, string $by): void
    {
        $stage = RentalRequest::cancellationStage($from);
        $customer = $rentalRequest->customer->name ?? 'a walk-in customer';

        \App\Models\Activity::create([
            'user_id' => auth()->id(),
            'customer_id' => $rentalRequest->customer_id,
            'rental_request_id' => $rentalRequest->id,
            'action' => 'rental_canceled',
            'description' => "{$by} cancelled the {$rentalRequest->tank_type} request from {$customer} "
                . "while it was {$from} \u{2014} {$stage}. Reason: {$reason}",
            'type' => 'warning',
            'ip_address' => request()->ip(),
            'user_agent' => request()->userAgent(),
        ]);
    }

    public function cancel(Request $request, RentalRequest $rentalRequest)
    {
        // Every route sits in one flat auth group and the project has no role
        // middleware, so without this any signed-in customer could cancel
        // another customer's request through this endpoint.
        if (! auth()->user()?->isStaff()) {
            abort(403);
        }

        // A released tank cannot be cancelled away: that would need restocking,
        // rental teardown and a deposit refund, none of which exist. It is
        // closed off through Return instead.
        if (! $rentalRequest->isCancellable()) {
            return redirect()->back()->with(
                'error',
                'Only pending rental requests can be cancelled. Once a tank is approved it is closed through Return.',
            );
        }

        $validated = $request->validate([
            'reason' => 'required|string|max:255',
        ], [
            'reason.required' => 'Select a reason for cancelling this request.',
        ]);

        $previousStatus = $rentalRequest->status;

        // 'canceled' with one L — the enum was created that way.
        $rentalRequest->update(['status' => 'canceled']);

        $this->logCancellation(
            $rentalRequest,
            $previousStatus,
            $validated['reason'],
            'Admin ' . (auth()->user()->name ?? 'staff'),
        );

        return redirect()->back()->with('success', 'Rental request cancelled before release.');
    }

    /**
     * Write a completed rental into the sales ledger.
     *
     * Until now only the walk-in till created Sale rows, so an online rental
     * could run its whole course and never appear in revenue — Reports showed
     * counter takings and called it total sales. A rental is recognised when
     * the tank comes back, which is the point its charge is final.
     *
     * Deliberately records the amount actually collected rather than the
     * amount billed, so an unpaid balance does not inflate revenue.
     */
    private function recordSaleForCompletedRental(RentalRequest $rentalRequest): void
    {
        $rental = $rentalRequest->rental;

        // Nothing to recognise without a rental record holding the charge.
        if (! $rental) {
            return;
        }

        // Completing twice must not book the sale twice.
        $reference = 'RNT-' . str_pad((string) $rentalRequest->id, 4, '0', STR_PAD_LEFT);

        if (\App\Models\Sale::where('tracking_number', $reference)->exists()) {
            return;
        }

        $totalAmount = (float) ($rental->total_amount ?? 0);
        $amountPaid = (float) ($rental->deposit_amount ?? $rentalRequest->amount_paid ?? 0);

        // Paid by Deposit, the sale is the content charge, what was taken from
        // the deposit and the delivery fee; the rest of the deposit goes back
        // to the customer. Content still owed stays unpaid on the sale.
        if (\App\Services\DepositPlan::applies($rentalRequest)) {
            $totalAmount = \App\Services\DepositPlan::earned($rentalRequest);
            $amountPaid = \App\Services\DepositPlan::collected($rentalRequest);
        }

        if ($totalAmount <= 0 && $amountPaid <= 0) {
            return;
        }

        // sales.payment_status is its own enum — unpaid / partially_paid /
        // fully_paid. Deliberately not the purchase-order spelling
        // ('partial_paid'), which is a different column on a different table.
        $paymentStatus = $amountPaid <= 0
            ? 'unpaid'
            : ($amountPaid >= $totalAmount ? 'fully_paid' : 'partially_paid');

        try {
            \App\Models\Sale::create([
                'tracking_number' => $reference,
                'customer_name' => $rentalRequest->customer->name ?? 'Walk-in customer',
                'payment_method' => $rentalRequest->payment_method ?: 'cash',
                'payment_type' => $rentalRequest->payment_type ?: 'full',
                'total_amount' => $totalAmount,
                'amount_paid' => $amountPaid,
                'payment_status' => $paymentStatus,
                'items' => json_encode([[
                    'tank_type' => $rentalRequest->tank_type,
                    'tank_size' => $rentalRequest->tank_size,
                    'tank_id' => $rentalRequest->assigned_tank_id,
                    'quantity' => (int) ($rentalRequest->quantity ?? 1),
                    'price' => $totalAmount,
                ]]),
                'status' => 'completed',
                'user_id' => auth()->id(),
            ]);
        } catch (\Throwable $e) {
            // A bookkeeping failure must not block the tank being returned.
            \Log::error('Failed to record sale for completed rental', [
                'rental_request_id' => $rentalRequest->id,
                'error' => $e->getMessage(),
            ]);
        }
    }

    public function markAsReturned(RentalRequest $rentalRequest)
    {
        // Only something that went out can come back. This had no guard, so a
        // pending or cancelled request could be "returned" — completing it,
        // writing a Returned transaction and booking a sale for a rental that
        // never happened.
        if (! in_array($rentalRequest->status, RentalRequest::ACTIVE_STATUSES, true)) {
            return redirect()->back()->with('error', 'Only an active rental can be marked as returned.');
        }

        // Paid by Deposit: settle it as of today, before anything changes.
        $deposit = \App\Services\DepositPlan::applies($rentalRequest) ? \App\Services\DepositPlan::status($rentalRequest) : null;

        $rentalRequest->update(['status' => 'completed']);

        // Taken back without a rider: a pickup still waiting is no longer needed.
        app(\App\Services\DeliveryDispatch::class)->cancelOpenPickups($rentalRequest);

        // Put its cylinders back on the shelf. Nothing did before: every
        // returned rental left its cylinder out of stock for good, so the
        // available count only ever went down.
        $this->inventory->release($rentalRequest);

        // Create transaction record for return
        \App\Models\Transaction::create([
            'customer_id' => $rentalRequest->customer_id,
            'tank_id' => $rentalRequest->assigned_tank_id ?: $rentalRequest->primary_tank_type,
            'transaction_type' => 'Returned',
            'transaction_date' => now(),
        ]);

        $this->recordSaleForCompletedRental($rentalRequest);

        // Log activity
        $admin = auth()->user();
        \App\Models\Activity::create([
            'user_id' => $admin->id,
            'customer_id' => $rentalRequest->customer_id,
            'rental_request_id' => $rentalRequest->id,
            'action' => 'rental_completed',
            'description' => "Admin {$admin->name} marked rental request for {$rentalRequest->tank_type} from {$rentalRequest->customer->name} as completed",
            'type' => 'success',
        ]);

        // Create notification for customer
        $customerUser = \App\Models\User::where('name', $rentalRequest->customer->name)->first();
        if ($customerUser) {
            \App\Models\Notification::create([
                'user_id' => $customerUser->id,
                'type' => 'success',
                'title' => 'Rental Returned',
                'message' => "Your rental for {$rentalRequest->tank_type} has been marked as returned"
                    . ($deposit ? '. ₱' . number_format($deposit['deducted'], 2) . ' was deducted from your deposit; ₱'
                        . number_format($deposit['balance'], 2) . ' will be refunded to you.' : ''),
                'link' => "/user/rentals/{$rentalRequest->id}",
                'read' => false,
            ]);
        }

        // Update corresponding rental record if it exists
        if ($rentalRequest->rental) {
            $rentalRequest->rental->update([
                'status' => 'completed',
                'return_date' => now()
            ] + ($deposit ? ['notes' => trim(($rentalRequest->rental->notes ? $rentalRequest->rental->notes . "
" : '')
                . "Deposit ₱{$deposit['deposit']}: ₱{$deposit['deducted']} deducted for {$deposit['periods']} × " . \App\Services\DepositPlan::everyDays() . " days, ₱{$deposit['balance']} refunded.")] : []));
        }

        return redirect()->back()->with('success', $deposit
            ? 'Tank marked as returned. Refund ₱' . number_format($deposit['balance'], 2) . ' of the ₱' . number_format($deposit['deposit'], 2)
                . ' deposit (₱' . number_format($deposit['deducted'], 2) . ' deducted).'
            : 'Tank marked as returned successfully.');
    }

    public function payRemainingBalance(Request $request, RentalRequest $rentalRequest)
    {
        $request->validate([
            'amount' => ['required', 'numeric', 'min:0.01', new \App\Rules\Money()],
            'payment_method' => 'required|string|in:cash,gcash',
            'reference_number' => [
                'required_if:payment_method,gcash', 'nullable', 'string', 'max:255',
                new UnusedGcashReference(),
            ],
            'cash_amount' => ['required_if:payment_method,cash', 'nullable', 'numeric', 'min:0', new \App\Rules\Money()],
            'notes' => 'nullable|string|max:500'
        ]);

        if (!$rentalRequest->rental) {
            return back()->with('error', 'No rental record found for this request.');
        }

        $rental = $rentalRequest->rental;
        $currentDeposit = $rental->deposit_amount ?? 0;
        $totalRentalCost = $rental->total_amount ?? 0;
        $newPaymentAmount = $request->amount;

        // Calculate new total deposit
        $newTotalDeposit = $currentDeposit + $newPaymentAmount;

        // Check if payment exceeds remaining balance
        if ($totalRentalCost > 0 && $newTotalDeposit > $totalRentalCost) {
            return back()->with('error', 'Payment amount exceeds remaining balance. Maximum payable amount is: PHP ' . ($totalRentalCost - $currentDeposit));
        }

        $cashAmount = $request->payment_method === 'cash' ? $request->cash_amount : null;

        // Update rental deposit amount
        $rental->update([
            'deposit_amount' => $newTotalDeposit,
            'deposit_payment_method' => $request->payment_method,
            'deposit_payment_date' => now(),
            'deposit_reference_number' => $request->reference_number,
            'deposit_status' => ($newTotalDeposit >= $totalRentalCost) ? 'paid' : 'partial_paid',
            // A Deposit rental stays one: paying its content balance does not make it Full Payment.
            'payment_type' => $rental->payment_type === 'deposit' ? 'deposit' : (($newTotalDeposit >= $totalRentalCost) ? 'full' : 'partial'),
            'cash_amount' => $cashAmount,
            'change_amount' => $cashAmount ? max($cashAmount - $newPaymentAmount, 0) : null,
        ]);

        // Create deposit record for this payment
        \App\Models\Deposit::create([
            'rental_id' => $rental->id,
            'customer_id' => $rentalRequest->customer_id,
            'amount' => $newPaymentAmount,
            'payment_method' => $request->payment_method,
            'reference_number' => $request->reference_number,
            'status' => 'paid',
            'payment_date' => now(),
            'notes' => $request->notes,
        ]);

        // Log activity
        $admin = auth()->user();
        \App\Models\Activity::create([
            'user_id' => $admin->id,
            'customer_id' => $rentalRequest->customer_id,
            'rental_request_id' => $rentalRequest->id,
            'action' => 'remaining_balance_paid',
            'description' => "Admin {$admin->name} received payment of PHP {$newPaymentAmount} for remaining balance from {$rentalRequest->customer->name}",
            'type' => 'success',
        ]);

        // Create notification for customer
        $customerUser = \App\Models\User::where('name', $rentalRequest->customer->name)->first();
        if ($customerUser) {
            \App\Models\Notification::create([
                'user_id' => $customerUser->id,
                'type' => 'success',
                'title' => 'Payment Received',
                'message' => "Payment of PHP {$newPaymentAmount} has been received for your rental. Total deposit: PHP {$newTotalDeposit}",
                'link' => "/user/rentals/{$rentalRequest->id}",
                'read' => false,
            ]);
        }

        return back()->with('success', 'Payment received successfully. Total deposit is now PHP ' . number_format($newTotalDeposit, 2));
    }
}
