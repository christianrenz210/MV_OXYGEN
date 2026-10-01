<?php

namespace App\Http\Controllers;

use App\Models\PurchaseRequest;
use App\Models\Tank;
use Illuminate\Http\Request;

class PurchaseRequestController extends Controller
{
    /**
     * List open (pending) purchase requests for staff to review and act on.
     */
    public function index()
    {
        $purchaseRequests = PurchaseRequest::with(['tank', 'requestedBy:id,name'])
            ->where('status', 'pending')
            ->orderBy('created_at', 'desc')
            ->get()
            ->map(function ($pr) {
                return [
                    'id' => $pr->id,
                    'tank_type' => $pr->tank_type,
                    'quantity_requested' => $pr->quantity_requested,
                    'requested_by' => $pr->requestedBy?->name,
                    'notes' => $pr->notes,
                    'created_at' => $pr->created_at->format('Y-m-d H:i:s'),
                ];
            });

        return response()->json(['purchaseRequests' => $purchaseRequests]);
    }

    /**
     * Staff clicks "Action" on a low-stock alert to create a purchase request.
     * This never creates a supplier order automatically — a separate, manual
     * step (converting the request into a Purchase Order) is required.
     */
    public function store(Request $request)
    {
        $validated = $request->validate([
            'tank_id' => 'nullable|exists:tanks,id',
            'tank_type' => 'required|string|max:255',
            'quantity_requested' => 'required|integer|min:1',
            'notes' => 'nullable|string|max:1000',
        ]);

        // Inventory sends only the type now (one row per tank type), so tank_id is usually absent.
        $tank = ! empty($validated['tank_id']) ? Tank::find($validated['tank_id']) : Tank::where('tank_type', $validated['tank_type'])->first();

        PurchaseRequest::create([
            'tank_id' => $tank?->id,
            'tank_type' => $validated['tank_type'],
            'quantity_requested' => $validated['quantity_requested'],
            'requested_by' => auth()->id(),
            'status' => 'pending',
            'notes' => $validated['notes'] ?? null,
        ]);

        return redirect()->back()->with('success', 'Purchase request created. A staff member can now convert it into a purchase order.');
    }

    /**
     * Dismiss a purchase request without creating a purchase order.
     */
    public function dismiss(PurchaseRequest $purchaseRequest)
    {
        if ($purchaseRequest->status !== 'pending') {
            return redirect()->back()->with('error', 'This purchase request has already been actioned.');
        }

        $purchaseRequest->update(['status' => 'dismissed']);

        return redirect()->back()->with('success', 'Purchase request dismissed.');
    }

    /**
     * Mark a purchase request as converted once staff has created a matching
     * Purchase Order for it (via the existing Purchase Order creation flow).
     */
    public function convert(Request $request, PurchaseRequest $purchaseRequest)
    {
        if ($purchaseRequest->status !== 'pending') {
            return redirect()->back()->with('error', 'This purchase request has already been actioned.');
        }

        $validated = $request->validate([
            'purchase_order_id' => 'required|exists:purchase_orders,id',
        ]);

        $purchaseRequest->update([
            'status' => 'converted',
            'purchase_order_id' => $validated['purchase_order_id'],
        ]);

        return redirect()->back()->with('success', 'Purchase request linked to purchase order.');
    }
}
