<?php

namespace App\Http\Controllers;

use App\Models\RentalRequest;
use App\Models\Rental;
use Inertia\Inertia;
use Illuminate\Support\Facades\Auth;

/**
 * The customer's dashboard: four counts, two quick actions and the last few
 * requests. The full list is on My Rentals and History.
 */
class UserDashboardController extends Controller
{
    /** How many requests "Recent Rental Activity" shows. */
    public const RECENT = 5;

    public function index()
    {
        $user = Auth::user();

        // Find customer record for this user (match by name or contact number)
        $customer = \App\Models\Customer::where('name', $user->name)
            ->when($user->phone, fn ($q) => $q->orWhere('contact_number', $user->phone))
            ->first();

        $customerId = $customer ? $customer->id : null;

        $recent = RentalRequest::where('customer_id', $customerId)
            ->latest()
            ->take(self::RECENT)
            ->get()
            ->map(fn (RentalRequest $r) => [
                'id' => $r->id,
                'rental_no' => $r->tracking_number ?: '#' . $r->id,
                'tank_type' => $r->tank_type,
                'quantity' => (int) $r->quantity,
                'requested_at' => $r->created_at?->toIso8601String(),
                'due_date' => $r->end_date?->toDateString(),
                'status' => $r->status,
                'due_soon' => $r->isDueSoon(),
                'overdue' => $r->isOverdue(),
            ]);

        // Out with the customer (or about to be) and due back within three
        // days, or already past the return date.
        $inUse = RentalRequest::where('customer_id', $customerId)
            ->whereIn('status', RentalRequest::ACTIVE_STATUSES)
            ->get();
        $overdue = $inUse->filter->isOverdue()->count();
        $dueSoon = $inUse->filter->isDueSoon()->count();

        $stats = [
            'pending_requests' => RentalRequest::where('customer_id', $customerId)->where('status', 'pending')->count(),
            'active_rentals' => Rental::where('customer_id', $customerId)->where('status', 'active')->count(),
            'due_soon' => $dueSoon,
            'overdue' => $overdue,
            'due_soon_overdue' => $dueSoon + $overdue,
            'completed_rentals' => Rental::where('customer_id', $customerId)->where('status', 'completed')->count(),
        ];

        return Inertia::render('user/dashboard', [
            'breadcrumbs' => [
                ['title' => 'Dashboard', 'href' => '/user/dashboard']
            ],
            'firstName' => $user->first_name ?: (explode(' ', trim((string) $user->name))[0] ?: $user->name),
            'recentRentals' => $recent,
            'stats' => $stats,
        ]);
    }
}
