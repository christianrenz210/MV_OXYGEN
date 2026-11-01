<?php

namespace App\Http\Controllers;

use App\Models\RentalRequest;
use Illuminate\Http\Request;
use Inertia\Inertia;

/**
 * Admin view of the refills customers ask for on /user/refills: a list and a
 * read-only detail. A refill is still a rental request (request_type refill,
 * tied to the customer's active rental by source_rental_id), so approving,
 * dispatching and payment checks stay on the Rentals page.
 */
class RefillController extends Controller
{
    public function index(Request $request)
    {
        $refills = RentalRequest::with(['customer:id,name,contact_number', 'sourceRental.rentalRequest:id,tracking_number'])
            ->where('request_type', 'refill')
            ->whereNotNull('source_rental_id')
            ->latest()
            ->get()
            ->map(fn (RentalRequest $r) => [
                'id' => $r->id,
                'tracking_number' => $r->tracking_number,
                'customer' => $r->customer?->name,
                'contact_number' => $r->contact_number,
                'tank_id' => $r->assigned_tank_id,
                'tank_type' => $r->tank_type,
                'tank_size' => $r->tank_size,
                'fulfillment_method' => $r->fulfillment_method,
                'payment_method' => $r->payment_method,
                'payment_review' => $r->payment_review,
                'total' => (float) $r->estimated_total,
                'status' => $r->status,
                'source_tracking_number' => $r->sourceRental?->rentalRequest?->tracking_number,
                'created_at' => $r->created_at?->toIso8601String(),
            ]);

        // Walk-in refills taken at the cashier's counter (no approval, already paid).
        $counter = \App\Models\CounterRefill::with('cashier:id,name')->latest('id')->limit(200)->get()
            ->map(fn (\App\Models\CounterRefill $r) => [
                'id' => $r->id,
                'number' => $r->number,
                'tracking_number' => $r->tracking_number,
                'customer' => $r->customer_name,
                'contact_number' => $r->contact_number,
                'arrival' => $r->arrivalLabel(),
                'lines' => $r->lines,
                'quantity' => $r->quantity,
                'total' => (float) $r->total,
                'payment_method' => $r->payment_method,
                'cashier' => $r->cashier?->name,
                'created_at' => $r->created_at?->toIso8601String(),
            ]);

        return Inertia::render('refills/index', ['refills' => $refills, 'counterRefills' => $counter]);
    }

    public function show(RentalRequest $rentalRequest)
    {
        abort_unless($rentalRequest->request_type === 'refill' && $rentalRequest->source_rental_id, 404);

        $rentalRequest->load(['customer', 'paymentReviewer:id,name', 'assignedTank.type', 'sourceRental.rentalRequest', 'deliveryTasks.rider:id,name']);
        $source = $rentalRequest->sourceRental;
        $task = $rentalRequest->deliveryTasks->last();

        return Inertia::render('refills/show', [
            'refill' => $rentalRequest,
            'tank' => [
                'tank_id' => $rentalRequest->assigned_tank_id,
                'tank_type' => $rentalRequest->tank_type,
                'tank_size' => $rentalRequest->tank_size,
                'image' => $rentalRequest->assignedTank?->type?->image_url ?? $rentalRequest->assignedTank?->artwork_url,
            ],
            'sourceRental' => $source ? [
                'id' => $source->id,
                'request_id' => $source->rental_request_id,
                'tracking_number' => $source->rentalRequest?->tracking_number,
                'start_date' => $source->start_date?->toDateString(),
                'end_date' => $source->end_date?->toDateString(),
                'status' => $source->status,
            ] : null,
            'task' => $task ? [
                'type' => $task->type,
                'status' => $task->status,
                'rider' => $task->rider?->name,
            ] : null,
            'billing' => $rentalRequest->getBillingSummary(),
            'collection' => $rentalRequest->collection(),
        ]);
    }
}
