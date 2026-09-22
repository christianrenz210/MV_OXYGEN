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
        // Walk-in records are a counter entry with no login, so the account
        // fields only apply to an online sign-up. Decided first, because it
        // decides which of the rules below are even required.
        $isWalkIn = $request->input('account_source') === Customer::SOURCE_WALK_IN;

        $validated = $request->validate([
            'account_source' => ['required', Rule::in(Customer::SOURCES)],

            'first_name' => 'required|string|max:100',
            'middle_name' => 'nullable|string|max:100',
            'last_name' => 'required|string|max:100',
            'suffix' => 'nullable|string|max:20',

            // A second account on the same email is blocked at the users table;
            // the name check stops a duplicate Customer row being created for
            // someone who already exists, since the two are matched by name.
            'email' => [Rule::requiredIf(! $isWalkIn), 'nullable', 'email', 'unique:users,email'],
            'password' => [Rule::requiredIf(! $isWalkIn), 'nullable', 'string', 'min:8', 'confirmed'],

            'contact_number' => [
                'nullable',
                'string',
                'min:10',
                new PhilippineMobileNumber(),
            ],

            'house_no' => 'nullable|string|max:100',
            'street' => 'nullable|string|max:150',
            'barangay' => 'nullable|string|max:150',
            'municipality' => 'required|string|max:150',
            'province' => 'nullable|string|max:150',

            'status' => 'required|in:active,inactive',
        ], [
            'email.required' => 'Email address is required for an online account.',
            'email.email' => 'Please enter a valid email address.',
            'email.unique' => 'This email address is already registered.',
            'password.required' => 'Password is required for an online account.',
            'password.min' => 'Password must be at least 8 characters.',
            'password.confirmed' => 'Password confirmation does not match.',
            'first_name.required' => 'First name is required.',
            'last_name.required' => 'Last name is required.',
            'municipality.required' => 'Municipality is required.',
        ]);

        // The composed name still has to be unique, since customers and users
        // are matched on it. Checked here rather than with a unique: rule
        // because the value is assembled from four fields.
        $fullName = Customer::composeName(
            $validated['first_name'],
            $validated['middle_name'] ?? null,
            $validated['last_name'],
            $validated['suffix'] ?? null,
        );

        if (Customer::where('name', $fullName)->exists()) {
            return redirect()->back()
                ->withInput()
                ->withErrors(['last_name' => "A customer named {$fullName} already exists."]);
        }

        // Only an online sign-up goes through email verification.
        if (! $isWalkIn && ! \App\Http\Controllers\OtpController::isEmailVerified($validated['email'], 'customer_creation')) {
            return redirect()->back()
                ->withInput()
                ->withErrors(['error' => 'Email verification required. Please verify your email first.']);
        }

        try {
            // Create customer record. The model composes `name` and `address`
            // from the parts, so neither is passed directly.
            $customer = Customer::create([
                'first_name' => $validated['first_name'],
                'middle_name' => $validated['middle_name'] ?? null,
                'last_name' => $validated['last_name'],
                'suffix' => $validated['suffix'] ?? null,
                'account_source' => $validated['account_source'],
                'contact_number' => $validated['contact_number'] ?? '',
                'house_no' => $validated['house_no'] ?? null,
                'street' => $validated['street'] ?? null,
                'barangay' => $validated['barangay'] ?? null,
                'municipality' => $validated['municipality'],
                'province' => $validated['province'] ?? null,
                'status' => $validated['status'],
                'total_rentals' => 0,
                'join_date' => now(),
                'created_at' => now(),
                'updated_at' => now(),
            ]);

            // A walk-in record has no login, so it is finished here.
            if ($isWalkIn) {
                $page = $this->buildCustomerPage($request);

                return Inertia::render('customer', array_merge($page, [
                    'success' => 'Walk-in customer record created.',
                    'breadcrumbs' => [
                        ['title' => 'Dashboard', 'href' => '/dashboard'],
                        ['title' => 'Customer Management', 'href' => '/customer'],
                    ],
                    'auth' => ['user' => auth()->user()],
                ]));
            }

            // Create user account for the customer (using same logic as registration)
            Log::info('Attempting to create user account for customer', [
                'customer_id' => $customer->id,
                'email' => $validated['email'],
                'name' => $customer->name,
            ]);

            try {
                $user = \App\Models\User::create([
                    // The composed name, so users.name keeps matching
                    // customers.name — the two are joined on it.
                    'name' => $customer->name,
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
        
        // A status change has to be accounted for; leaving it alone does not.
        $statusIsChanging = $request->input('status') !== $customer->status;

        $validated = $request->validate([
            'first_name' => 'required|string|max:100',
            'middle_name' => 'nullable|string|max:100',
            'last_name' => 'required|string|max:100',
            'suffix' => 'nullable|string|max:20',

            'contact_number' => [
                'required',
                'string',
                'min:10',
                new PhilippineMobileNumber(),
            ],

            'house_no' => 'nullable|string|max:100',
            'street' => 'nullable|string|max:150',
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
