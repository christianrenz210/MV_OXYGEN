<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use App\Models\Customer;
use App\Models\Transaction;
use Inertia\Inertia;
use Carbon\Carbon;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Auth;
use App\Rules\PhilippineMobileNumber;
use Illuminate\Support\Facades\Log;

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
     * Get tanks due for return (rented more than 7 days ago without return transaction)
     */
    private function getTanksDueForReturn()
    {
        $sevenDaysAgo = Carbon::now()->subDays(7);
        
        // Get all 'Rent' transactions from the last 30 days that are older than 7 days
        $rentTransactions = Transaction::with('customer')
            ->where('transaction_type', 'Rent')
            ->where('transaction_date', '>=', Carbon::now()->subDays(30))
            ->where('transaction_date', '<=', $sevenDaysAgo)
            ->orderBy('transaction_date', 'asc')
            ->get();
        
        $tanksDue = [];
        foreach ($rentTransactions as $transaction) {
            // Check if there's a corresponding 'Returned' transaction for this tank and customer
            $hasReturn = Transaction::where('customer_id', $transaction->customer_id)
                ->where('tank_id', $transaction->tank_id)
                ->where('transaction_type', 'Returned')
                ->where('transaction_date', '>=', $transaction->transaction_date)
                ->exists();
            
            if (!$hasReturn) {
                $tanksDue[] = [
                    'id' => $transaction->id,
                    'customer_id' => $transaction->customer_id,
                    'customer_name' => $transaction->customer->name,
                    'tank_id' => $transaction->tank_id,
                    'days_overdue' => Carbon::parse($transaction->transaction_date)->diffInDays(Carbon::now()),
                    'rental_date' => $transaction->transaction_date,
                    'created_at' => $transaction->created_at,
                ];
            }
        }
        
        return $tanksDue;
    }

    /**
     * Build a paginated customer page (chunked load instead of fetching everything).
     */
    private function buildCustomerPage(Request $request): array
    {
        $perPage = 15;
        $search = $request->get('search');
        $status = $request->get('status');

        $query = Customer::where('name', '!=', 'Admin')
            ->select('id', 'name', 'contact_number', 'address', 'status', 'total_rentals', 'created_at', 'updated_at', 'profile_image')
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
                    ->orWhere('contact_number', 'like', "%{$term}%")
                    ->orWhere('address', 'like', "%{$term}%")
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

        $stats = [
            'total' => (int) $byStatus->sum(),
            'active' => (int) ($byStatus['active'] ?? 0),
            // Inactive means a deliberately disabled account, not a quiet one.
            'inactive' => (int) ($byStatus['inactive'] ?? 0),
            'archived' => (int) ($byStatus['archived'] ?? 0),
            'total_rentals' => \App\Models\RentalRequest::whereIn('status', self::RENTAL_STATUSES)->count(),
        ];

        return [
            'customers' => $customers,
            'recent_transactions' => $allRecentTransactions,
            'stats' => $stats,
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
     * Show the form for creating a new resource.
     */
    public function create()
    {
        //
    }

    /**
     * Store a newly created resource in storage.
     */
    public function store(Request $request)
    {
        // Validate the request data
        $validated = $request->validate([
            // A second account on the same email is blocked at the users table;
            // the name check stops a duplicate Customer row being created for
            // someone who already exists, since the two are matched by name.
            'email' => 'required|email|unique:users,email',
            'name' => 'required|string|max:255|unique:customers,name',
            'contact_number' => [
                'nullable',
                'string',
                'min:10',
                new PhilippineMobileNumber(),
            ],
            'password' => 'required|string|min:8|confirmed',
            'status' => 'required|in:active,inactive',
        ], [
            'email.required' => 'Email address is required.',
            'email.email' => 'Please enter a valid email address.',
            'email.unique' => 'This email address is already registered.',
            'password.required' => 'Password is required.',
            'password.min' => 'Password must be at least 8 characters.',
            'password.confirmed' => 'Password confirmation does not match.',
        ]);

        // Check if email is verified via OTP
        if (!\App\Http\Controllers\OtpController::isEmailVerified($validated['email'], 'customer_creation')) {
            return redirect()->back()
                ->withInput()
                ->withErrors(['error' => 'Email verification required. Please verify your email first.']);
        }

        try {
            // Create customer record
            $customer = Customer::create([
                'name' => $validated['name'],
                'contact_number' => $validated['contact_number'] ?? '',
                'address' => '', // Empty address for now
                'status' => $validated['status'],
                'total_rentals' => 0,
                'join_date' => now(),
                'created_at' => now(),
                'updated_at' => now(),
            ]);

            // Create user account for the customer (using same logic as registration)
            Log::info('Attempting to create user account for customer', [
                'customer_id' => $customer->id,
                'email' => $validated['email'],
                'name' => $validated['name'],
            ]);

            try {
                $user = \App\Models\User::create([
                    'name' => $validated['name'],
                    'email' => $validated['email'],
                    'phone' => $validated['contact_number'] ?? null,
                    'password' => Hash::make($validated['password']),
                    'role' => 'customer',
                    'customer_id' => $customer->id,
                ]);

                Log::info('User account created successfully for customer', [
                    'user_id' => $user->id,
                    'email' => $user->email,
                    'role' => $user->role,
                    'customer_id' => $customer->id,
                    'phone' => $user->phone,
                ]);

                // Verify user was actually saved
                $savedUser = \App\Models\User::find($user->id);
                if (!$savedUser) {
                    Log::error('User was not actually saved to database', [
                        'user_id' => $user->id,
                    ]);
                    throw new \Exception('User was not saved to database');
                }

            } catch (\Exception $e) {
                Log::error('Failed to create user account for customer', [
                    'error' => $e->getMessage(),
                    'file' => $e->getFile(),
                    'line' => $e->getLine(),
                    'customer_id' => $customer->id,
                    'email' => $validated['email'],
                    'trace' => $e->getTraceAsString(),
                ]);

                // Return error response
                return redirect()->back()
                    ->withInput()
                    ->withErrors(['error' => 'Failed to create user account: ' . $e->getMessage()]);
            }

            // Clear OTP verification after successful creation
            \App\Http\Controllers\OtpController::clearEmailVerification($validated['email'], 'customer_creation');

            $page = $this->buildCustomerPage($request);

            return Inertia::render('customer', array_merge($page, [
                'success' => 'Customer successfully added! User account created.',
                'user_id' => $user->id,
                'breadcrumbs' => [
                    ['title' => 'Dashboard', 'href' => '/dashboard'],
                    ['title' => 'Customer Management', 'href' => '/customer']
                ],
                'auth' => [
                    'user' => auth()->user()
                ]
            ]));
        } catch (\Exception $e) {
            Log::error('Failed to create customer', [
                'error' => $e->getMessage(),
                'file' => $e->getFile(),
                'line' => $e->getLine(),
                'trace' => $e->getTraceAsString(),
            ]);

            return redirect()->back()
                ->withInput()
                ->withErrors(['error' => 'Failed to create customer: ' . $e->getMessage()]);
        }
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
                    $remainingBalance = max($totalAmount - $depositAmount, 0);
                    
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
        
        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'contact_number' => [
                'required',
                'string',
                'min:10',
                new PhilippineMobileNumber(),
            ],
            'address' => 'required|string|max:500',
            // The edit dialog offers Archived, so the rule has to accept it.
            'status' => 'required|in:active,inactive,archived',
        ], [
            'contact_number.required' => 'Contact number is required.',
            'contact_number.min' => 'Contact number must be at least 10 characters.',
        ]);

        try {
            $previousStatus = $customer->status;
        $customer->update($validated);
        $this->logStatusChange($customer, $previousStatus, $validated['status'], $request->input('status_reason'));
            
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
        
        try {
            $previousStatus = $customer->status;
            $customer->update(['status' => 'archived']);
            $this->logStatusChange($customer, $previousStatus, 'archived', request('reason'));
            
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
            $customer->update(['status' => 'active']);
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
