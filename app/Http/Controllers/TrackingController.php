<?php

namespace App\Http\Controllers;

use App\Models\Activity;
use App\Models\RentalRequest;
use App\Models\Sale;
use Inertia\Inertia;
use Illuminate\Http\Request;

class TrackingController extends Controller
{
    public function show(Request $request, string $trackingNumber)
    {
        $rentalRequest = RentalRequest::where('tracking_number', $trackingNumber)->first();
        $sale = $rentalRequest ? null : Sale::where('tracking_number', $trackingNumber)->first();

        if ($request->query('json')) {
            return $this->jsonResponse($rentalRequest, $sale, $trackingNumber);
        }

        if (!$rentalRequest && !$sale) {
            return Inertia::render('track-result', [
                'not_found' => true,
                'tracking_number' => $trackingNumber,
            ]);
        }

        if ($rentalRequest) {
            $activities = Activity::where('rental_request_id', $rentalRequest->id)
                ->orderBy('created_at', 'asc')
                ->get(['action', 'description', 'created_at']);

            $orderData = $this->buildRentalData($rentalRequest, $activities);
        } else {
            $orderData = $this->buildSaleData($sale);
        }

        return Inertia::render('track-result', [
            'order' => $orderData,
            'not_found' => false,
            'tracking_number' => $trackingNumber,
        ]);
    }

    public function lookup(Request $request)
    {
        $trackingNumber = $request->query('q');
        if (!$trackingNumber) {
            return response()->json(['not_found' => true, 'message' => 'No tracking number provided.']);
        }

        $rentalRequest = RentalRequest::where('tracking_number', $trackingNumber)->first();
        $sale = $rentalRequest ? null : Sale::where('tracking_number', $trackingNumber)->first();

        return $this->jsonResponse($rentalRequest, $sale, $trackingNumber);
    }

    private function jsonResponse($rentalRequest, $sale, string $trackingNumber)
    {
        if (!$rentalRequest && !$sale) {
            return response()->json([
                'not_found' => true,
                'tracking_number' => $trackingNumber,
            ]);
        }

        if ($rentalRequest) {
            $activities = Activity::where('rental_request_id', $rentalRequest->id)
                ->orderBy('created_at', 'asc')
                ->get(['action', 'description', 'created_at']);

            return response()->json([
                'order' => $this->buildRentalData($rentalRequest, $activities),
                'not_found' => false,
                'tracking_number' => $trackingNumber,
            ]);
        }

        return response()->json([
            'order' => $this->buildSaleData($sale),
            'not_found' => false,
            'tracking_number' => $trackingNumber,
        ]);
    }

    private function buildRentalData($rentalRequest, $activities): array
    {
        $rentalData = [
            'order_type' => 'rental',
            'id' => $rentalRequest->id,
            'tracking_number' => $rentalRequest->tracking_number,
            'tank_type' => $rentalRequest->tank_type,
            'status' => $rentalRequest->status,
            'pickup_type' => $rentalRequest->fulfillment_method ?? ($rentalRequest->delivery_address ? 'delivery' : 'pickup'),
            'created_at' => $rentalRequest->created_at,
            'activities' => $activities,
        ];

        if ($rentalRequest->delivery_address) {
            $rentalData['delivery_location'] = [
                'lat' => $rentalRequest->delivery_lat,
                'lng' => $rentalRequest->delivery_lng,
                'address' => $rentalRequest->delivery_address,
            ];
        }

        if ($rentalRequest->pickup_address) {
            $rentalData['pickup_location'] = [
                'lat' => $rentalRequest->pickup_lat,
                'lng' => $rentalRequest->pickup_lng,
                'address' => $rentalRequest->pickup_address,
            ];
        }

        return $rentalData;
    }

    private function buildSaleData($sale): array
    {
        return [
            'order_type' => 'sale',
            'id' => $sale->id,
            'tracking_number' => $sale->tracking_number,
            'customer_name' => $sale->customer_name,
            'total_amount' => (float) $sale->total_amount,
            'payment_method' => $sale->payment_method,
            'items' => $sale->items,
            'status' => $sale->status,
            'created_at' => $sale->created_at,
            'user_id' => $sale->user_id,
        ];
    }
}
