<?php

namespace App\Http\Middleware;

use Illuminate\Foundation\Inspiring;
use Illuminate\Http\Request;
use Inertia\Middleware;
use App\Models\Customer;
use App\Models\RentalRequest;

class HandleInertiaRequests extends Middleware
{
    /**
     * The root template that's loaded on the first page visit.
     *
     * @see https://inertiajs.com/server-side-setup#root-template
     *
     * @var string
     */
    protected $rootView = 'app';

    /**
     * Determines the current asset version.
     *
     * @see https://inertiajs.com/asset-versioning
     */
    public function version(Request $request): ?string
    {
         return parent::version($request);
    }

    /**
     * Define the props that are shared by default.
     *
     * @see https://inertiajs.com/shared-data
     *
     * @return array<string, mixed>
     */
    public function share(Request $request): array
    {
        [$message, $author] = str(Inspiring::quotes()->random())->explode('-');

        $billingInfo = [];
        $totalOutstandingBalance = 0;

        if ($request->user()) {
            $customer = Customer::where('name', $request->user()->name)->first();

            if ($customer) {
                $approvedRentals = RentalRequest::with(['rental'])
                    ->where('customer_id', $customer->id)
                    ->where('status', 'approved')
                    ->get();

                foreach ($approvedRentals as $rentalRequest) {
                    if ($rentalRequest->rental) {
                        $rental = $rentalRequest->rental;
                        $totalAmount = $rental->total_amount ?? 0;
                        $depositAmount = $rental->deposit_amount ?? 0;
                        $remainingBalance = max($totalAmount - $depositAmount, 0);

                        if ($remainingBalance > 0) {
                            $billingInfo[] = [
                                'rental_request_id' => $rentalRequest->id,
                                'tank_type' => $rentalRequest->tank_type,
                                'total_amount' => $totalAmount,
                                'deposit_amount' => $depositAmount,
                                'remaining_balance' => $remainingBalance,
                                'status' => $rentalRequest->status,
                                'pickup_date' => $rental->pickup_date,
                            ];
                        }
                    }
                }
                $totalOutstandingBalance = array_sum(array_column($billingInfo, 'remaining_balance'));
            }
        }

        // Low stock is a standing operational warning, so the header carries it
        // on every page rather than only the inventory screen. Staff only —
        // a customer has no action to take and no business seeing stock levels.
        $lowStock = ['count' => 0, 'threshold' => (int) config('tanks.low_stock_threshold', 10), 'tanks' => []];

        if ($request->user() && in_array($request->user()->role, ['admin', 'cashier'], true)) {
            // Counted from the cylinders on the shelf, per type.
            $lowStockTanks = app(\App\Services\TankInventory::class)->stockLines()
                ->filter(fn ($line) => $line['quantity'] <= $lowStock['threshold'])
                ->sortBy('quantity')
                ->map(fn ($line) => [
                    'tank_type' => $line['tank_type'],
                    'quantity' => $line['quantity'],
                ]);

            $lowStock['count'] = $lowStockTanks->count();
            $lowStock['tanks'] = $lowStockTanks->values();
        }

        return array_merge(parent::share($request), [
            'name' => config('app.name'),
            'quote' => ['message' => trim($message), 'author' => trim($author)],
            'auth' => [
                'user' => $request->user(),
            ],
            'flash' => [
                'success' => $request->session()->get('success'),
                'error' => $request->session()->get('error'),
                'new_request_id' => $request->session()->get('new_request_id'),
                'new_tracking_number' => $request->session()->get('new_tracking_number'),
                // Paying the remaining balance shows a receipt with this id (user/rentals/show).
                'transaction_id' => $request->session()->get('transaction_id'),
                // Just signed in: { new, name } for the welcome modal.
                'welcome' => $request->session()->get('welcome'),
            ],
            'billingInfo' => $billingInfo,
            'totalOutstandingBalance' => $totalOutstandingBalance,
            // Every GCash payment point uses the same receipt checks, so the
            // settings are shared with all pages rather than per controller.
            'gcash' => [
                'merchantKeywords' => config('gcash.merchant_keywords'),
                'enforceMerchant' => config('gcash.enforce_merchant'),
            ],
            'lowStock' => $lowStock,
            // The admin sidebar's count beside Rentals: requests waiting for
            // review, the same number as the dashboard's "Pending Rental Requests".
            // A cashier's shift still open, so logging out can warn that it
            // does not end the shift (open-shift-warning.tsx).
            'openShift' => fn () => $request->user()?->role === 'cashier'
                && ($shift = \App\Models\CashierShift::openFor($request->user()))
                ? ['code' => $shift->code, 'started_at' => $shift->started_at?->timezone('Asia/Manila')->format('M j, g:i A')]
                : null,
            'navCounts' => fn () => $request->user()?->isAdmin()
                ? ['pendingRentals' => RentalRequest::where('status', 'pending')->count()]
                : null,
            // "Was this you?" for a customer signed in on another device, and
            // the new-password step after "No". The modal also polls; this
            // makes it appear on the very next page as well.
            // A login code waiting on another device shows here too.
            'loginAlert' => fn () => \App\Http\Controllers\LoginAlertController::state($request),
            // Admin → Security → "Block Inspect": whether the page turns off the
            // Inspect / View Source shortcuts and the right-click menu.
            'blockInspect' => fn () => \App\Models\SecuritySetting::blocksInspect(),
            // Where the "Something went wrong" modal sends this visitor.
            'serverError' => fn () => \App\Services\ServerErrorPage::destinations($request),
        ]);
    }
}
