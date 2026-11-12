<?php

namespace App\Http\Controllers;

use App\Models\StoredImage;
use App\Http\Controllers\Controller;
use App\Models\Activity;
use App\Models\Customer;
use App\Models\RentalRequest;
use App\Models\Rental;
use App\Models\User;
use App\Rules\PersonName;
use App\Rules\PhilippineMobileNumber;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Validator;
use Inertia\Inertia;
use App\Rules\UnusedGcashReference;
use App\Services\DepositPlan;
use App\Services\RentalQuote;
use Carbon\CarbonImmutable;

class UserRentalController extends Controller
{
    private const NO_DEFAULT_ADDRESS = 'Set your default address in Settings before requesting a rental.';

    public function index()
    {
        $user = Auth::user();
        
        // Find customer record for this user
        $customer = app(\App\Services\ActiveRentalRequests::class)->customer($user);
        
        if (!$customer) {
            $rentalRequests = collect([]);
            $billingInfo = [];
            $totalOutstandingBalance = 0;
        } else {
            $rentalRequests = RentalRequest::where('customer_id', $customer->id)
                ->with('rental:id,rental_request_id,status,return_date')
                ->orderBy('created_at', 'desc')
                ->get();

            // Calculate billing information
            $billingInfo = [];
            $approvedRentals = RentalRequest::with(['rental'])
                ->where('customer_id', $customer->id)
                ->where('status', 'approved')
                ->get();
            
            foreach ($approvedRentals as $request) {
                if ($request->rental) {
                    $rental = $request->rental;
                    $totalAmount = $rental->total_amount ?? 0;
                    $depositAmount = $rental->deposit_amount ?? 0;
                    $remainingBalance = $rental->payment_type === 'deposit' ? 0.0 : max($totalAmount - $depositAmount, 0);
                    
                    if ($remainingBalance > 0) {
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
            $totalOutstandingBalance = array_sum(array_column($billingInfo, 'remaining_balance'));
        }

        return Inertia::render('user/rentals/index', [
            'breadcrumbs' => [
                ['title' => 'Dashboard', 'href' => '/user/dashboard'],
                ['title' => 'My Rentals', 'href' => '/user/rentals']
            ],
            'rentalRequests' => $rentalRequests,
            'billingInfo' => $billingInfo,
            'totalOutstandingBalance' => $totalOutstandingBalance,
            'auth' => [
                'user' => $user
            ]
        ]);
    }

    public function create()
    {
        $user = Auth::user();

        // Find customer record for this user
        $customer = Customer::where('name', $user->name)->first();

        // Get available tank types from inventory with prices, quantity, and images
        // One entry per type, with how many are on the shelf, counted from the
        // cylinders. The image is the type's upload or its catalogue drawing.
        $tankTypes = app(\App\Services\TankInventory::class)->stockLines(onlyInStock: true)
            ->map(fn ($line) => RentalQuote::tankOption($line))
            ->values();

        // Calculate billing information
        $billingInfo = [];
        $totalOutstandingBalance = 0;
        if ($customer) {
            $approvedRentals = RentalRequest::with(['rental'])
                ->where('customer_id', $customer->id)
                ->where('status', 'approved')
                ->get();
            
            foreach ($approvedRentals as $request) {
                if ($request->rental) {
                    $rental = $request->rental;
                    $totalAmount = $rental->total_amount ?? 0;
                    $depositAmount = $rental->deposit_amount ?? 0;
                    $remainingBalance = $rental->payment_type === 'deposit' ? 0.0 : max($totalAmount - $depositAmount, 0);
                    
                    if ($remainingBalance > 0) {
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
            $totalOutstandingBalance = array_sum(array_column($billingInfo, 'remaining_balance'));
        }

        return Inertia::render('user/rentals/create', [
            'breadcrumbs' => [
                ['title' => 'Dashboard', 'href' => '/user/dashboard'],
                ['title' => 'My Rentals', 'href' => '/user/rentals'],
                ['title' => 'Request a Rental', 'href' => '/user/rentals/create']
            ],
            'tankTypes' => $tankTypes,
            // "Rent Now" on the home page opens the form on that tank.
            'selectedTank' => $tankTypes->firstWhere('type', (string) request()->query('tank'))['type'] ?? null,
            // Recipient & Contact and the saved address start from the profile.
            'profile' => [
                'name' => $customer->name ?? $user->name,
                'contact_number' => $customer?->contact_number ?: $user->phone,
                'saved_address' => $this->savedAddress($customer),
                'saved_barangay' => $customer?->barangay,
            ],
            'pricing' => [
                'rate_basis_days' => RentalQuote::basisDays(),
                'security_deposit' => (float) config('tanks.minimum_deposit', 0),
                'deposit_plan' => DepositPlan::terms(),
                'deposit_contract_rates' => config('tanks.deposit_contract_rates', []),
                'delivery_fee_rate' => RentalQuote::DELIVERY_FEE_RATE,
                'delivery_fee_minimum' => RentalQuote::DELIVERY_FEE_MINIMUM,
                'delivery_fee_maximum' => RentalQuote::DELIVERY_FEE_MAXIMUM,
                // A flat fee for these barangays; any other address pays the rate.
                'delivery_fees' => (object) config('address.delivery_fees', []),
                // 12% on top, as RentalQuote charges it.
                'vat' => \App\Services\Vat::terms(),
            ],
            'today' => $this->manilaToday(),
            'gcashMerchantKeywords' => config('gcash.merchant_keywords'),
            'gcashEnforceMerchant' => config('gcash.enforce_merchant'),
            'billingInfo' => $billingInfo,
            'totalOutstandingBalance' => $totalOutstandingBalance,
            'auth' => [
                'user' => Auth::user()
            ]
        ]);
    }

    public function store(Request $request)
    {
        $user = Auth::user();
        $customer = $user->customer ?? Customer::where('name', $user->name)->first();
        $delivery = $request->input('fulfillment_method') === 'delivery';

        $rules = $this->requestRules();
        $rules['start_date'] .= '|after_or_equal:' . $this->manilaToday();

        $validator = Validator::make($request->all(), $rules + [
            'terms_accepted' => 'accepted',
            // Partial Payment gave way to Deposit (config tanks.deposit_plan).
            'payment_type' => 'required|in:full,' . DepositPlan::TYPE,
            'deposit_amount' => RentalQuote::priceTerms((string) $request->tank_type)
                ? 'nullable|numeric'
                : 'required_if:payment_type,' . DepositPlan::TYPE . '|nullable|numeric|min:' . DepositPlan::minimum() . '|max:' . DepositPlan::maximum(),
            'payment_method' => 'required|in:cash,gcash',
            'amount_paid' => ['required', 'numeric', 'min:0', new \App\Rules\Money()],
            // Cash on Delivery: the cash is handed over then, so no amount is asked for now.
            'cash_amount' => ['nullable', 'numeric', 'min:0', new \App\Rules\Money()],
            'reference_number' => [
                'required_if:payment_method,gcash',
                'nullable',
                'string',
                'max:255',
                // A GCash reference identifies one transfer, so it can back only one payment.
                new UnusedGcashReference(),
            ],
            // The screenshot the reference was read from, so staff can check it.
            // Optional: a payment confirmed by the gateway has no screenshot.
            'payment_receipt' => ['nullable', 'image', 'mimes:jpeg,jpg,png,webp', 'max:8192'],
        ], $this->requestMessages() + [
            'payment_receipt.image' => 'The GCash receipt must be an image.',
            'payment_receipt.max' => 'The GCash receipt image must be 8 MB or smaller.',
            'terms_accepted.accepted' => 'Please acknowledge the safety guidelines and rental terms.',
            'deposit_amount.required_if' => 'Enter the deposit you will leave.',
            'deposit_amount.min' => 'The deposit must be at least ₱' . number_format(DepositPlan::minimum()) . '.',
            'deposit_amount.max' => 'The deposit cannot be more than ₱' . number_format(DepositPlan::maximum()) . '.',
            'reference_number.unique' => 'This GCash reference number has already been used for another order. Upload the receipt for a new payment.',
        ]);
        $validator->after(function ($v) use ($request, $customer) {
            // No default address on the profile yet: it is set in Settings first.
            if (! $this->savedAddress($customer)) {
                $v->errors()->add('address_source', self::NO_DEFAULT_ADDRESS);

                return;
            }
            $this->checkAddressAndDelivery($v, $request, $customer);
        });

        if ($validator->fails()) {
            return redirect()->back()
                ->withErrors($validator)
                ->withInput();
        }

        $address = $this->resolveAddress($request, $customer);

        // Find or create customer record for this user
        $customer ??= Customer::firstOrCreate(
            ['name' => $user->name], // Use name as identifier since there's no user_id field
            [
                'contact_number' => $request->contact_number,
                'address' => $delivery ? $address : 'Pickup',
                'status' => 'active',
                'total_rentals' => 0,
                'join_date' => now(),
            ]
        );

        // The request is filed under this customer, so My Rentals and Refills
        // must find it again: link the account to it.
        app(\App\Services\ActiveRentalRequests::class)->link($user, $customer);

        if ($delivery && $request->input('address_source') === 'other' && $request->boolean('save_address')) {
            $this->saveDefaultAddress($customer, $request);
        }

        $primaryTankType = trim(explode(',', (string) $request->tank_type)[0] ?? '');
        $tankType = \App\Models\TankType::where('name', $primaryTankType)->first();
        $quantity = max((int) $request->quantity, 1);

        if ($tankType) {
            $onShelf = app(\App\Services\TankInventory::class)->available($primaryTankType);

            if ($quantity > $onShelf) {
                return redirect()->back()
                    ->withErrors(['quantity' => "Only {$onShelf} of this tank are in stock."])
                    ->withInput();
            }
        }

        // Every figure is worked out here; the page's totals are a preview only.
        $byDeposit = $request->payment_type === DepositPlan::TYPE;
        $quote = app(RentalQuote::class)->for($primaryTankType, $quantity, $request->start_date, $request->end_date, $request->fulfillment_method, $this->deliveryBarangay($request, $customer),
            $request->payment_type, $byDeposit ? (float) $request->deposit_amount : null);

        // Full Payment settles the whole total. By Deposit, the deposit and the
        // delivery fee are paid now (the deposit is what the monthly
        // deductions come out of) and the content charge stays as the balance.
        $request->merge(['amount_paid' => $quote['amount_due']]);

        if ($request->payment_method === 'cash' && $request->filled('cash_amount') && (float) $request->cash_amount < $quote['amount_due']) {
            return redirect()->back()
                ->withErrors(['cash_amount' => 'Cash must cover the amount to pay of PHP ' . number_format($quote['amount_due'], 2) . '.'])
                ->withInput();
        }

        $rentalData = $this->requestFields($request, $address, $quote) + [
            'customer_id' => $customer->id,
            // Not asked: a customer request is always a rental, and staff set the priority.
            'request_type' => 'rental',
            'priority' => 'normal',
            'product_id' => null,
            'quantity' => $quantity,
            'status' => 'pending',
            'terms_accepted_at' => now(),
            'payment_type' => $request->payment_type,
            'payment_method' => $request->payment_method,
            'amount_paid' => $request->amount_paid,
            'cash_amount' => $request->payment_method === 'cash' ? $request->cash_amount : null,
            'reference_number' => $request->payment_method === 'gcash' ? $request->reference_number : null,
            'payment_receipt' => $request->payment_method === 'gcash' && $request->hasFile('payment_receipt')
                ? \App\Models\StoredImage::store($request->file('payment_receipt'))
                : null,
            'admin_notes' => null,
            'rejected_reason' => null
        ];

        $rentalData['tracking_number'] = 'MV-' . strtoupper(substr(str_shuffle('ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'), 0, 8));

        $rentalRequest = RentalRequest::create($rentalData);

        // Log activity
        \App\Models\Activity::create([
            'user_id' => $user->id,
            'customer_id' => $customer->id,
            'rental_request_id' => $rentalRequest->id,
            'action' => 'rental_request',
            'description' => "User {$user->name} submitted a rental request for {$request->tank_type}",
            'type' => 'info',
        ]);

        // Create notification for admin about new request
        $adminUsers = \App\Models\User::where('role', 'admin')->get();
        foreach ($adminUsers as $admin) {
            \App\Models\Notification::create([
                'user_id' => $admin->id,
                'type' => 'info',
                'title' => 'New Rental Request',
                'message' => "New rental request for {$request->tank_type} from {$customer->name}",
                'link' => "/rentals/{$rentalRequest->id}",
                'read' => false,
            ]);
        }

        return redirect()->route('user.rentals.track', $rentalRequest)
            ->with('success', 'Rental request submitted successfully!')
            ->with('new_request_id', $rentalRequest->id)
            ->with('new_tracking_number', $rentalRequest->tracking_number);
    }

    /** Statuses that count as history: the tank has been delivered (or picked up), or the rental has ended. */
    private const HISTORY_STATUSES = ['delivered', 'completed'];

    public function history(Request $request)
    {
        $user = Auth::user();

        // Find customer record for this user
        $customer = Customer::where('name', $user->name)->first();

        // Requested between these days (Y-m-d); either may be left empty.
        $filters = $request->validate([
            'from' => ['nullable', 'date_format:Y-m-d'],
            'to' => ['nullable', 'date_format:Y-m-d'],
        ]) + ['from' => null, 'to' => null];

        if ($customer) {
            $rentalRequests = RentalRequest::where('customer_id', $customer->id)
                ->with(['assignedTank', 'maintenance'])
                ->orderBy('created_at', 'desc')
                ->get();
        } else {
            $rentalRequests = collect([]);
        }

        // Ten to a page; a request shows up here only once its tank was delivered.
        $history = RentalRequest::where('customer_id', $customer?->id ?? 0)
            ->whereIn('status', self::HISTORY_STATUSES)
            ->when($filters['from'], fn ($q, $from) => $q->whereDate('created_at', '>=', $from))
            ->when($filters['to'], fn ($q, $to) => $q->whereDate('created_at', '<=', $to))
            ->with(['assignedTank', 'maintenance'])
            ->orderBy('created_at', 'desc')
            ->paginate(10)
            ->withQueryString();

        // Calculate stats
        $stats = [
            'total_requests' => $rentalRequests->count(),
            'pending_requests' => $rentalRequests->where('status', 'pending')->count(),
            'approved_requests' => $rentalRequests->where('status', 'approved')->count(),
            'rejected_requests' => $rentalRequests->where('status', 'rejected')->count(),
            'completed_requests' => $rentalRequests->where('status', 'completed')->count(),
        ];

        // Calculate billing information
        $billingInfo = [];
        $totalOutstandingBalance = 0;
        if ($customer) {
            $approvedRentals = RentalRequest::with(['rental'])
                ->where('customer_id', $customer->id)
                ->where('status', 'approved')
                ->get();
            
            foreach ($approvedRentals as $request) {
                if ($request->rental) {
                    $rental = $request->rental;
                    $totalAmount = $rental->total_amount ?? 0;
                    $depositAmount = $rental->deposit_amount ?? 0;
                    $remainingBalance = $rental->payment_type === 'deposit' ? 0.0 : max($totalAmount - $depositAmount, 0);
                    
                    if ($remainingBalance > 0) {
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
            $totalOutstandingBalance = array_sum(array_column($billingInfo, 'remaining_balance'));
        }

        return Inertia::render('user/history', [
            'breadcrumbs' => [
                ['title' => 'Dashboard', 'href' => '/user/dashboard'],
                ['title' => 'History', 'href' => '/user/history']
            ],
            'history' => $history,
            'filters' => $filters,
            'stats' => $stats,
            'billingInfo' => $billingInfo,
            'totalOutstandingBalance' => $totalOutstandingBalance,
            'auth' => [
                'user' => $user
            ]
        ]);
    }

    public function settings()
    {
        $user = Auth::user()->fresh();

        // Find customer record for this user
        $customer = Customer::where('name', $user->name)->first();

        // Calculate billing information
        $billingInfo = [];
        $totalOutstandingBalance = 0;
        if ($customer) {
            $approvedRentals = RentalRequest::with(['rental'])
                ->where('customer_id', $customer->id)
                ->where('status', 'approved')
                ->get();
            
            foreach ($approvedRentals as $request) {
                if ($request->rental) {
                    $rental = $request->rental;
                    $totalAmount = $rental->total_amount ?? 0;
                    $depositAmount = $rental->deposit_amount ?? 0;
                    $remainingBalance = $rental->payment_type === 'deposit' ? 0.0 : max($totalAmount - $depositAmount, 0);
                    
                    if ($remainingBalance > 0) {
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
            $totalOutstandingBalance = array_sum(array_column($billingInfo, 'remaining_balance'));
        }

        return Inertia::render('user/settings', [
            'breadcrumbs' => [
                ['title' => 'Dashboard', 'href' => '/user/dashboard'],
                ['title' => 'Settings', 'href' => '/user/settings']
            ],
            'user' => $user,
            // The default delivery address, by its parts, as asked at sign-up.
            'address' => [
                'barangay' => $customer?->barangay,
                'street' => $customer?->street,
                'house_no' => $customer?->house_no,
            ],
            'barangays' => config('address.barangays'),
            'streetSuggestions' => \App\Http\Controllers\Auth\RegisteredUserController::streetSuggestions(),
            'billingInfo' => $billingInfo,
            'totalOutstandingBalance' => $totalOutstandingBalance,
            'security' => \App\Http\Controllers\TwoFactorSettingsController::security($user),
            'auth' => [
                'user' => $user
            ]
        ]);
    }

    public function updateProfile(Request $request)
    {
        $user = Auth::user();

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255', new PersonName()],
            // One account per number, like email; your own number is allowed.
            'contact_number' => ['nullable', 'string', 'max:20', new PhilippineMobileNumber(), \Illuminate\Validation\Rule::unique('users', 'phone')->ignore($user->id)],
            // The default delivery address by its parts; a street needs its barangay.
            'barangay' => ['nullable', 'required_with:street', 'string', \Illuminate\Validation\Rule::in((array) config('address.barangays'))],
            'street' => ['nullable', 'required_with:barangay', 'string', 'max:150', new \App\Rules\AddressPart(\App\Rules\AddressPart::STREET)],
            'house_no' => ['nullable', 'string', 'max:100', new \App\Rules\AddressPart(\App\Rules\AddressPart::HOUSE)],
            'profile_image' => 'nullable|image|mimes:jpeg,png,jpg,gif|max:10240',
        ], [
            'contact_number.unique' => 'This phone number is already used by another account.',
            'barangay.required_with' => 'Choose the barangay of this street.',
            'barangay.in' => 'Choose a barangay from the list.',
            'street.required_with' => 'Enter your street.',
        ]);

        // The form's "contact_number" is the account's phone. It used to be
        // written to a users.contact_number column that does not exist, so the
        // change was silently dropped and a customer could never update it.
        $updateData = ['name' => $validated['name']];
        // Left blank, the number stays as it is: a page that failed to fill
        // the field must not wipe it.
        if (filled($validated['contact_number'] ?? null)) {
            $updateData['phone'] = $validated['contact_number'];
        }

        // Handle profile image upload
        if ($request->hasFile('profile_image')) {
            \Log::info('Profile image upload attempt for user: ' . $user->id);

            // In the database: the public disk is read-only on Vercel, so the
            // picture was never saved there. The old one goes once the new is saved.
            $oldProfileImage = $user->profile_image;
            $updateData['profile_image'] = StoredImage::store($request->file('profile_image'));

            \Log::info('Profile image uploaded successfully: ' . $updateData['profile_image']);
        }

        // Looked up before the update: customers are matched on the user's
        // name, and this same form can change it.
        $customer = \App\Models\Customer::where('name', $user->name)->first();

        $user->update($updateData);
        if (isset($oldProfileImage)) {
            StoredImage::forget($oldProfileImage);
        }

        // The default delivery address: "Use Saved Address" on the next order.
        if (filled($validated['barangay'] ?? null) && filled($validated['street'] ?? null)) {
            $parts = [
                'house_no' => filled($validated['house_no'] ?? null) ? trim($validated['house_no']) : null,
                'street' => trim($validated['street']),
                'barangay' => $validated['barangay'],
                'municipality' => config('address.municipality'),
                'province' => config('address.province'),
            ];
            if ($customer) {
                $customer->update($parts);
            } else {
                \App\Http\Controllers\Auth\RegisteredUserController::saveDefaultAddress($user->fresh(), $parts);
                $customer = \App\Models\Customer::where('name', $user->fresh()->name)->first();
            }
        }

        // The customer record carries the same number the rider and till use.
        if ($customer && filled($updateData['phone'] ?? null)) {
            $customer->update(['contact_number' => $updateData['phone']]);
        }

        // Update customer profile_image if customer exists
        if ($customer && isset($updateData['profile_image'])) {
            $customer->update(['profile_image' => $updateData['profile_image']]);
            \Log::info('Updated customer profile_image: ' . $customer->id);
        }

        // Refresh user in session
        Auth::setUser($user->fresh());

        return redirect()->route('user.settings')
            ->with('success', 'Profile updated successfully!');
    }

    public function updateNotifications(Request $request)
    {
        $user = Auth::user();
        
        $validated = $request->validate([
            'email_notifications' => 'boolean',
            'push_notifications' => 'boolean',
            'sms_notifications' => 'boolean',
        ]);

        // Store notification preferences in user metadata or separate table
        // For now, we'll store in session as placeholder
        session(['notification_preferences' => $validated]);

        return redirect()->route('user.settings')
            ->with('success', 'Notification preferences updated!');
    }

    public function updatePreferences(Request $request)
    {
        $user = Auth::user();

        $validated = $request->validate([
            'theme' => 'required|string|in:light,dark,system',
            'language' => 'required|string|in:en,tl',
            'timezone' => 'required|string',
        ]);

        // Store preferences in session or user metadata
        session(['user_preferences' => $validated]);

        return redirect()->route('user.settings')
            ->with('success', 'Preferences updated!');
    }

    public function usersIndex()
    {
        $users = User::select('id', 'name', 'email', 'role', 'status', 'created_at')->get();

        return Inertia::render('users/index', [
            'breadcrumbs' => [
                ['title' => 'Dashboard', 'href' => '/dashboard'],
                ['title' => 'User Management', 'href' => '/users']
            ],
            'users' => $users,
            'auth' => [
                'user' => Auth::user()
            ]
        ]);
    }

    public function archiveUser($id)
    {
        $user = User::findOrFail($id);
        $user->status = 'archived';
        $user->save();

        return redirect()->route('users.index')
            ->with('success', 'User archived successfully');
    }

    public function restoreUser($id)
    {
        $user = User::findOrFail($id);
        $user->status = 'active';
        $user->save();

        return redirect()->route('users.index')
            ->with('success', 'User restored successfully');
    }

    public function track(RentalRequest $rentalRequest)
    {
        $user = Auth::user();

        $customer = app(\App\Services\ActiveRentalRequests::class)->customer($user);

        if (!$customer || $rentalRequest->customer_id !== $customer->id) {
            abort(403);
        }

        // Ensure tracking number exists (backwards compatibility)
        if (!$rentalRequest->tracking_number) {
            $rentalRequest->tracking_number = 'MV-' . strtoupper(substr(str_shuffle('ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'), 0, 8));
            $rentalRequest->save();
        }

        $activities = Activity::where('rental_request_id', $rentalRequest->id)
            ->orderBy('created_at', 'asc')
            ->get(['action', 'description', 'created_at']);

        $rentalData = [
            'id' => $rentalRequest->id,
            'tracking_number' => $rentalRequest->tracking_number,
            'tank_type' => $rentalRequest->tank_type,
            'status' => $rentalRequest->status,
            'pickup_type' => $rentalRequest->fulfillment_method ?? ($rentalRequest->delivery_address ? 'delivery' : 'pickup'),
            'created_at' => $rentalRequest->created_at,
            'activities' => $activities,
            'order' => $this->trackOrder($rentalRequest),
            'receipt' => $rentalRequest->receipt(),
        ];

        // The delivery's date and the drive from the store, while it is still to come.
        $task = $rentalRequest->latestTask(\App\Models\DeliveryTask::TYPE_DELIVERY);
        if ($task && $task->isOpen()) {
            $rentalData['delivery_schedule'] = [
                'date' => $task->scheduled_date->format('M j, Y'),
                'eta' => app(\App\Services\TravelEstimate::class)->for($rentalRequest, $task->status === 'in_progress' ? $task->started_at : null),
            ];
        }

        if ($rentalRequest->delivery_address) {
            $rentalData['delivery_location'] = [
                'lat' => $rentalRequest->delivery_lat,
                'lng' => $rentalRequest->delivery_lng,
                'address' => $rentalRequest->delivery_address
            ];
        }

        if ($rentalRequest->pickup_address) {
            $rentalData['pickup_location'] = [
                'lat' => $rentalRequest->pickup_lat,
                'lng' => $rentalRequest->pickup_lng,
                'address' => $rentalRequest->pickup_address
            ];
        }

        return Inertia::render('user/rentals/track', [
            'breadcrumbs' => [
                ['title' => 'Dashboard', 'href' => '/user/dashboard'],
                ['title' => 'Track Delivery', 'href' => "/user/rentals/{$rentalRequest->id}/track"]
            ],
            'rental' => $rentalData,
            'auth' => [
                'user' => $user
            ]
        ]);
    }

    public function edit(RentalRequest $rentalRequest)
    {
        if ($rentalRequest->source_rental_id) {
            abort_unless(app(\App\Services\ActiveRentalRequests::class)->customer(Auth::user())?->id === $rentalRequest->customer_id, 403);
            return redirect()->route('user.refills.index')->with('error', 'Cancel the pending request and submit a new one to change its details.');
        }
        $user = Auth::user();

        // Find customer record for this user
        $customer = Customer::where('name', $user->name)->first();

        // Ensure user can only edit their own requests
        if (!$customer || $rentalRequest->customer_id !== $customer->id) {
            abort(403);
        }

        // Only allow editing pending requests
        if ($rentalRequest->status !== 'pending') {
            return redirect()->route('user.rentals.show', $rentalRequest)
                ->with('error', 'You can only edit pending requests.');
        }
        // Get available tank types from inventory with prices, quantity, and images
        // One entry per type, with how many are on the shelf, counted from the
        // cylinders. The image is the type's upload or its catalogue drawing.
        $tankTypes = app(\App\Services\TankInventory::class)->stockLines(onlyInStock: true)
            ->map(fn ($line) => RentalQuote::tankOption($line))
            ->values();

        // Load assigned tank with image
        $rentalRequest->load('assignedTank');

        // Also load tank by tank_type if assigned_tank is not set
        if (!$rentalRequest->assignedTank && $rentalRequest->tank_type) {
            $tank = \App\Models\Tank::where('tank_type', $rentalRequest->primary_tank_type)->first();
            if ($tank) {
                $rentalRequest->assigned_tank = $tank;
            }
        }

        // Cylinders carry no picture of their own; show the type's.
        if ($rentalRequest->assigned_tank) {
            $type = $rentalRequest->assigned_tank->type;
            $rentalRequest->assigned_tank->image = $type?->image_url
                ?? $type?->artwork_url
                ?? $rentalRequest->assigned_tank->artwork_url;
        }

        // Calculate billing information
        $billingInfo = [];
        $totalOutstandingBalance = 0;
        if ($customer) {
            $approvedRentals = RentalRequest::with(['rental'])
                ->where('customer_id', $customer->id)
                ->where('status', 'approved')
                ->get();
            
            foreach ($approvedRentals as $request) {
                if ($request->rental) {
                    $rental = $request->rental;
                    $totalAmount = $rental->total_amount ?? 0;
                    $depositAmount = $rental->deposit_amount ?? 0;
                    $remainingBalance = $rental->payment_type === 'deposit' ? 0.0 : max($totalAmount - $depositAmount, 0);
                    
                    if ($remainingBalance > 0) {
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
            $totalOutstandingBalance = array_sum(array_column($billingInfo, 'remaining_balance'));
        }

        return Inertia::render('user/rentals/edit', [
            'breadcrumbs' => [
                ['title' => 'Dashboard', 'href' => '/user/dashboard'],
                ['title' => 'My Rentals', 'href' => '/user/rentals'],
                ['title' => 'Edit Request', 'href' => "/user/rentals/{$rentalRequest->id}/edit"]
            ],
            'rentalRequest' => $rentalRequest,
            'tankTypes' => $tankTypes,
            'profile' => [
                'name' => $customer->name,
                'contact_number' => $customer->contact_number ?: $user->phone,
                'saved_address' => $this->savedAddress($customer),
                'saved_barangay' => $customer?->barangay,
            ],
            'pricing' => [
                'rate_basis_days' => RentalQuote::basisDays(),
                'security_deposit' => (float) config('tanks.minimum_deposit', 0),
                'deposit_plan' => DepositPlan::terms(),
                'deposit_contract_rates' => config('tanks.deposit_contract_rates', []),
                'delivery_fee_rate' => RentalQuote::DELIVERY_FEE_RATE,
                'delivery_fee_minimum' => RentalQuote::DELIVERY_FEE_MINIMUM,
                'delivery_fee_maximum' => RentalQuote::DELIVERY_FEE_MAXIMUM,
                // A flat fee for these barangays; any other address pays the rate.
                'delivery_fees' => (object) config('address.delivery_fees', []),
                // 12% on top, as RentalQuote charges it.
                'vat' => \App\Services\Vat::terms(),
            ],
            'today' => $this->manilaToday(),
            'gcashMerchantKeywords' => config('gcash.merchant_keywords'),
            'gcashEnforceMerchant' => config('gcash.enforce_merchant'),
            'billingInfo' => $billingInfo,
            'totalOutstandingBalance' => $totalOutstandingBalance,
            'auth' => [
                'user' => $user
            ]
        ]);
    }

    public function update(Request $request, RentalRequest $rentalRequest)
    {
        if ($rentalRequest->source_rental_id) {
            abort_unless(app(\App\Services\ActiveRentalRequests::class)->customer(Auth::user())?->id === $rentalRequest->customer_id, 403);
            return redirect()->route('user.refills.index')->with('error', 'Cancel the pending request and submit a new one to change its details.');
        }
        $user = Auth::user();

        // Find customer record for this user
        $customer = Customer::where('name', $user->name)->first();

        // Ensure user can only update their own requests
        if (!$customer || $rentalRequest->customer_id !== $customer->id) {
            abort(403);
        }

        // Only allow updating pending requests
        if ($rentalRequest->status !== 'pending') {
            return redirect()->route('user.rentals.show', $rentalRequest)
                ->with('error', 'You can only update pending requests.');
        }

        // Same fields and rules as Request a Rental. A start date already on
        // the request may stay as it is; a new one cannot be in the past.
        $rules = $this->requestRules();
        // Editing may also keep the address already on the request.
        $rules['address_source'] = 'required_if:fulfillment_method,delivery|nullable|in:saved,other,current';
        if ($request->input('start_date') !== $rentalRequest->start_date?->toDateString()) {
            $rules['start_date'] .= '|after_or_equal:' . $this->manilaToday();
        }
        $validator = Validator::make($request->all(), $rules, $this->requestMessages());
        $validator->after(fn ($v) => $this->checkAddressAndDelivery($v, $request, $customer));

        if ($validator->fails()) {
            return redirect()->back()
                ->withErrors($validator)
                ->withInput();
        }

        $primaryTankType = trim(explode(',', (string) $request->tank_type)[0] ?? '');
        $quantity = max((int) $request->quantity, 1);
        if (\App\Models\TankType::where('name', $primaryTankType)->exists()) {
            $onShelf = app(\App\Services\TankInventory::class)->available($primaryTankType);
            if ($quantity > $onShelf) {
                return redirect()->back()
                    ->withErrors(['quantity' => "Only {$onShelf} of this tank are in stock."])
                    ->withInput();
            }
        }

        // Keep the payment method; reprice the selected type and quantity on the server.
        $quote = app(RentalQuote::class)->for($primaryTankType, $quantity, $request->start_date, $request->end_date, $request->fulfillment_method, $this->deliveryBarangay($request, $customer),
            (string) $rentalRequest->payment_type, (float) $rentalRequest->security_deposit);
        if ((float) $rentalRequest->amount_paid > $quote['estimated_total']) {
            return redirect()->back()
                ->withErrors(['quantity' => 'You have already paid ₱' . number_format((float) $rentalRequest->amount_paid, 2)
                    . ', more than the new estimated total of ₱' . number_format($quote['estimated_total'], 2) . '.'])
                ->withInput();
        }

        $rentalRequest->update($this->requestFields($request, $this->resolveAddress($request, $customer, $rentalRequest), $quote) + [
            'quantity' => $quantity,
        ]);

        return redirect()->route('user.rentals.show', $rentalRequest)
            ->with('success', 'Rental request updated successfully!');
    }

    public function cancel(RentalRequest $rentalRequest)
    {
        $user = Auth::user();
        
        // Find customer record for this user
        $customer = $rentalRequest->source_rental_id
            ? app(\App\Services\ActiveRentalRequests::class)->customer($user)
            : ($user->customer ?? Customer::where('name', $user->name)->first());
        
        // Ensure user can only cancel their own requests
        if (!$customer || $rentalRequest->customer_id !== $customer->id) {
            abort(403);
        }

        // A released tank is closed off through Return, not cancellation.
        if (! $rentalRequest->isCancellable()) {
            return redirect()->route('user.rentals.show', $rentalRequest)
                ->with('error', 'You can only cancel a request that is still awaiting review.');
        }

        $previousStatus = $rentalRequest->status;

        $rentalRequest->update([
            'status' => 'canceled',
            'rejected_reason' => 'Cancelled by customer'
        ]);

        // Cancel used to leave no trace at all, unlike every other transition.
        // The customer is not asked why — abandoning your own pending request
        // needs no justification — but it is still recorded.
        $stage = RentalRequest::cancellationStage($previousStatus);

        \App\Models\Activity::create([
            'user_id' => $user->id,
            'customer_id' => $rentalRequest->customer_id,
            'rental_request_id' => $rentalRequest->id,
            'action' => 'rental_canceled',
            'description' => "{$customer->name} cancelled their own {$rentalRequest->tank_type} request "
                . "while it was {$previousStatus} \u{2014} {$stage}.",
            'type' => 'warning',
            'ip_address' => request()->ip(),
            'user_agent' => request()->userAgent(),
        ]);

        return redirect()->route('user.rentals.index')
            ->with('success', 'Rental request cancelled successfully!');
    }

    public function show(RentalRequest $rentalRequest)
    {
        $user = Auth::user();
        
        $customer = $rentalRequest->source_rental_id
            ? app(\App\Services\ActiveRentalRequests::class)->customer($user)
            : ($user->customer ?? Customer::where('name', $user->name)
                ->orWhere('contact_number', $user->phone)->first());
        
        // Ensure user can only view their own requests
        if (!$customer) {
            abort(403, 'Customer record not found. Please contact support.');
        }
        
        if ($rentalRequest->customer_id !== $customer->id) {
            abort(403, 'You do not have permission to view this rental request.');
        }

        // Calculate billing info for this specific rental/order (works whether
        // or not a Rental has been created yet — payment is now captured at
        // order-submission time).
        $summary = $rentalRequest->getBillingSummary();
        $paymentHistory = $rentalRequest->rental
            ? \App\Models\Deposit::where('rental_id', $rentalRequest->rental->id)
                ->where('status', 'paid')
                ->orderBy('payment_date', 'desc')
                ->get()
                ->toArray()
            : [];

        $billingInfo = [
            'total_amount' => $summary['total_amount'],
            'deposit_amount' => $summary['amount_paid'],
            'remaining_balance' => $summary['outstanding_balance'],
            'deposit_status' => $rentalRequest->rental ? ($rentalRequest->rental->deposit_status ?? 'pending') : $summary['payment_status'],
            'payment_history' => $paymentHistory,
        ];
        
        $sidebarBillingInfo = [];
        if ($customer) {
            $approvedRentals = RentalRequest::with(['rental'])
                ->where('customer_id', $customer->id)
                ->where('status', 'approved')
                ->get();
            
            foreach ($approvedRentals as $request) {
                if ($request->rental) {
                    $rental = $request->rental;
                    $totalAmount = $rental->total_amount ?? 0;
                    $depositAmount = $rental->deposit_amount ?? 0;
                    $remainingBalance = $rental->payment_type === 'deposit' ? 0.0 : max($totalAmount - $depositAmount, 0);
                    
                    if ($remainingBalance > 0) {
                        $sidebarBillingInfo[] = [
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
            $totalOutstandingBalance = array_sum(array_column($sidebarBillingInfo, 'remaining_balance'));
        }

        return Inertia::render('user/rentals/show', [
            'breadcrumbs' => [
                ['title' => 'Dashboard', 'href' => '/user/dashboard'],
                ['title' => 'My Rentals', 'href' => '/user/rentals'],
                ['title' => 'Request Details', 'href' => "/user/rentals/{$rentalRequest->id}"]
            ],
            'rentalRequest' => $rentalRequest,
            // Paid by Deposit: what has been taken from it so far, and what is left.
            'depositPlan' => DepositPlan::applies($rentalRequest) ? DepositPlan::status($rentalRequest) + DepositPlan::terms() : null,
            // Every refill asked for on this rental's tanks.
            'refills' => $rentalRequest->refillHistory(),
            // Available immediately, including requests still pending review.
            'receipt' => $rentalRequest->receipt(),
            'billingInfo' => $billingInfo,
            'totalOutstandingBalance' => $totalOutstandingBalance,
            'auth' => [
                'user' => $user
            ]
        ]);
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

        $newTotalDeposit = $currentDeposit + $newPaymentAmount;

        if ($totalRentalCost > 0 && $newTotalDeposit > $totalRentalCost) {
            return back()->with('error', 'Payment amount exceeds remaining balance. Maximum payable amount is: PHP ' . ($totalRentalCost - $currentDeposit));
        }

        // Generate transaction ID
        $transactionId = 'TXN-' . strtoupper(uniqid()) . '-' . date('Ymd');
        $cashAmount = $request->payment_method === 'cash' ? $request->cash_amount : null;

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

        $deposit = \App\Models\Deposit::create([
            'rental_id' => $rental->id,
            'customer_id' => $rentalRequest->customer_id,
            'amount' => $newPaymentAmount,
            'payment_method' => $request->payment_method,
            'reference_number' => $request->reference_number,
            'status' => 'paid',
            'payment_date' => now(),
            'notes' => $request->notes,
            'transaction_id' => $transactionId,
        ]);

        \Log::info('Payment recorded for rental', [
            'rental_id' => $rental->id,
            'rental_request_id' => $rentalRequest->id,
            'customer_id' => $rentalRequest->customer_id,
            'amount' => $newPaymentAmount,
            'payment_method' => $request->payment_method,
            'transaction_id' => $transactionId,
        ]);

        return back()->with('success', 'Payment recorded successfully!')->with('transaction_id', $transactionId);
    }

    /** Today in the shop's time zone; the app clock is UTC. */
    private function manilaToday(): string
    {
        return now('Asia/Manila')->toDateString();
    }

    /**
     * The address on the customer's profile, or null when there is none.
     *
     * Registration fills the structured fields; older records only have the
     * one-line address, which held "Pickup" for customers who never had a
     * delivery.
     */
    private function savedAddress(?Customer $customer): ?string
    {
        if (! $customer) {
            return null;
        }

        if ($customer->street || $customer->barangay) {
            return collect([
                $customer->house_no,
                $customer->street,
                $customer->barangay,
                $customer->municipality ?: 'General Tinio',
                $customer->province ?: 'Nueva Ecija',
            ])->filter()->implode(', ');
        }

        $address = trim((string) $customer->address);

        return $address === '' || in_array($address, ['Pickup', 'Pickup at Store', 'Picked up at the counter', Customer::TEST_ADDRESS_PLACEHOLDER], true)
            ? null
            : $address;
    }

    /** The address typed on Request a Rental becomes the one "Use Saved Address" offers next time. */
    private function saveDefaultAddress(Customer $customer, Request $request): void
    {
        $customer->update([
            'house_no' => $request->filled('house_no') ? trim((string) $request->input('house_no')) : null,
            'street' => trim((string) $request->input('street')),
            'barangay' => $request->input('barangay'),
            'municipality' => config('address.municipality'),
            'province' => config('address.province'),
        ]);
    }

    /** Which barangay the tank goes to, for the delivery fee. */
    private function deliveryBarangay(Request $request, ?Customer $customer): ?string
    {
        $barangay = $request->input('address_source') === 'other'
            ? $request->input('barangay')
            : $customer?->barangay;

        return in_array($barangay, (array) config('address.barangays'), true) ? $barangay : null;
    }

    /**
     * What was ordered and what is left to pay, for Track Delivery: the tank,
     * its size and quantity, the price, and the cash to hand over on
     * delivery or pickup, like an order page in a shopping app.
     *
     * @return array<string, mixed>
     */
    private function trackOrder(RentalRequest $request): array
    {
        $quantity = max((int) $request->quantity, 1);
        $content = $request->rental_charge !== null ? round((float) $request->rental_charge, 2) : null;
        $collection = $request->collection();
        $released = in_array($request->status, ['delivered', 'completed'], true);
        $billing = $request->getBillingSummary();

        return [
            'tank_type' => $request->primary_tank_type ?: $request->tank_type,
            'tank_size' => $request->tank_size,
            'quantity' => $quantity,
            'unit_price' => $content !== null ? round($content / $quantity, 2) : null,
            'content' => $content,
            'deposit' => $request->security_deposit !== null ? round((float) $request->security_deposit, 2) : null,
            'delivery_fee' => $request->delivery_fee !== null ? round((float) $request->delivery_fee, 2) : null,
            'vat' => $request->vat_amount,
            'total' => $request->estimated_total !== null ? round((float) $request->estimated_total, 2) : round($billing['total_amount'], 2),
            'payment_type' => $request->payment_type,
            'payment_method' => $request->payment_method,
            // Cash is handed over when the tank arrives (or at the counter for
            // pickup); a GCash order was paid when it was placed.
            'pay_on_arrival' => $released || $request->status === 'canceled' || $request->status === 'rejected' ? 0.0 : $collection['collect'],
            // Left after that payment: zero by Deposit (the deposit covers it)
            // and by Full; a legacy partial keeps its balance.
            'balance' => $released ? round($billing['outstanding_balance'], 2) : $collection['balance_later'],
        ];
    }

    /**
     * The size, read off the tank type's name, and the fill amount picked:
     * tank_size reads "Small – 10,000 L". A type with no size word has none.
     */
    private function sizeFields(Request $request): array
    {
        $size = \App\Support\TankSize::ofType(trim(explode(',', (string) $request->tank_type)[0] ?? ''));

        if (! $size['key']) {
            return ['tank_size' => null, 'tank_size_key' => null, 'tank_fill_litres' => null];
        }

        $fill = (int) $request->tank_fill;

        return [
            'tank_size' => \App\Support\TankSize::describe($size['word'], $fill),
            'tank_size_key' => $size['key'],
            'tank_fill_litres' => $fill,
        ];
    }

    /** Request a Rental fields shared by submitting and editing a request. */
    private function requestRules(): array
    {
        return [
            // The account holder's own name passes as it stands; a different
            // recipient is typed here and must be a real name.
            'recipient_name' => ['required', 'string', 'max:255', function (string $attribute, mixed $value, \Closure $fail) {
                if (trim((string) $value) !== Auth::user()?->name) {
                    (new PersonName())->validate($attribute, $value, $fail);
                }
            }],
            'tank_type' => 'required|string|max:255',
            // The size is in the tank type's name (Argon Small / Argon Big);
            // a sized tank needs a fill amount up to its capacity.
            'tank_fill' => ['nullable', \Illuminate\Validation\Rule::requiredIf(
                fn () => \App\Support\TankSize::ofType(trim(explode(',', (string) request()->input('tank_type'))[0] ?? ''))['key'] !== null
            ), 'integer', function (string $attribute, mixed $value, \Closure $fail) {
                $size = \App\Support\TankSize::ofType(trim(explode(',', (string) request()->input('tank_type'))[0] ?? ''));
                if ($size['key'] && ! in_array((int) $value, \App\Support\TankSize::fills($size['key']), true)) {
                    $fail('A ' . $size['word'] . ' tank cannot be filled with that amount.');
                }
            }],
            'quantity' => 'required|integer|min:1|max:999',
            'start_date' => 'required|date_format:Y-m-d',
            'end_date' => 'required|date_format:Y-m-d|after:start_date',
            'fulfillment_method' => 'required|in:delivery,pickup',
            'purpose' => 'required|string|max:1000',
            'contact_number' => ['required', 'string', 'max:20', new PhilippineMobileNumber()],
            'alternate_contact_number' => ['nullable', 'string', 'max:20', new PhilippineMobileNumber()],
            'address_source' => 'required_if:fulfillment_method,delivery|nullable|in:saved,other',
            'address' => ['required_if:address_source,other', 'nullable', 'string', 'max:500', new \App\Rules\AddressPart()],
            // "Save as my default address": the typed address becomes the saved one.
            'save_address' => 'nullable|boolean',
            'barangay' => ['required_if_accepted:save_address', 'nullable', 'string', \Illuminate\Validation\Rule::in((array) config('address.barangays'))],
            // Sent with every typed address (not only a saved one), so each part is checked.
            'street' => ['required_if_accepted:save_address', 'nullable', 'string', 'max:150', new \App\Rules\AddressPart(\App\Rules\AddressPart::STREET)],
            'house_no' => ['nullable', 'string', 'max:100', new \App\Rules\AddressPart(\App\Rules\AddressPart::HOUSE)],
            'landmark' => ['nullable', 'string', 'max:255', new \App\Rules\AddressPart()],
            // Delivery: when they would like it (optional). Store Pickup: when they will come for it.
            'preferred_delivery_at' => 'required_if:fulfillment_method,pickup|nullable|date_format:Y-m-d\TH:i',
        ];
    }

    private function requestMessages(): array
    {
        return [
            'start_date.after_or_equal' => 'The start date cannot be in the past.',
            'tank_fill.required' => 'Choose the fill amount.',
            'end_date.after' => 'The expected return date must be after the start date.',
            'address_source.required_if' => 'Choose the saved address or enter another one.',
            'address.required_if' => 'Enter the delivery address.',
            'preferred_delivery_at.required_if' => 'Choose when you will pick up the tank at the store.',
        ];
    }

    private function checkAddressAndDelivery($validator, Request $request, ?Customer $customer): void
    {
        if ($request->input('fulfillment_method') === 'pickup') {
            $this->checkPickupSchedule($validator, $request);

            return;
        }
        if ($request->input('fulfillment_method') !== 'delivery') {
            return;
        }
        if ($request->input('address_source') === 'saved' && ! $this->savedAddress($customer)) {
            $validator->errors()->add('address_source', 'There is no saved address on your profile. Choose "Use Another Address".');
        }
        // A delivery cannot be wanted before the rental starts.
        $preferred = (string) $request->input('preferred_delivery_at');
        if ($preferred !== '' && substr($preferred, 0, 10) < (string) $request->input('start_date')) {
            $validator->errors()->add('preferred_delivery_at', 'The preferred delivery date cannot be before the start date.');
        }
    }

    /**
     * Store Pickup: the customer picks a day and time to come for the tank.
     * It has to fall within the rental period and while the store is open,
     * Monday to Saturday, 8:00 AM to 5:00 PM (as on the Contact page).
     */
    private function checkPickupSchedule($validator, Request $request): void
    {
        $value = (string) $request->input('preferred_delivery_at');
        if ($value === '' || ! preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/', $value)) {
            return;
        }
        $at = CarbonImmutable::createFromFormat('Y-m-d\TH:i', $value, 'Asia/Manila');
        $day = $at->toDateString();

        if ($day < (string) $request->input('start_date') || ($request->filled('end_date') && $day > (string) $request->input('end_date'))) {
            $validator->errors()->add('preferred_delivery_at', 'Pick a pickup date within your rental period.');
        } elseif ($at->isSunday() || $at->format('H:i') < self::STORE_OPENS || $at->format('H:i') > self::STORE_CLOSES) {
            $validator->errors()->add('preferred_delivery_at', 'The store is open Monday to Saturday, 8:00 AM to 5:00 PM. Pick a time within those hours.');
        }
    }

    /** Store hours for a Store Pickup (Contact page: Monday–Saturday, 8:00 AM–5:00 PM). */
    private const STORE_OPENS = '08:00';

    private const STORE_CLOSES = '17:00';

    /** The saved address is read from the profile here, never taken from the page. */
    private function resolveAddress(Request $request, ?Customer $customer, ?RentalRequest $existing = null): string
    {
        if ($request->input('fulfillment_method') !== 'delivery') {
            return 'Pickup at Store';
        }

        $address = match ($request->input('address_source')) {
            'saved' => (string) $this->savedAddress($customer),
            // The landmark is added again below, so drop the old one.
            'current' => (string) preg_replace('/\s*\(Near: [^)]*\)\s*$/', '', (string) $existing?->address),
            default => trim((string) $request->input('address')),
        };

        // Riders and staff read the address line, so the landmark rides along.
        if ($request->filled('landmark')) {
            $address .= ' (Near: ' . trim((string) $request->input('landmark')) . ')';
        }

        return $address;
    }

    /** The request columns the form fills, with the server's own quote. */
    private function requestFields(Request $request, string $address, array $quote): array
    {
        $delivery = $request->input('fulfillment_method') === 'delivery';

        return [
            'recipient_name' => $request->recipient_name,
            'tank_type' => $request->tank_type,
            ...$this->sizeFields($request),
            'start_date' => $request->start_date,
            'end_date' => $request->end_date,
            'purpose' => $request->purpose,
            'contact_number' => $request->contact_number,
            'alternate_contact_number' => $request->alternate_contact_number ?: null,
            'address' => $address,
            'fulfillment_method' => $request->fulfillment_method,
            'landmark' => $delivery && $request->filled('landmark') ? trim((string) $request->landmark) : null,
            // Typed in Manila time, stored in UTC like every other timestamp.
            // The delivery time wanted, or for Store Pickup the pickup schedule.
            'preferred_delivery_at' => $request->filled('preferred_delivery_at')
                ? CarbonImmutable::parse($request->preferred_delivery_at, 'Asia/Manila')->utc()
                : null,
            'delivery_fee' => $quote['delivery_fee'],
            'rental_charge' => $quote['rental_charge'],
            'security_deposit' => $quote['security_deposit'],
            'estimated_total' => $quote['estimated_total'],
        ];
    }
}
