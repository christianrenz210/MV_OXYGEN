<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\Activity;
use App\Models\Customer;
use App\Models\RentalRequest;
use App\Models\Rental;
use App\Models\User;
use App\Rules\PhilippineMobileNumber;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Inertia\Inertia;
use App\Rules\UnusedGcashReference;

class UserRentalController extends Controller
{
    public function index()
    {
        $user = Auth::user();
        
        // Find customer record for this user
        $customer = Customer::where('name', $user->name)->first();
        
        if (!$customer) {
            $rentalRequests = collect([]);
            $billingInfo = [];
            $totalOutstandingBalance = 0;
        } else {
            $rentalRequests = RentalRequest::where('customer_id', $customer->id)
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
                    $remainingBalance = max($totalAmount - $depositAmount, 0);
                    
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
        $tankTypes = \App\Models\Tank::where('status', 'available')
            ->where('quantity', '>', 0)
            ->get(['tank_type', 'price', 'quantity', 'image'])
            ->map(function ($tank) {
                // Convert image path to full URL if it exists
                $imageUrl = null;
                if ($tank->image) {
                    if (str_starts_with($tank->image, 'http')) {
                        $imageUrl = $tank->image;
                    } elseif (str_starts_with($tank->image, '/storage/')) {
                        $imageUrl = asset($tank->image);
                    } else {
                        $imageUrl = Storage::url($tank->image);
                    }
                }

                return [
                    'type' => $tank->tank_type,
                    'price' => (float) $tank->price,
                    'quantity' => $tank->quantity,
                    'image' => $imageUrl
                ];
            })
            ->unique('type')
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
                    $remainingBalance = max($totalAmount - $depositAmount, 0);
                    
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
                ['title' => 'New Request', 'href' => '/user/rentals/create']
            ],
            'tankTypes' => $tankTypes,
            'tankSizes' => config('tanks.sizes'),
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
        $validator = Validator::make($request->all(), [
            'request_type' => 'required|in:rental',
            'recipient_name' => 'required|string|max:255',
            'tank_type' => 'required|string|max:255',
            'tank_size' => 'required|string|max:255',
            'quantity' => 'required|integer|min:1',
            'purpose' => 'required|string|max:1000',
            'contact_number' => ['required', 'string', 'max:20', new PhilippineMobileNumber()],
            'address' => 'required_if:pickup_type,delivery|string|max:500',
            'pickup_type' => 'required|in:delivery,pickup',
            'priority' => 'required|in:low,normal,high,urgent',
            'payment_type' => 'required|in:partial,full',
            'payment_method' => 'required|in:cash,gcash',
            'amount_paid' => 'required|numeric|min:0',
            'cash_amount' => 'required_if:payment_method,cash|nullable|numeric|min:0',
            'reference_number' => [
                'required_if:payment_method,gcash',
                'nullable',
                'string',
                'max:255',
                // A GCash reference identifies one transfer, so it can back only one payment.
                new UnusedGcashReference(),
            ],
        ], [
            'reference_number.unique' => 'This GCash reference number has already been used for another order. Upload the receipt for a new payment.',
        ]);

        if ($validator->fails()) {
            return redirect()->back()
                ->withErrors($validator)
                ->withInput();
        }

        $user = Auth::user();

        // Find or create customer record for this user
        $customer = Customer::firstOrCreate(
            ['name' => $user->name], // Use name as identifier since there's no user_id field
            [
                'contact_number' => $request->contact_number,
                'address' => $request->address ?? 'Pickup',
                'status' => 'active',
                'total_rentals' => 0,
                'join_date' => now(),
            ]
        );

        // Resolve unit price to validate the claimed amount paid against the order total.
        $primaryTankType = trim(explode(',', (string) $request->tank_type)[0] ?? '');
        $tank = \App\Models\Tank::where('tank_type', $primaryTankType)->first();
        $quantity = max((int) $request->quantity, 1);

        if ($tank && $quantity > (int) $tank->quantity) {
            return redirect()->back()
                ->withErrors(['quantity' => "Only {$tank->quantity} of this tank are in stock."])
                ->withInput();
        }

        $totalAmount = (float) ($tank->price ?? 0) * $quantity;

        if ($totalAmount > 0 && (float) $request->amount_paid > $totalAmount) {
            return redirect()->back()
                ->withErrors(['amount_paid' => 'Amount paid cannot exceed the order total of PHP ' . number_format($totalAmount, 2) . '.'])
                ->withInput();
        }

        // Prepare rental data with required fields
        $rentalData = [
            'customer_id' => $customer->id,
            'recipient_name' => $request->recipient_name,
            'request_type' => $request->request_type,
            'product_id' => null,
            'tank_type' => $request->tank_type,
            'tank_size' => $request->tank_size,
            'quantity' => $quantity,
            'start_date' => now()->format('Y-m-d'),
            'end_date' => now()->addDays(7)->format('Y-m-d'),
            'purpose' => $request->purpose,
            'contact_number' => $request->contact_number,
            'address' => $request->address ?? 'Pickup at Store',
            'status' => 'pending',
            'priority' => $request->priority ?? 'normal',
            'delivery_fee' => $request->pickup_type === 'delivery' ? ($request->delivery_fee ?? 0) : 0,
            'payment_type' => $request->payment_type,
            'payment_method' => $request->payment_method,
            'amount_paid' => $request->amount_paid,
            'cash_amount' => $request->payment_method === 'cash' ? $request->cash_amount : null,
            'reference_number' => $request->payment_method === 'gcash' ? $request->reference_number : null,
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
                'message' => "New {$request->request_type} request for {$request->tank_type} from {$customer->name}",
                'link' => "/rentals/{$rentalRequest->id}",
                'read' => false,
            ]);
        }

        return redirect()->back()
            ->with('success', 'Rental request submitted successfully!')
            ->with('new_request_id', $rentalRequest->id)
            ->with('new_tracking_number', $rentalRequest->tracking_number);
    }

    public function history()
    {
        $user = Auth::user();

        // Find customer record for this user
        $customer = Customer::where('name', $user->name)->first();

        if ($customer) {
            $rentalRequests = RentalRequest::where('customer_id', $customer->id)
                ->with(['assignedTank', 'maintenance'])
                ->orderBy('created_at', 'desc')
                ->get();
        } else {
            $rentalRequests = collect([]);
        }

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
                    $remainingBalance = max($totalAmount - $depositAmount, 0);
                    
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
            'rentalRequests' => $rentalRequests,
            'stats' => $stats,
            'billingInfo' => $billingInfo,
            'totalOutstandingBalance' => $totalOutstandingBalance,
            'auth' => [
                'user' => $user
            ]
        ]);
    }

    public function clearHistory()
    {
        $user = Auth::user();

        // Find customer record for this user
        $customer = Customer::where('name', $user->name)->first();

        if ($customer) {
            // Delete only completed, rejected, and canceled requests
            // Keep pending and approved requests
            RentalRequest::where('customer_id', $customer->id)
                ->whereIn('status', ['completed', 'rejected', 'canceled'])
                ->delete();
        }

        return redirect()->route('user.history')
            ->with('success', 'History cleared successfully!');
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
                    $remainingBalance = max($totalAmount - $depositAmount, 0);
                    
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
            'billingInfo' => $billingInfo,
            'totalOutstandingBalance' => $totalOutstandingBalance,
            'auth' => [
                'user' => $user
            ]
        ]);
    }

    public function updateProfile(Request $request)
    {
        $user = Auth::user();

        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'contact_number' => ['nullable', 'string', 'max:20', new PhilippineMobileNumber()],
            'address' => 'nullable|string|max:500',
            'profile_image' => 'nullable|image|mimes:jpeg,png,jpg,gif|max:10240',
        ]);

        $updateData = [
            'name' => $validated['name'],
            'contact_number' => $validated['contact_number'] ?? null,
            'address' => $validated['address'] ?? null,
        ];

        // Handle profile image upload
        if ($request->hasFile('profile_image')) {
            \Log::info('Profile image upload attempt for user: ' . $user->id);

            // Ensure storage directory exists
            if (!Storage::disk('public')->exists('profile-images')) {
                Storage::disk('public')->makeDirectory('profile-images');
                \Log::info('Created profile-images directory');
            }

            // Delete old profile image if exists
            if ($user->profile_image) {
                $oldPath = str_replace('/storage/', '', $user->profile_image);
                if (Storage::disk('public')->exists($oldPath)) {
                    Storage::disk('public')->delete($oldPath);
                    \Log::info('Deleted old profile image: ' . $oldPath);
                }
            }

            $file = $request->file('profile_image');
            $filename = time() . '_' . $file->getClientOriginalName();
            $path = $file->storeAs('profile-images', $filename, 'public');
            $updateData['profile_image'] = $path;

            \Log::info('Profile image uploaded successfully: ' . $updateData['profile_image']);
        }

        $user->update($updateData);

        // Update customer profile_image if customer exists
        $customer = \App\Models\Customer::where('name', $user->name)->first();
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

        $customer = Customer::where('name', $user->name)->first();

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
            'pickup_type' => $rentalRequest->delivery_address ? 'delivery' : 'pickup',
            'created_at' => $rentalRequest->created_at,
            'activities' => $activities,
        ];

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
        $tankTypes = \App\Models\Tank::where('status', 'available')
            ->where('quantity', '>', 0)
            ->get(['tank_type', 'price', 'quantity', 'image'])
            ->map(function ($tank) {
                // Convert image path to full URL if it exists
                $imageUrl = null;
                if ($tank->image) {
                    if (str_starts_with($tank->image, 'http')) {
                        $imageUrl = $tank->image;
                    } elseif (str_starts_with($tank->image, '/storage/')) {
                        $imageUrl = asset($tank->image);
                    } else {
                        $imageUrl = Storage::url($tank->image);
                    }
                }

                return [
                    'type' => $tank->tank_type,
                    'price' => (float) $tank->price,
                    'quantity' => $tank->quantity,
                    'image' => $imageUrl
                ];
            })
            ->unique('type')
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

        // Convert image path to full URL if it exists
        if ($rentalRequest->assigned_tank && $rentalRequest->assigned_tank->image) {
            if (!str_starts_with($rentalRequest->assigned_tank->image, 'http')) {
                $rentalRequest->assigned_tank->image = \Storage::url($rentalRequest->assigned_tank->image);
            }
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
                    $remainingBalance = max($totalAmount - $depositAmount, 0);
                    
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
            'tankSizes' => config('tanks.sizes'),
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

        $validator = Validator::make($request->all(), [
            'request_type' => 'required|in:rental',
            'tank_type' => 'required|string|max:255',
            'tank_size' => 'required|string|max:255',
            'quantity' => 'required|integer|min:1',
            'purpose' => 'required|string|max:1000',
            'contact_number' => ['required', 'string', 'max:20', new PhilippineMobileNumber()],
            'address' => 'required_if:pickup_type,delivery|string|max:500',
            'pickup_type' => 'required|in:delivery,pickup'
        ]);

        if ($validator->fails()) {
            return redirect()->back()
                ->withErrors($validator)
                ->withInput();
        }

        // Prepare rental data
        $rentalData = [
            'request_type' => $request->request_type,
            'tank_type' => $request->tank_type,
            'tank_size' => $request->tank_size,
            'purpose' => $request->purpose,
            'contact_number' => $request->contact_number,
            'address' => $request->address ?? 'Pickup at Store',
            'delivery_fee' => $request->pickup_type === 'delivery' ? ($request->delivery_fee ?? 0) : 0,
        ];

        $rentalRequest->update($rentalData);

        return redirect()->route('user.rentals.show', $rentalRequest)
            ->with('success', 'Rental request updated successfully!');
    }

    public function cancel(RentalRequest $rentalRequest)
    {
        $user = Auth::user();
        
        // Find customer record for this user
        $customer = Customer::where('name', $user->name)->first();
        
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
        
        // Find customer record for this user (try by name or contact number)
        $customer = Customer::where('name', $user->name)
            ->orWhere('contact_number', $user->phone)
            ->first();
        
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
                    $remainingBalance = max($totalAmount - $depositAmount, 0);
                    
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
            'amount' => 'required|numeric|min:0.01',
            'payment_method' => 'required|string|in:cash,gcash',
            'reference_number' => [
                'required_if:payment_method,gcash', 'nullable', 'string', 'max:255',
                new UnusedGcashReference(),
            ],
            'cash_amount' => 'required_if:payment_method,cash|nullable|numeric|min:0',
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
            'payment_type' => ($newTotalDeposit >= $totalRentalCost) ? 'full' : 'partial',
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
}
