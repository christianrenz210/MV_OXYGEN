<?php

namespace App\Http\Controllers;

use App\Models\Activity;
use App\Models\Notification;
use App\Models\RentalRequest;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Inertia\Inertia;
use Inertia\Response;

class RiderController extends Controller
{
    /**
     * Display the logged-in rider's assigned deliveries.
     */
    public function index(): Response
    {
        $rider = auth()->user();

        if (!$rider || !$rider->isRider()) {
            abort(403, 'Only delivery riders can access the rider dashboard.');
        }

        $deliveries = RentalRequest::with(['customer:id,name,contact_number,address', 'rider:id,name'])
            ->where('rider_id', $rider->id)
            ->orderByRaw("FIELD(status, 'approved', 'in_transit') DESC")
            ->orderBy('created_at', 'desc')
            ->get()
            ->map(function ($request) {
                return [
                    'id' => $request->id,
                    'request_type' => $request->request_type,
                    'tank_type' => $request->tank_type,
                    'quantity' => $request->quantity,
                    'status' => $request->status,
                    'tracking_number' => $request->tracking_number,
                    'address' => $request->delivery_address ?? $request->address,
                    'delivery_address' => $request->delivery_address,
                    'delivery_lat' => $request->delivery_lat,
                    'delivery_lng' => $request->delivery_lng,
                    'customer_name' => $request->customer?->name,
                    'customer_phone' => $request->customer?->contact_number ?? $request->contact_number,
                    'created_at' => $request->created_at?->toDateTimeString(),
                    'updated_at' => $request->updated_at?->toDateTimeString(),
                ];
            });

        return Inertia::render('rider/dashboard', [
            'deliveries' => $deliveries,
            'rider' => [
                'id' => $rider->id,
                'name' => $rider->name,
                'email' => $rider->email,
            ],
            'auth' => [
                'user' => $rider,
            ],
        ]);
    }

    /**
     * Mark an assigned delivery as in transit (start delivery).
     */
    public function startDelivery(RentalRequest $rentalRequest)
    {
        $rider = auth()->user();

        $this->authorizeRider($rentalRequest, $rider);

        if (!in_array($rentalRequest->status, ['approved', 'in_transit'])) {
            return redirect()->back()->with('error', 'This order cannot be started for delivery.');
        }

        $rentalRequest->update(['status' => 'in_transit']);

        Activity::create([
            'user_id' => $rider->id,
            'customer_id' => $rentalRequest->customer_id,
            'rental_request_id' => $rentalRequest->id,
            'action' => 'delivery_started',
            'description' => "Rider {$rider->name} started delivery for {$rentalRequest->tank_type} to {$rentalRequest->customer?->name}",
            'type' => 'info',
        ]);

        $this->notifyCustomer($rentalRequest, 'Out for Delivery', "Your delivery for {$rentalRequest->tank_type} is now out for delivery.");

        return redirect()->back()->with('success', 'Delivery started.');
    }

    /**
     * Mark an assigned delivery as delivered and capture proof of delivery (POD).
     */
    public function deliver(Request $request, RentalRequest $rentalRequest)
    {
        $rider = auth()->user();

        $this->authorizeRider($rentalRequest, $rider);

        if ($rentalRequest->status !== 'in_transit' && $rentalRequest->status !== 'approved') {
            return redirect()->back()->with('error', 'This order cannot be marked as delivered.');
        }

        $validated = $request->validate([
            'pod_signed_by' => 'required|string|max:255',
            'pod_notes' => 'nullable|string|max:2000',
            'pod_photo' => 'nullable|image|mimes:jpeg,png,jpg,gif,webp|max:10240',
        ]);

        $updateData = [
            'status' => 'delivered',
            'pod_signed_by' => $validated['pod_signed_by'],
            'pod_notes' => $validated['pod_notes'] ?? null,
            'pod_delivered_at' => now(),
        ];

        if ($request->hasFile('pod_photo')) {
            if (!Storage::disk('public')->exists('pod-photos')) {
                Storage::disk('public')->makeDirectory('pod-photos');
            }
            $filename = 'pod_' . $rentalRequest->id . '_' . time() . '.' . $request->file('pod_photo')->extension();
            $path = $request->file('pod_photo')->storeAs('pod-photos', $filename, 'public');
            $updateData['pod_photo'] = $path;
        }

        $rentalRequest->update($updateData);

        if ($rentalRequest->rental) {
            $rentalRequest->rental->update([
                'status' => 'active',
                'pickup_date' => $rentalRequest->rental->pickup_date ?? now(),
            ]);
        }

        Activity::create([
            'user_id' => $rider->id,
            'customer_id' => $rentalRequest->customer_id,
            'rental_request_id' => $rentalRequest->id,
            'action' => 'delivery_completed',
            'description' => "Rider {$rider->name} delivered {$rentalRequest->tank_type} to {$rentalRequest->customer?->name} (received by {$validated['pod_signed_by']})",
            'type' => 'success',
        ]);

        $this->notifyCustomer($rentalRequest, 'Delivery Complete', "Your delivery for {$rentalRequest->tank_type} has been delivered.");

        return redirect()->back()->with('success', 'Order marked as delivered with proof of delivery.');
    }

    /**
     * Update the live location of the rider for an active delivery.
     */
    public function updateLocation(Request $request, RentalRequest $rentalRequest)
    {
        $rider = auth()->user();

        $this->authorizeRider($rentalRequest, $rider);

        $validated = $request->validate([
            'lat' => 'required|numeric|between:-90,90',
            'lng' => 'required|numeric|between:-180,180',
        ]);

        $rentalRequest->update([
            'current_lat' => $validated['lat'],
            'current_lng' => $validated['lng'],
            'location_updated_at' => now(),
        ]);

        return response()->json(['success' => true]);
    }

    /**
     * Ensure the given rider owns (is assigned to) the delivery.
     */
    private function authorizeRider(RentalRequest $rentalRequest, $rider): void
    {
        if (!$rider || !$rider->isRider()) {
            abort(403, 'Unauthorized.');
        }

        if ($rentalRequest->rider_id !== $rider->id) {
            abort(403, 'This order is not assigned to you.');
        }
    }

    private function notifyCustomer(RentalRequest $rentalRequest, string $title, string $message): void
    {
        $customerUser = $rentalRequest->customer
            ? User::where('name', $rentalRequest->customer->name)->first()
            : null;

        if ($customerUser) {
            Notification::create([
                'user_id' => $customerUser->id,
                'type' => 'info',
                'title' => $title,
                'message' => $message,
                'link' => "/user/rentals/{$rentalRequest->id}",
                'read' => false,
            ]);
        }
    }
}
