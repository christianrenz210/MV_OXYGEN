<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use App\Models\Customer;
use App\Models\Transaction;
use Inertia\Inertia;
use Carbon\Carbon;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Auth;
use App\Rules\PersonName;
use App\Rules\PhilippineMobileNumber;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\Rule;

class CustomerController extends Controller
{
    /**
     * Rental request statuses that count as a real rental for a customer.
     * Everything except a request that was never granted.
     */
    private const RENTAL_STATUSES = [
        'approved', 'preparing', 'in_transit', 'delivered', 'completed',
    ];

    /**
     * Build a paginated customer page (chunked load instead of fetching everything).
     */
    private function buildCustomerPage(Request $request): array
    {
        $perPage = 15;
        $search = $request->get('search');
        $status = $request->get('status');

        $query = Customer::where('name', '!=', 'Admin')
            ->select(
                'id', 'name', 'first_name', 'middle_name', 'last_name', 'suffix',
                'account_source', 'contact_number', 'address',
                'house_no', 'street', 'barangay', 'municipality', 'province',
                'status', 'status_reason', 'total_rentals',
                'created_at', 'updated_at', 'profile_image',
            )
            ->with(['user:id,name,email,phone,role,profile_image,status,updated_at', 'rentalRequests' => function ($q) {
                $q->whereNotNull('address')->orderBy('created_at', 'desc')->limit(1);
            }])
            // Counted in SQL rather than a query per row, and over every status
            // that represents a real rental. Counting only 'approved' undercounts
            // every customer whose tank has since been delivered or returned.
            ->withCount([
                'rentalRequests as total_rentals_count' => function ($q) {
                    $q->whereIn('status', self::RENTAL_STATUSES);
                },
                'rentalRequests as active_rentals_count' => function ($q) {
                    $q->whereIn('status', \App\Models\RentalRequest::ACTIVE_STATUSES);
                },
                'rentalRequests as overdue_rentals_count' => function ($q) {
                    $q->whereIn('status', \App\Models\RentalRequest::ACTIVE_STATUSES)
                        ->whereNotNull('end_date')
                        ->whereDate('end_date', '<', today());
                },
            ]);

        if ($search) {
            $term = trim($search);
            // Customer ID is displayed as #0007, so accept that shape too.
            $idTerm = ltrim(ltrim($term, '#'), '0');

            $query->where(function ($q) use ($term, $idTerm) {
                $q->where('name', 'like', "%{$term}%")
                    // The parts are searched too, so "dela cruz" still matches
                    // when only the surname field was filled in.
                    ->orWhere('first_name', 'like', "%{$term}%")
                    ->orWhere('last_name', 'like', "%{$term}%")
                    ->orWhere('contact_number', 'like', "%{$term}%")
                    ->orWhere('address', 'like', "%{$term}%")
                    ->orWhere('barangay', 'like', "%{$term}%")
                    ->orWhere('municipality', 'like', "%{$term}%")
                    // Email lives on the linked user account, not on customers.
                    ->orWhereHas('user', function ($u) use ($term) {
                        $u->where('email', 'like', "%{$term}%");
                    });

                if ($idTerm !== '' && ctype_digit($idTerm)) {
                    $q->orWhere('id', (int) $idTerm);
                }
            });
        }

        if ($status && in_array($status, ['active', 'inactive', 'archived'])) {
            $query->where('status', $status);
        }

        // Online Account / Walk-in Record
        $source = $request->get('source');

        if ($source && in_array($source, Customer::SOURCES, true)) {
            $query->where('account_source', $source);
        }

        // Has Active Rental / Overdue / No Active Rental
        $rental = $request->get('rental');
        $activeStatuses = \App\Models\RentalRequest::ACTIVE_STATUSES;

        if ($rental === 'active') {
            $query->whereHas('rentalRequests', fn ($q) => $q->whereIn('status', $activeStatuses));
        } elseif ($rental === 'overdue') {
            $query->whereHas('rentalRequests', fn ($q) => $q->whereIn('status', $activeStatuses)
                ->whereNotNull('end_date')
                ->whereDate('end_date', '<', today()));
        } elseif ($rental === 'none') {
            $query->whereDoesntHave('rentalRequests', fn ($q) => $q->whereIn('status', $activeStatuses));
        }

        $customers = $query->orderBy('created_at', 'desc')->paginate($perPage)->withQueryString();

        $allRecentTransactions = [];
        $customers->getCollection()->each(function ($customer) use (&$allRecentTransactions) {
            // Latest delivery address from rental requests
            $latestRentalRequest = $customer->rentalRequests->first();
            $customer->delivery_address = ($latestRentalRequest && $latestRentalRequest->address)
                ? $latestRentalRequest->address
                : $customer->address;

            // Comes from withCount above; the stored column is not maintained.
            $customer->total_rentals = (int) ($customer->total_rentals_count ?? 0);
            $customer->active_rentals = (int) ($customer->active_rentals_count ?? 0);
            $customer->has_overdue = ((int) ($customer->overdue_rentals_count ?? 0)) > 0;

            $recentTransactions = $customer->transactions()
                ->orderBy('transaction_date', 'desc')
                ->take(10)
                ->get();

            foreach ($recentTransactions as $transaction) {
                $allRecentTransactions[] = [
                    'id' => $transaction->id,
                    'customer_id' => $customer->id,
                    'customer_name' => $customer->name,
                    // transactions.tank_id historically stored the tank TYPE, so
                    // the physical cylinder is resolved from the rental request.
                    'tank_id' => $transaction->physical_tank_id,
                    'tank_type' => $transaction->tank_id,
                    'transaction_type' => $transaction->transaction_type,
                    'transaction_date' => $transaction->transaction_date,
                    'created_at' => $transaction->created_at,
                ];
            }
        });

        usort($allRecentTransactions, function ($a, $b) {
            return strcmp($b['transaction_date'], $a['transaction_date']);
        });

        // Counted in one grouped query, and across the whole directory rather
        // than the page currently loaded.
        $byStatus = Customer::where('name', '!=', 'Admin')
            ->selectRaw('status, COUNT(*) as total')
            ->groupBy('status')
            ->pluck('total', 'status');

        $bySource = Customer::where('name', '!=', 'Admin')
            ->selectRaw('account_source, COUNT(*) as total')
            ->groupBy('account_source')
            ->pluck('total', 'account_source');

        $stats = [
            'total' => (int) $byStatus->sum(),
            'active' => (int) ($byStatus['active'] ?? 0),
            // Inactive means a deliberately disabled account, not a quiet one.
            'inactive' => (int) ($byStatus['inactive'] ?? 0),
            'archived' => (int) ($byStatus['archived'] ?? 0),
            'online' => (int) ($bySource[Customer::SOURCE_ONLINE] ?? 0),
            'walk_in' => (int) ($bySource[Customer::SOURCE_WALK_IN] ?? 0),
            'total_rentals' => \App\Models\RentalRequest::whereIn('status', self::RENTAL_STATUSES)->count(),
        ];

        return [
            'customers' => $customers,
            'recent_transactions' => $allRecentTransactions,
            'stats' => $stats,
            // Shared so the reason dropdown and the validation rule cannot drift.
            'status_reasons' => Customer::STATUS_REASONS,
            'filters' => [
                'search' => $search,
                'status' => $status,
                'source' => $source,
                'rental' => $rental,
            ],
        ];
    }

    /**
     * Display a listing of the resource.
     */
    public function index(Request $request)
    {
        $data = $this->buildCustomerPage($request);

        return Inertia::render('customer', array_merge($data, [
            'breadcrumbs' => [
                ['title' => 'Dashboard', 'href' => '/dashboard'],
                ['title' => 'Customer Management', 'href' => '/customer']
            ],
            'auth' => [
                'user' => auth()->user()
            ]
        ]));
    }

    /**
     * Write a customer status change to the activity log.
     *
     * Records the old and new status, who did it, when, and the reason, so a
     * deactivation can be accounted for later. Activities already carry a
     * nullable customer_id, so no schema change is needed.
     */
    private function logStatusChange(Customer $customer, string $from, string $to, ?string $reason = null): void
    {
        if ($from === $to) {
            return;
        }

        $description = "Customer {$customer->name} status changed from {$from} to {$to}";
        if ($reason) {
            $description .= " — reason: {$reason}";
        }

        \App\Models\Activity::create([
            'user_id' => auth()->id(),
            'customer_id' => $customer->id,
            'action' => 'customer_status_changed',
            'description' => $description,
            'type' => 'customer',
            'ip_address' => request()->ip(),
            'user_agent' => request()->userAgent(),
        ]);
    }

    /**
     * Display the specified resource.
     */
    public function show(string $id)
    {
        $customer = Customer::with([
            'user:id,name,email,phone,role,status',
            'transactions' => fn ($q) => $q->orderByDesc('transaction_date')->limit(25),
            'rentalRequests' => fn ($q) => $q->orderByDesc('created_at'),
        ])->findOrFail($id);

        $customer->total_rentals = $customer->rentalRequests
            ->whereIn('status', self::RENTAL_STATUSES)
            ->count();

        return Inertia::render('customer/show', [
            'customer' => $customer,
            'statusHistory' => \App\Models\Activity::where('customer_id', $customer->id)
                ->where('action', 'customer_status_changed')
                ->latest()
                ->limit(20)
                ->get(),
            'breadcrumbs' => [
                ['title' => 'Dashboard', 'href' => '/dashboard'],
                ['title' => 'Customers', 'href' => '/customer'],
                ['title' => $customer->name, 'href' => "/customer/{$id}"],
            ],
            'auth' => ['user' => auth()->user()],
        ]);
    }

    /**
     * Show the form for editing the specified resource.
     */
    public function edit(string $id)
    {
        $customer = Customer::with(['user:id,name,email,phone,role,profile_image,status,updated_at', 'rentalRequests' => function ($query) {
            $query->whereNotNull('address')->orderBy('created_at', 'desc')->limit(1);
        }, 'rentalRequests.rental'])->findOrFail($id);
        
        // Get customer's latest delivery address from rental requests
        $latestRentalRequest = $customer->rentalRequests->first();
        if ($latestRentalRequest && $latestRentalRequest->address) {
            $customer->delivery_address = $latestRentalRequest->address;
        } else {
            $customer->delivery_address = $customer->address;
        }
        
        // Calculate billing information
        $billingInfo = [];
        if ($customer->rentalRequests) {
            foreach ($customer->rentalRequests as $request) {
                if ($request->rental && $request->status === 'approved') {
                    $rental = $request->rental;
                    $totalAmount = $rental->total_amount ?? 0;
                    $depositAmount = $rental->deposit_amount ?? 0;
                    $remainingBalance = $rental->payment_type === 'deposit' ? 0.0 : max($totalAmount - $depositAmount, 0);
                    
                    // Show all approved rentals, regardless of remaining balance
                    $billingInfo[] = [
                        'rental_request_id' => $request->id,
                        'tank_type' => $request->tank_type,
                        'total_amount' => $totalAmount,
                        'deposit_amount' => $depositAmount,
                        'remaining_balance' => $remainingBalance,
                        'status' => $request->status,
                        'pickup_date' => $rental->pickup_date,
                    ];
                }
            }
        }
        
        $customerData = $customer->toArray();
        $customerData['billing_info'] = $billingInfo;
        $customerData['total_outstanding_balance'] = array_sum(array_column($billingInfo, 'remaining_balance'));
        
        return response()->json($customerData);
    }

    /**
     * Update the specified resource in storage.
     */
    public function update(Request $request, string $id)
    {
        $customer = Customer::findOrFail($id);
        
        // A status change has to be accounted for; leaving it alone does not.
        $statusIsChanging = $request->input('status') !== $customer->status;

        $validated = $request->validate([
            'first_name' => ['required', 'string', 'max:100', new PersonName()],
            'middle_name' => ['nullable', 'string', 'max:100', new PersonName()],
            'last_name' => ['required', 'string', 'max:100', new PersonName()],
            'suffix' => ['nullable', 'string', Rule::in(PersonName::SUFFIXES)],

            'contact_number' => [
                'required',
                'string',
                'min:10',
                new PhilippineMobileNumber(),
            ],

            'house_no' => ['nullable', 'string', 'max:100', new \App\Rules\AddressPart(\App\Rules\AddressPart::HOUSE)],
            'street' => ['nullable', 'string', 'max:150', new \App\Rules\AddressPart(\App\Rules\AddressPart::STREET)],
            'barangay' => 'nullable|string|max:150',
            'municipality' => 'required|string|max:150',
            'province' => 'nullable|string|max:150',

            // The edit dialog offers Archived, so the rule has to accept it.
            'status' => 'required|in:active,inactive,archived',
            'status_reason' => [
                Rule::requiredIf($statusIsChanging),
                'nullable',
                'string',
                'max:255',
            ],
        ], [
            'contact_number.required' => 'Contact number is required.',
            'contact_number.min' => 'Contact number must be at least 10 characters.',
            'first_name.required' => 'First name is required.',
            'last_name.required' => 'Last name is required.',
            'municipality.required' => 'Municipality is required.',
            'status_reason.required' => 'A reason is required when changing the account status.',
        ]);

        // Renaming must not collide with another customer, since customers and
        // users are matched on the composed name.
        $fullName = Customer::composeName(
            $validated['first_name'],
            $validated['middle_name'] ?? null,
            $validated['last_name'],
            $validated['suffix'] ?? null,
        );

        if (Customer::where('name', $fullName)->where('id', '!=', $customer->id)->exists()) {
            return redirect()->back()
                ->withInput()
                ->withErrors(['last_name' => "Another customer named {$fullName} already exists."]);
        }

        try {
            $previousStatus = $customer->status;
            $previousName = $customer->name;

            $customer->update($validated);

            // Keep the linked login in step with the renamed customer.
            if ($customer->name !== $previousName) {
                \App\Models\User::where('name', $previousName)->update(['name' => $customer->name]);
            }

            $this->logStatusChange($customer, $previousStatus, $validated['status'], $validated['status_reason'] ?? null);
            
            $page = $this->buildCustomerPage($request);

            return Inertia::render('customer', array_merge($page, [
                'success' => 'Customer successfully updated!',
                'breadcrumbs' => [
                    ['title' => 'Dashboard', 'href' => '/dashboard'],
                    ['title' => 'Customer Management', 'href' => '/customer'],
                    ['title' => 'Edit Customer', 'href' => "/customer/{$id}/edit"]
                ],
                'auth' => [
                    'user' => auth()->user()
                ]
            ]));
        } catch (\Exception $e) {
            return redirect()->back()
                ->withInput()
                ->withErrors(['error' => 'Failed to update customer. Please try again.']);
        }
    }

    /**
     * Archive the specified customer.
     */
    public function archive(string $id)
    {
        $customer = Customer::findOrFail($id);

        // Archiving is a deactivation, so it has to carry a reason.
        $validated = request()->validate([
            'reason' => 'required|string|max:255',
        ], [
            'reason.required' => 'Select a reason for archiving this customer.',
        ]);

        try {
            $previousStatus = $customer->status;
            $customer->update([
                'status' => 'archived',
                'status_reason' => $validated['reason'],
            ]);
            $this->logStatusChange($customer, $previousStatus, 'archived', $validated['reason']);
            
            // Archive associated user account
            \App\Models\User::where('name', $customer->name)->update(['status' => 'archived']);
            
            $page = $this->buildCustomerPage(request());

            return Inertia::render('customer', array_merge($page, [
                'success' => 'Customer successfully archived!',
                'breadcrumbs' => [
                    ['title' => 'Dashboard', 'href' => '/dashboard'],
                    ['title' => 'Customer Management', 'href' => '/customer']
                ],
                'auth' => [
                    'user' => auth()->user()
                ]
            ]));
        } catch (\Exception $e) {
            return redirect()->back()
                ->withInput()
                ->withErrors(['error' => 'Failed to archive customer. Please try again.']);
        }
    }

    /**
     * Restore the specified archived customer.
     */
    public function restore(string $id)
    {
        $customer = Customer::findOrFail($id);
        
        try {
            $previousStatus = $customer->status;
            // Restoring clears the reason the account was taken out of service.
            $customer->update(['status' => 'active', 'status_reason' => null]);
            $this->logStatusChange($customer, $previousStatus, 'active', request('reason'));
            
            // Restore associated user account
            \App\Models\User::where('name', $customer->name)->update(['status' => 'active']);
            
            $page = $this->buildCustomerPage(request());

            return Inertia::render('customer', array_merge($page, [
                'success' => 'Customer successfully restored!',
                'breadcrumbs' => [
                    ['title' => 'Dashboard', 'href' => '/dashboard'],
                    ['title' => 'Customer Management', 'href' => '/customer']
                ],
                'auth' => [
                    'user' => auth()->user()
                ]
            ]));
        } catch (\Exception $e) {
            return redirect()->back()
                ->withInput()
                ->withErrors(['error' => 'Failed to restore customer. Please try again.']);
        }
    }

    /**
     * Permanently delete the specified customer.
     */
    public function destroy(string $id)
    {
        $customer = Customer::findOrFail($id);

        // Only allow deleting archived customers
        if ($customer->status !== 'archived') {
            return redirect()->back()->withErrors(['error' => 'Only archived customers can be permanently deleted.']);
        }

        // A customer with rental history is a business record. Deleting them
        // would orphan or cascade away rentals that reports and audits rely on,
        // so archiving is the only way to retire them.
        $rentalCount = $customer->rentalRequests()->count();
        if ($rentalCount > 0) {
            return redirect()->back()->withErrors([
                'error' => "{$customer->name} has {$rentalCount} rental record(s) and cannot be permanently deleted. The account stays archived so its history is preserved.",
            ]);
        }

        try {
            // Delete associated user account
            if ($customer->user) {
                $customer->user->delete();
            }

            // Delete the customer (this also cascades transactions if set up)
            $customer->delete();

            return redirect()->route('customer')->with('success', 'Customer permanently deleted!');
        } catch (\Exception $e) {
            return redirect()->back()->withErrors(['error' => 'Failed to delete customer. Please try again.']);
        }
    }
}
