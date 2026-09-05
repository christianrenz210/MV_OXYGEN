<?php

use Illuminate\Support\Facades\Route;
use Inertia\Inertia;
use App\Http\Controllers\CustomerController;

// Serve storage files through Laravel (workaround for Windows junction 403 issue with php artisan serve)
// This must be registered before other routes to take priority over Laravel's default filesystem routes
Route::get('/storage/{path}', function (string $path) {
    $fullPath = storage_path('app/public/' . $path);
    if (!file_exists($fullPath)) {
        abort(404);
    }
    return response()->file($fullPath);
})->where('path', '.*')->name('storage.serve');

use App\Http\Controllers\RentalController;
use App\Http\Controllers\RefillController;
use App\Http\Controllers\CashierController;
use App\Http\Controllers\UserDashboardController;
use App\Http\Controllers\UserRentalController;
use App\Http\Controllers\NotificationController;
use App\Http\Controllers\SupplierController;
use App\Http\Controllers\DepositController;
use App\Http\Controllers\InventoryController;
use App\Http\Controllers\AdminController;
use App\Http\Controllers\ActivityController;
use App\Http\Controllers\SupplierOrderController;
use App\Http\Controllers\PurchaseOrderController;
use App\Http\Controllers\SearchController;
use App\Http\Controllers\OtpController;
use App\Http\Controllers\TrackingController;
use Illuminate\Support\Facades\Mail;

Route::get('/', function () {
    return Inertia::render('welcome');
})->name('home');

Route::get('/faq', function () {
    return Inertia::render('faq');
})->name('faq');

Route::get('/contact', function () {
    return Inertia::render('contact');
})->name('contact');

// Public tracking routes
Route::get('/track', function () {
    return redirect()->route('home');
})->name('track');
Route::get('/track/lookup', [TrackingController::class, 'lookup'])->name('track.lookup');
Route::get('/track/{trackingNumber}', [TrackingController::class, 'show'])->name('track.show');

// OTP Routes (accessible without authentication)
Route::post('send-otp', [OtpController::class, 'sendOtp'])->name('otp.send');
Route::post('verify-otp', [OtpController::class, 'verifyOtp'])->name('otp.verify-unauthenticated');
Route::post('resend-otp', [OtpController::class, 'resendOtp'])->name('otp.resend-unauthenticated');

Route::get('/debug-mail', function () {
    $mailConfig = [
        'mailer' => config('mail.default'),
        'host' => config('mail.mailers.smtp.host'),
        'port' => config('mail.mailers.smtp.port'),
        'encryption' => config('mail.mailers.smtp.encryption'),
        'username' => config('mail.mailers.smtp.username') ? 'set' : 'not set',
        'password' => config('mail.mailers.smtp.password') ? 'set' : 'not set',
        'from_address' => config('mail.from.address'),
        'ehlo_domain' => config('mail.mailers.smtp.local_domain'),
        'timeout' => config('mail.mailers.smtp.timeout'),
        'has_stream' => isset(config('mail.mailers.smtp')['stream']) ? 'yes' : 'no',
        'app_url' => config('app.url'),
    ];

    $phpInfo = [
        'openssl' => extension_loaded('openssl') ? 'yes' : 'no',
        'sockets' => extension_loaded('sockets') ? 'yes' : 'no',
        'env_app_url' => env('APP_URL'),
        'env_mail_host' => env('MAIL_HOST'),
        'env_mail_port' => env('MAIL_PORT'),
        'env_mail_ehlo' => env('MAIL_EHLO_DOMAIN'),
    ];

    $tests = [];

    // DNS resolution
    $dns = dns_get_record('smtp.gmail.com', DNS_A | DNS_AAAA);
    $tests['dns'] = !empty($dns) ? $dns : 'FAILED - No DNS records';

    // Test ports
    foreach ([465, 587, 25] as $port) {
        try {
            $fp = @fsockopen('smtp.gmail.com', $port, $errno, $errstr, 5);
            if ($fp) {
                $tests["port_{$port}"] = "SUCCESS";
                fclose($fp);
            } else {
                $tests["port_{$port}"] = "FAILED - ({$errno}) {$errstr}";
            }
        } catch (\Exception $e) {
            $tests["port_{$port}"] = 'EXCEPTION: ' . $e->getMessage();
        }
    }

    // General internet connectivity test
    try {
        $fp = @fsockopen('google.com', 443, $errno, $errstr, 5);
        if ($fp) {
            $tests['google_443'] = 'SUCCESS';
            fclose($fp);
        } else {
            $tests['google_443'] = "FAILED - ({$errno}) {$errstr}";
        }
    } catch (\Exception $e) {
        $tests['google_443'] = 'EXCEPTION: ' . $e->getMessage();
    }

    // Actually attempt a test send and capture the raw result/error
    $sendTest = [];
    try {
        Mail::raw('OTP debug test', function ($message) {
            $message->to('christianrenzledesma210@gmail.com')->subject('OTP Debug Test');
        });
        $sendTest['status'] = 'sent_ok';
    } catch (\Exception $e) {
        $sendTest['status'] = 'error';
        $sendTest['message'] = $e->getMessage();
    }

    return response()->json([
        'app_version' => '2026-08-23-sendgrid-direct-v7',
        'failover_mailers' => config('mail.mailers.failover.mailers'),
        'sendgrid_configured' => (bool) config('services.sendgrid.api_key'),
        'sendgrid_transport' => config('mail.mailers.sendgrid.transport'),
        'commit' => trim(@shell_exec('git rev-parse HEAD 2>/dev/null') ?: 'unknown'),
        'env_seen' => [
            'RENDER' => getenv('RENDER') ?: 'NOT SET',
            'SENDGRID_API_KEY' => getenv('SENDGRID_API_KEY') ? 'SET (' . substr(getenv('SENDGRID_API_KEY'), 0, 6) . '...)' : 'NOT SET',
            'MAIL_MAILER' => getenv('MAIL_MAILER') ?: 'NOT SET',
            'APP_ENV' => getenv('APP_ENV') ?: 'NOT SET',
        ],
        'config' => $mailConfig,
        'php' => $phpInfo,
        'tests' => $tests,
        'send_test' => $sendTest,
    ]);
})->name('debug.mail');

Route::middleware(['auth'])->group(function () {
    // Search Route
    Route::get('/search', [SearchController::class, 'search'])->name('search');

    // User Dashboard Routes
    Route::get('user/dashboard', [UserDashboardController::class, 'index'])->name('user.dashboard');
    Route::get('user/dashboard-test', function () {
        return Inertia::render('user/dashboard-test');
    })->name('user.dashboard.test');
    
    // User Rental Routes
    Route::get('user/rentals', [UserRentalController::class, 'index'])->name('user.rentals.index');
    Route::get('user/rentals/create', [UserRentalController::class, 'create'])->name('user.rentals.create');
    Route::post('user/rentals', [UserRentalController::class, 'store'])->name('user.rentals.store');
    Route::get('user/rentals/{rentalRequest}', [UserRentalController::class, 'show'])->name('user.rentals.show');
    Route::get('user/rentals/{rentalRequest}/edit', [UserRentalController::class, 'edit'])->name('user.rentals.edit');
    Route::get('user/rentals/{rentalRequest}/track', [UserRentalController::class, 'track'])->name('user.rentals.track');
    Route::put('user/rentals/{rentalRequest}', [UserRentalController::class, 'update'])->name('user.rentals.update');
    Route::post('user/rentals/{rentalRequest}/update-image', [UserRentalController::class, 'updateImage'])->name('user.rentals.update-image');
    Route::post('user/rentals/{rentalRequest}/cancel', [UserRentalController::class, 'cancel'])->name('user.rentals.cancel');
    Route::post('user/rentals/{rentalRequest}/pay-remaining', [UserRentalController::class, 'payRemainingBalance'])->name('user.rentals.pay-remaining');
    Route::get('user/history', [UserRentalController::class, 'history'])->name('user.history');
    Route::post('user/history/clear', [UserRentalController::class, 'clearHistory'])->name('user.history.clear');
    Route::get('user/settings', [UserRentalController::class, 'settings'])->name('user.settings');
    Route::post('user/settings/profile', [UserRentalController::class, 'updateProfile'])->name('user.settings.profile');
    Route::post('user/settings/notifications', [UserRentalController::class, 'updateNotifications'])->name('user.settings.notifications');
    Route::post('user/settings/preferences', [UserRentalController::class, 'updatePreferences'])->name('user.settings.preferences');
    
    // Admin Dashboard Routes
    Route::get('dashboard', function () {
        $page = request()->get('rental_page', 1);
        $perPage = 2;
        $period = request()->get('period', 'daily');
        $month = request()->get('month', null); // Format: YYYY-MM

        // Fetch activities with limited relationships for performance
        $activities = \App\Models\Activity::with(['user:id,name'])
            ->latest()
            ->limit(20)
            ->get();

        // Calculate rental statistics based on period
        switch ($period) {
            case 'daily':
                // For daily, use separate optimized queries
                $pendingCount = \App\Models\RentalRequest::where('status', 'pending')
                    ->whereDate('created_at', today())
                    ->count();
                $approvedCount = \App\Models\RentalRequest::where('status', 'approved')
                    ->whereHas('rental', function($q) {
                        $q->whereDate('pickup_date', today());
                    })
                    ->count();
                $rejectedCount = \App\Models\RentalRequest::where('status', 'rejected')
                    ->whereDate('updated_at', today())
                    ->count();
                $completedCount = \App\Models\RentalRequest::where('status', 'completed')
                    ->whereDate('updated_at', today())
                    ->count();
                break;
            case 'weekly':
                // Filter each status by its relevant date field within the current week
                $pendingCount = \App\Models\RentalRequest::where('status', 'pending')
                    ->whereBetween('created_at', [now()->startOfWeek(), now()->endOfWeek()])
                    ->count();
                $approvedCount = \App\Models\RentalRequest::where('status', 'approved')
                    ->whereHas('rental', function($q) {
                        $q->whereBetween('pickup_date', [now()->startOfWeek(), now()->endOfWeek()]);
                    })
                    ->count();
                $rejectedCount = \App\Models\RentalRequest::where('status', 'rejected')
                    ->whereBetween('updated_at', [now()->startOfWeek(), now()->endOfWeek()])
                    ->count();
                $completedCount = \App\Models\RentalRequest::where('status', 'completed')
                    ->whereBetween('updated_at', [now()->startOfWeek(), now()->endOfWeek()])
                    ->count();
                break;
            case 'monthly':
                // Filter each status by its relevant date field within the selected month
                $monthDate = $month ? \Carbon\Carbon::createFromFormat('Y-m', $month) : now();
                $pendingCount = \App\Models\RentalRequest::where('status', 'pending')
                    ->whereYear('created_at', $monthDate->year)
                    ->whereMonth('created_at', $monthDate->month)
                    ->count();
                $approvedCount = \App\Models\RentalRequest::where('status', 'approved')
                    ->whereHas('rental', function($q) use ($monthDate) {
                        $q->whereYear('pickup_date', $monthDate->year)
                          ->whereMonth('pickup_date', $monthDate->month);
                    })
                    ->count();
                $rejectedCount = \App\Models\RentalRequest::where('status', 'rejected')
                    ->whereYear('updated_at', $monthDate->year)
                    ->whereMonth('updated_at', $monthDate->month)
                    ->count();
                $completedCount = \App\Models\RentalRequest::where('status', 'completed')
                    ->whereYear('updated_at', $monthDate->year)
                    ->whereMonth('updated_at', $monthDate->month)
                    ->count();
                break;
            default:
                $pendingCount = \App\Models\RentalRequest::where('status', 'pending')->count();
                $approvedCount = \App\Models\RentalRequest::where('status', 'approved')->count();
                $rejectedCount = \App\Models\RentalRequest::where('status', 'rejected')->count();
                $completedCount = \App\Models\RentalRequest::where('status', 'completed')->count();
                break;
        }

        // Calculate daily sales
        $todaySales = \App\Models\Sale::whereDate('created_at', today())->sum('total_amount');
        $todaySalesCount = \App\Models\Sale::whereDate('created_at', today())->count();

        $pendingRentalRequests = \App\Models\RentalRequest::with(['customer:id,name'])
            ->where('status', 'pending')
            ->orderBy('created_at', 'desc')
            ->skip(($page - 1) * $perPage)
            ->take($perPage)
            ->get();

        $totalPending = \App\Models\RentalRequest::where('status', 'pending')->count();

        $salesRangeStart = now()->subDays(6)->startOfDay();
        $salesRangeEnd = now()->endOfDay();

        $salesAggregates = \App\Models\Sale::selectRaw('DATE(created_at) as sale_date')
            ->selectRaw('SUM(total_amount) as total_amount')
            ->selectRaw('COUNT(*) as total_transactions')
            ->whereBetween('created_at', [$salesRangeStart, $salesRangeEnd])
            ->groupBy('sale_date')
            ->get()
            ->keyBy('sale_date');

        $referenceDate = now();
        $salesChartData = [];
        $transactionsChartData = [];

        for ($i = 6; $i >= 0; $i--) {
            $day = $referenceDate->copy()->subDays($i);
            $dateKey = $day->toDateString();
            $aggregate = $salesAggregates->get($dateKey);

            $salesChartData[] = [
                'label' => $day->format('M d'),
                'amount' => $aggregate ? (float) $aggregate->total_amount : 0,
            ];

            $transactionsChartData[] = [
                'label' => $day->format('M d'),
                'count' => $aggregate ? (int) $aggregate->total_transactions : 0,
            ];
        }

        return Inertia::render('dashboard', [
            'breadcrumbs' => [
                ['title' => 'Dashboard', 'href' => '/dashboard']
            ],
            'activities' => $activities,
            'rentalStats' => [
                'pending' => $pendingCount,
                'approved' => $approvedCount,
                'rejected' => $rejectedCount,
                'completed' => $completedCount,
            ],
            'dailySales' => [
                'total' => $todaySales,
                'count' => $todaySalesCount,
            ],
            'pendingRentalRequests' => $pendingRentalRequests,
            'rentalPagination' => [
                'currentPage' => $page,
                'totalPages' => ceil($totalPending / $perPage),
                'hasNext' => $page < ceil($totalPending / $perPage),
                'hasPrev' => $page > 1
            ],
            'salesChartData' => $salesChartData,
            'transactionsChartData' => $transactionsChartData,
            'tanks' => \App\Models\Tank::orderBy('tank_type')->get(),
            'auth' => [
                'user' => auth()->user()
            ]
        ]);
    })->name('dashboard');
    
    // Customer Routes
    Route::get('customer', [CustomerController::class, 'index'])->name('customer');
    Route::get('customer/{id}', [CustomerController::class, 'show'])->name('customer.show');
    Route::post('customer', [CustomerController::class, 'store'])->name('customer.store');
    Route::get('customer/{id}/edit', [CustomerController::class, 'edit'])->name('customer.edit');
    Route::put('customer/{id}', [CustomerController::class, 'update'])->name('customer.update');
    Route::post('customer/{id}/archive', [CustomerController::class, 'archive'])->name('customer.archive');
    Route::post('customer/{id}/restore', [CustomerController::class, 'restore'])->name('customer.restore');
    Route::delete('customer/{id}', [CustomerController::class, 'destroy'])->name('customer.destroy');
    
    // Cashier Routes
    Route::get('cashier', [CashierController::class, 'index'])->name('cashier.index');
    Route::get('cashier/end-shift', function() {
        return redirect()->route('cashier.index');
    })->name('cashier.end-shift.redirect');
    Route::post('cashier/start-shift', [CashierController::class, 'startShift'])->name('cashier.start-shift');
    Route::post('cashier/process', [CashierController::class, 'processSale'])->name('cashier.process');
    Route::post('cashier/end-shift', [CashierController::class, 'endShift'])->name('cashier.end-shift');
    
        
    // Activity Routes
    Route::get('activity-logs', [ActivityController::class, 'index'])->name('activity-logs.index');
    
    // Rental Routes
    Route::get('rentals', [RentalController::class, 'index'])->name('rentals.index');
    Route::get('rentals/{rentalRequest}', [RentalController::class, 'show'])->name('rentals.show');

    // Refill Routes
    Route::get('refills', [RefillController::class, 'index'])->name('refills.index');
    Route::get('refills/{rentalRequest}', [RefillController::class, 'show'])->name('refills.show');
    Route::post('refills', [RefillController::class, 'store'])->name('refills.store');
    Route::post('refills/{rentalRequest}/approve', [RefillController::class, 'approve'])->name('refills.approve');
    Route::post('refills/{rentalRequest}/dispatch', [RefillController::class, 'dispatchDelivery'])->name('refills.dispatch');
    Route::post('refills/{rentalRequest}/reject', [RefillController::class, 'reject'])->name('refills.reject');
    Route::post('refills/{rentalRequest}/return', [RefillController::class, 'markAsReturned'])->name('refills.return');
    Route::put('refills/{rentalRequest}/notes', [RefillController::class, 'updateNotes'])->name('refills.update-notes');

    // Supplier Routes
    Route::get('suppliers', [SupplierController::class, 'index'])->name('suppliers.index');

    // Admin Settings Route
    Route::get('admin/settings', [AdminController::class, 'settings'])->name('admin.settings');
    Route::post('admin/settings/profile', [AdminController::class, 'updateProfile'])->name('admin.settings.profile');
    Route::post('admin/settings/profile-image', [AdminController::class, 'updateProfileImage'])->name('admin.settings.profile.image');
    Route::post('admin/backup', [AdminController::class, 'backup'])->name('admin.backup');
    Route::post('admin/restore', [AdminController::class, 'restore'])->name('admin.restore');
    Route::get('admin/backups', [AdminController::class, 'listBackups'])->name('admin.backups.list');
    Route::get('admin/backups/{filename}/download', [AdminController::class, 'downloadBackup'])->name('admin.backups.download');
    Route::delete('admin/backups/{filename}', [AdminController::class, 'deleteBackup'])->name('admin.backups.delete');

    // User Management Routes
    Route::get('users', [UserRentalController::class, 'usersIndex'])->name('users.index');
    Route::post('users/{id}/archive', [UserRentalController::class, 'archiveUser'])->name('users.archive');
    Route::post('users/{id}/restore', [UserRentalController::class, 'restoreUser'])->name('users.restore');
    Route::get('suppliers/create', [SupplierController::class, 'create'])->name('suppliers.create');
    Route::post('suppliers', [SupplierController::class, 'store'])->name('suppliers.store');
    Route::get('suppliers/{supplier}/edit', [SupplierController::class, 'edit'])->name('suppliers.edit');
    Route::put('suppliers/{supplier}', [SupplierController::class, 'update'])->name('suppliers.update');
    Route::delete('suppliers/{supplier}', [SupplierController::class, 'destroy'])->name('suppliers.destroy');

    // Deposit Routes
    Route::post('deposits', [DepositController::class, 'store'])->name('deposits.store');
    Route::put('deposits/{deposit}', [DepositController::class, 'update'])->name('deposits.update');
    Route::delete('deposits/{deposit}', [DepositController::class, 'destroy'])->name('deposits.destroy');
    Route::post('rentals/{rental}/deposit', [DepositController::class, 'updateRentalDeposit'])->name('rentals.deposit.update');

    // Inventory Routes
    Route::get('inventory', [InventoryController::class, 'index'])->name('inventory.index');
    Route::post('inventory', [InventoryController::class, 'store'])->name('inventory.store');
    Route::put('inventory/{tank}', [InventoryController::class, 'update'])->name('inventory.update');
    Route::post('inventory/maintenance', [InventoryController::class, 'storeMaintenance'])->name('inventory.maintenance.store');
    Route::post('inventory/maintenance/{maintenance}/start', [InventoryController::class, 'startMaintenance'])->name('inventory.maintenance.start');
    Route::post('inventory/maintenance/{maintenance}/complete', [InventoryController::class, 'completeMaintenance'])->name('inventory.maintenance.complete');

    // Purchase Order Routes
    Route::get('purchase-order', [PurchaseOrderController::class, 'index'])->name('purchase-order.index');
    Route::post('purchase-order', [PurchaseOrderController::class, 'store'])->name('purchase-order.store');
    Route::post('purchase-order/{order}/ship', [PurchaseOrderController::class, 'ship'])->name('purchase-order.ship');
    Route::post('purchase-order/{order}/receive', [PurchaseOrderController::class, 'receiveItems'])->name('purchase-order.receive');
    Route::post('purchase-order/{order}/mark-received', [PurchaseOrderController::class, 'markReceived'])->name('purchase-order.mark-received');
    Route::post('purchase-order/{order}/cancel', [PurchaseOrderController::class, 'cancel'])->name('purchase-order.cancel');

    // Supplier Order Routes (Admin)
    Route::get('admin/supplier-orders', [SupplierOrderController::class, 'index'])->name('admin.supplier-orders.index');
    Route::post('admin/supplier-orders', [SupplierOrderController::class, 'store'])->name('admin.supplier-orders.store');
    Route::post('admin/supplier-orders/{order}/receive', [SupplierOrderController::class, 'receive'])->name('admin.supplier-orders.receive');
    Route::post('admin/supplier-orders/{order}/cancel', [SupplierOrderController::class, 'cancel'])->name('admin.supplier-orders.cancel');
    Route::put('admin/supplier-orders/{order}/payment', [SupplierOrderController::class, 'updatePayment'])->name('admin.supplier-orders.payment');

    // Supplier Order Routes (Supplier)
    Route::get('supplier/dashboard', [SupplierOrderController::class, 'supplierIndex'])->name('supplier.dashboard');
    Route::get('supplier/orders', [SupplierOrderController::class, 'supplierOrders'])->name('supplier.orders');
    Route::post('supplier/orders/{order}/ship', [SupplierOrderController::class, 'ship'])->name('supplier.orders.ship');
    Route::post('supplier/orders/{order}/cancel', [SupplierOrderController::class, 'cancel'])->name('supplier.orders.cancel');
    
    // Supplier Products Routes
    Route::get('supplier/products', [SupplierOrderController::class, 'supplierProducts'])->name('supplier.products');
    Route::post('supplier/products', [SupplierOrderController::class, 'storeProduct'])->name('supplier.products.store');
    Route::put('supplier/products/{product}', [SupplierOrderController::class, 'updateProduct'])->name('supplier.products.update');
    Route::delete('supplier/products/{product}', [SupplierOrderController::class, 'destroyProduct'])->name('supplier.products.destroy');

    // Supplier Settings Routes
    Route::get('supplier/settings', [SupplierOrderController::class, 'settings'])->name('supplier.settings');
    Route::post('supplier/settings/profile', [SupplierOrderController::class, 'updateProfile'])->name('supplier.settings.profile');

    // Rental Routes (Approve, Reject, etc.)
    Route::post('rentals/{rentalRequest}/approve', [RentalController::class, 'approve'])->name('rentals.approve');
    Route::post('rentals/{rentalRequest}/dispatch', [RentalController::class, 'dispatchDelivery'])->name('rentals.dispatch');
    Route::post('rentals/{rentalRequest}/reject', [RentalController::class, 'reject'])->name('rentals.reject');
    Route::post('rentals/{rentalRequest}/cancel', [RentalController::class, 'cancel'])->name('rentals.cancel');
    Route::post('rentals/{rentalRequest}/return', [RentalController::class, 'markAsReturned'])->name('rentals.return');
    Route::put('rentals/{rentalRequest}/notes', [RentalController::class, 'updateNotes'])->name('rentals.update-notes');
    Route::post('rentals/{rentalRequest}/pay-remaining-balance', [RentalController::class, 'payRemainingBalance'])->name('rentals.pay-remaining-balance');
    
    // Rider Delivery Routes
    Route::get('rider/dashboard', [\App\Http\Controllers\RiderController::class, 'index'])->name('rider.dashboard');
    Route::post('rider/deliveries/{rentalRequest}/start', [\App\Http\Controllers\RiderController::class, 'startDelivery'])->name('rider.deliveries.start');
    Route::post('rider/deliveries/{rentalRequest}/deliver', [\App\Http\Controllers\RiderController::class, 'deliver'])->name('rider.deliveries.deliver');
    Route::post('rider/deliveries/{rentalRequest}/location', [\App\Http\Controllers\RiderController::class, 'updateLocation'])->name('rider.deliveries.location');

    // Notification Routes
    Route::get('notifications', [NotificationController::class, 'index'])->name('notifications.index');
    Route::post('notifications/{notification}/read', [NotificationController::class, 'markAsRead'])->name('notifications.read');
    Route::post('notifications/read-all', [NotificationController::class, 'markAllAsRead'])->name('notifications.read-all');
    Route::delete('notifications/{notification}', [NotificationController::class, 'destroy'])->name('notifications.destroy');
    
    // Reports Route
    Route::get('reports', function () {
        $period = request('period', 'monthly');
        $compareMode = request('compare', 'none');
        $customStartDate = request('start_date');
        $customEndDate = request('end_date'); // daily, weekly, monthly
        
        $chartData = collect();
        $tableData = collect();
        
        if ($period === 'daily') {
            // Last 7 days
            for ($i = 6; $i >= 0; $i--) {
                $date = now()->subDays($i);
                $dayName = $date->format('D'); // Mon, Tue, etc.
                
                $rentalCount = \App\Models\Rental::whereDate('created_at', $date->toDateString())
                    ->count();
                
                $salesTotal = \App\Models\Sale::whereDate('created_at', $date->toDateString())
                    ->sum('total_amount') ?? 0;
                
                $refillCount = \App\Models\RentalRequest::whereDate('created_at', $date->toDateString())
                    ->count();
                
                $chartData->push([
                    'label' => $dayName,
                    'rentals' => $rentalCount,
                    'sales' => (float) $salesTotal,
                    'refills' => $refillCount
                ]);
                
                // Get detailed data for tables
                $rentals = \App\Models\Rental::whereDate('created_at', $date->toDateString())
                    ->with(['customer', 'tank', 'rentalRequest'])
                    ->get();
                    
                foreach ($rentals as $rental) {
                    $tankType = 'N/A';
                    if ($rental->tank && $rental->tank->tank_type) {
                        $tankType = $rental->tank->tank_type;
                    } elseif ($rental->rentalRequest && $rental->rentalRequest->tank_type) {
                        $tankType = $rental->rentalRequest->tank_type;
                    }
                    
                    $tableData->push([
                        'period' => $dayName,
                        'type' => 'rental',
                        'customer_name' => $rental->customer->name ?? 'Unknown',
                        'amount' => $rental->total_amount ?? 0,
                        'tank_type' => $tankType
                    ]);
                }
                
                $sales = \App\Models\Sale::whereDate('created_at', $date->toDateString())
                    ->with('user')
                    ->get();
                    
                foreach ($sales as $sale) {
                    $tankType = 'N/A';
                    if (isset($sale->items[0]['tank_type'])) {
                        $tankType = $sale->items[0]['tank_type'];
                    }
                    
                    $tableData->push([
                        'period' => $dayName,
                        'full_date' => $sale->created_at->format('M d, Y'),
                        'type' => 'sale',
                        'customer_name' => $sale->customer_name,
                        'amount' => $sale->total_amount,
                        'tank_type' => $tankType
                    ]);
                }
                
                $refills = \App\Models\RentalRequest::whereDate('created_at', $date->toDateString())
                    ->with('customer')
                    ->get();
                    
                foreach ($refills as $refill) {
                    $tableData->push([
                        'period' => $dayName,
                        'type' => 'refill',
                        'customer_name' => $refill->customer->name ?? 'Unknown',
                        'amount' => 0,
                        'tank_type' => $refill->tank_type ?? 'N/A'
                    ]);
                }
            }
        } elseif ($period === 'weekly') {
            // Last 4 weeks
            for ($i = 3; $i >= 0; $i--) {
                $startOfWeek = now()->subWeeks($i)->startOfWeek();
                $endOfWeek = now()->subWeeks($i)->endOfWeek();
                $weekLabel = 'Week ' . now()->subWeeks($i)->weekOfYear;
                
                $rentalCount = \App\Models\Rental::whereBetween('created_at', [$startOfWeek, $endOfWeek])
                    ->count();
                
                $salesTotal = \App\Models\Sale::whereBetween('created_at', [$startOfWeek, $endOfWeek])
                    ->sum('total_amount') ?? 0;
                
                $refillCount = \App\Models\RentalRequest::whereBetween('created_at', [$startOfWeek, $endOfWeek])
                    ->count();
                
                $chartData->push([
                    'label' => $weekLabel,
                    'rentals' => $rentalCount,
                    'sales' => (float) $salesTotal,
                    'refills' => $refillCount
                ]);
                
                // Get detailed data for tables
                $rentals = \App\Models\Rental::whereBetween('created_at', [$startOfWeek, $endOfWeek])
                    ->with(['customer', 'tank', 'rentalRequest'])
                    ->get();
                    
                foreach ($rentals as $rental) {
                    $tankType = 'N/A';
                    if ($rental->tank && $rental->tank->tank_type) {
                        $tankType = $rental->tank->tank_type;
                    } elseif ($rental->rentalRequest && $rental->rentalRequest->tank_type) {
                        $tankType = $rental->rentalRequest->tank_type;
                    }
                    
                    $tableData->push([
                        'period' => $weekLabel,
                        'type' => 'rental',
                        'customer_name' => $rental->customer->name ?? 'Unknown',
                        'amount' => $rental->total_amount ?? 0,
                        'tank_type' => $tankType
                    ]);
                }
                
                $sales = \App\Models\Sale::whereBetween('created_at', [$startOfWeek, $endOfWeek])
                    ->with('user')
                    ->get();
                    
                foreach ($sales as $sale) {
                    $tankType = 'N/A';
                    if (isset($sale->items[0]['tank_type'])) {
                        $tankType = $sale->items[0]['tank_type'];
                    }
                    
                    $tableData->push([
                        'period' => $weekLabel,
                        'full_date' => $sale->created_at->format('M d, Y'),
                        'type' => 'sale',
                        'customer_name' => $sale->customer_name,
                        'amount' => $sale->total_amount,
                        'tank_type' => $tankType
                    ]);
                }
                
                $refills = \App\Models\RentalRequest::whereBetween('created_at', [$startOfWeek, $endOfWeek])
                    ->with('customer')
                    ->get();
                    
                foreach ($refills as $refill) {
                    $tableData->push([
                        'period' => $weekLabel,
                        'type' => 'refill',
                        'customer_name' => $refill->customer->name ?? 'Unknown',
                        'amount' => 0,
                        'tank_type' => $refill->tank_type ?? 'N/A'
                    ]);
                }
            }
        } else {
            // Monthly - Last 6 months (default)
            for ($i = 5; $i >= 0; $i--) {
                $date = now()->subMonths($i);
                $monthName = $date->format('M');
                
                $rentalCount = \App\Models\Rental::whereYear('created_at', $date->year)
                    ->whereMonth('created_at', $date->month)
                    ->count();
                
                $salesTotal = \App\Models\Sale::whereYear('created_at', $date->year)
                    ->whereMonth('created_at', $date->month)
                    ->sum('total_amount') ?? 0;
                
                $refillCount = \App\Models\RentalRequest::whereYear('created_at', $date->year)
                    ->whereMonth('created_at', $date->month)
                    ->count();
                
                $chartData->push([
                    'label' => $monthName,
                    'rentals' => $rentalCount,
                    'sales' => (float) $salesTotal,
                    'refills' => $refillCount
                ]);
                
                // Get detailed data for tables
                $rentals = \App\Models\Rental::whereYear('created_at', $date->year)
                    ->whereMonth('created_at', $date->month)
                    ->with(['customer', 'tank', 'rentalRequest'])
                    ->get();
                    
                foreach ($rentals as $rental) {
                    $tankType = 'N/A';
                    if ($rental->tank && $rental->tank->tank_type) {
                        $tankType = $rental->tank->tank_type;
                    } elseif ($rental->rentalRequest && $rental->rentalRequest->tank_type) {
                        $tankType = $rental->rentalRequest->tank_type;
                    }
                    
                    $tableData->push([
                        'period' => $monthName,
                        'full_date' => $rental->created_at->format('M d, Y'),
                        'type' => 'rental',
                        'customer_name' => $rental->customer->name ?? 'Unknown',
                        'amount' => $rental->total_amount ?? 0,
                        'tank_type' => $tankType
                    ]);
                }
                
                $sales = \App\Models\Sale::whereYear('created_at', $date->year)
                    ->whereMonth('created_at', $date->month)
                    ->with('user')
                    ->get();
                    
                foreach ($sales as $sale) {
                    $tankType = 'N/A';
                    if (isset($sale->items[0]['tank_type'])) {
                        $tankType = $sale->items[0]['tank_type'];
                    }
                    
                    $tableData->push([
                        'period' => $monthName,
                        'full_date' => $sale->created_at->format('M d, Y'),
                        'type' => 'sale',
                        'customer_name' => $sale->customer_name,
                        'amount' => $sale->total_amount,
                        'tank_type' => $tankType
                    ]);
                }
                
                $refills = \App\Models\RentalRequest::whereYear('created_at', $date->year)
                    ->whereMonth('created_at', $date->month)
                    ->with('customer')
                    ->get();
                    
                foreach ($refills as $refill) {
                    $tableData->push([
                        'period' => $monthName,
                        'full_date' => $refill->created_at->format('M d, Y'),
                        'type' => 'refill',
                        'customer_name' => $refill->customer->name ?? 'Unknown',
                        'amount' => 0,
                        'tank_type' => $refill->tank_type ?? 'N/A'
                    ]);
                }
            }
        }
        
        // Calculate totals based on period
        if ($period === 'daily') {
            $totalRentals = \App\Models\Rental::whereDate('created_at', '>=', now()->subDays(7))->count();
            $totalSales = \App\Models\Sale::whereDate('created_at', '>=', now()->subDays(7))->sum('total_amount') ?? 0;
            $currentPeriodRentals = \App\Models\Rental::whereDate('created_at', today())->count();
            $currentPeriodSales = \App\Models\Sale::whereDate('created_at', today())->sum('total_amount') ?? 0;
        } elseif ($period === 'weekly') {
            $totalRentals = \App\Models\Rental::whereBetween('created_at', [now()->subWeeks(4)->startOfWeek(), now()])->count();
            $totalSales = \App\Models\Sale::whereBetween('created_at', [now()->subWeeks(4)->startOfWeek(), now()])->sum('total_amount') ?? 0;
            $currentPeriodRentals = \App\Models\Rental::whereBetween('created_at', [now()->startOfWeek(), now()])->count();
            $currentPeriodSales = \App\Models\Sale::whereBetween('created_at', [now()->startOfWeek(), now()])->sum('total_amount') ?? 0;
        } else {
            $totalRentals = \App\Models\Rental::count();
            $totalSales = \App\Models\Sale::sum('total_amount') ?? 0;
            $currentPeriodRentals = \App\Models\Rental::whereYear('created_at', now()->year)
                ->whereMonth('created_at', now()->month)
                ->count();
            $currentPeriodSales = \App\Models\Sale::whereYear('created_at', now()->year)
                ->whereMonth('created_at', now()->month)
                ->sum('total_amount') ?? 0;
        }
        
        // Get cylinder distribution data from tanks - show current inventory stock only
        $cylinderDistribution = \App\Models\Tank::select('tank_type')
            ->selectRaw('SUM(quantity) as total_quantity')
            ->groupBy('tank_type')
            ->orderBy('total_quantity', 'desc')
            ->get()
            ->map(function ($tank, $index) {
                $colors = ['#3b82f6', '#22c55e', '#f59e0b', '#6b7280', '#8b5cf6', '#ef4444'];
                return [
                    'name' => $tank->tank_type,
                    'quantity' => (int) $tank->total_quantity,
                    'color' => $colors[$index % count($colors)]
                ];
            });
        
        // Calculate comparison data
        $comparisonData = null;
        $comparisonChartData = null;
        
        if ($compareMode === 'today') {
            // Today vs Yesterday
            $todayRentals = \App\Models\Rental::whereDate('created_at', now()->toDateString())->count();
            $todaySales = \App\Models\Rental::whereDate('created_at', now()->toDateString())->sum('total_amount') ?? 0;
            $todayRefills = \App\Models\RentalRequest::whereDate('created_at', now()->toDateString())->count();
            
            $yesterdayRentals = \App\Models\Rental::whereDate('created_at', now()->subDay()->toDateString())->count();
            $yesterdaySales = \App\Models\Rental::whereDate('created_at', now()->subDay()->toDateString())->sum('total_amount') ?? 0;
            $yesterdayRefills = \App\Models\RentalRequest::whereDate('created_at', now()->subDay()->toDateString())->count();
            
            $comparisonData = [
                'today' => [
                    'rentals' => $todayRentals,
                    'sales' => (float) $todaySales,
                    'refills' => $todayRefills
                ],
                'yesterday' => [
                    'rentals' => $yesterdayRentals,
                    'sales' => (float) $yesterdaySales,
                    'refills' => $yesterdayRefills
                ],
                'percentChanges' => [
                    'rentals' => $yesterdayRentals > 0 ? (($todayRentals - $yesterdayRentals) / $yesterdayRentals) * 100 : 0,
                    'sales' => $yesterdaySales > 0 ? (($todaySales - $yesterdaySales) / $yesterdaySales) * 100 : 0,
                    'refills' => $yesterdayRefills > 0 ? (($todayRefills - $yesterdayRefills) / $yesterdayRefills) * 100 : 0
                ]
            ];
            
            // Add comparison data to chart
            $comparisonChartData = [
                ['label' => 'Today', 'rentals' => $todayRentals, 'sales' => (float) $todaySales, 'refills' => $todayRefills],
                ['label' => 'Yesterday', 'rentals' => $yesterdayRentals, 'sales' => (float) $yesterdaySales, 'refills' => $yesterdayRefills]
            ];
        } elseif ($compareMode === 'last30') {
            // Last 30 days comparison
            $last30DaysRentals = \App\Models\Rental::whereDate('created_at', '>=', now()->subDays(30))->count();
            $last30DaysSales = \App\Models\Rental::whereDate('created_at', '>=', now()->subDays(30))->sum('total_amount') ?? 0;
            $last30DaysRefills = \App\Models\RentalRequest::whereDate('created_at', '>=', now()->subDays(30))->count();
            
            $previous30DaysRentals = \App\Models\Rental::whereBetween('created_at', [now()->subDays(60), now()->subDays(30)])->count();
            $previous30DaysSales = \App\Models\Rental::whereBetween('created_at', [now()->subDays(60), now()->subDays(30)])->sum('total_amount') ?? 0;
            $previous30DaysRefills = \App\Models\RentalRequest::whereBetween('created_at', [now()->subDays(60), now()->subDays(30)])->count();
            
            $comparisonData = [
                'last30Days' => [
                    'rentals' => $last30DaysRentals,
                    'sales' => (float) $last30DaysSales,
                    'refills' => $last30DaysRefills
                ],
                'previous30Days' => [
                    'rentals' => $previous30DaysRentals,
                    'sales' => (float) $previous30DaysSales,
                    'refills' => $previous30DaysRefills
                ],
                'percentChanges' => [
                    'rentals' => $previous30DaysRentals > 0 ? (($last30DaysRentals - $previous30DaysRentals) / $previous30DaysRentals) * 100 : 0,
                    'sales' => $previous30DaysSales > 0 ? (($last30DaysSales - $previous30DaysSales) / $previous30DaysSales) * 100 : 0,
                    'refills' => $previous30DaysRefills > 0 ? (($last30DaysRefills - $previous30DaysRefills) / $previous30DaysRefills) * 100 : 0
                ]
            ];
            
            // Add comparison data to chart
            $comparisonChartData = [
                ['label' => 'Last 30 Days', 'rentals' => $last30DaysRentals, 'sales' => (float) $last30DaysSales, 'refills' => $last30DaysRefills],
                ['label' => 'Previous 30 Days', 'rentals' => $previous30DaysRentals, 'sales' => (float) $previous30DaysSales, 'refills' => $previous30DaysRefills]
            ];
        } elseif ($compareMode === 'custom' && $customStartDate && $customEndDate) {
            // Custom date range
            $startDate = \Carbon\Carbon::parse($customStartDate);
            $endDate = \Carbon\Carbon::parse($customEndDate);
            
            $customRentals = \App\Models\Rental::whereBetween('created_at', [$startDate, $endDate])->count();
            $customSales = \App\Models\Rental::whereBetween('created_at', [$startDate, $endDate])->sum('total_amount') ?? 0;
            $customRefills = \App\Models\RentalRequest::whereBetween('created_at', [$startDate, $endDate])->count();
            
            // Compare with same period length from previous period
            $daysDiff = $startDate->diffInDays($endDate) + 1;
            $prevStartDate = $startDate->copy()->subDays($daysDiff);
            $prevEndDate = $endDate->copy()->subDays($daysDiff);
            
            $prevRentals = \App\Models\Rental::whereBetween('created_at', [$prevStartDate, $prevEndDate])->count();
            $prevSales = \App\Models\Rental::whereBetween('created_at', [$prevStartDate, $prevEndDate])->sum('total_amount') ?? 0;
            $prevRefills = \App\Models\RentalRequest::whereBetween('created_at', [$prevStartDate, $prevEndDate])->count();
            
            $comparisonData = [
                'custom' => [
                    'rentals' => $customRentals,
                    'sales' => (float) $customSales,
                    'refills' => $customRefills,
                    'startDate' => $customStartDate,
                    'endDate' => $customEndDate
                ],
                'previous' => [
                    'rentals' => $prevRentals,
                    'sales' => (float) $prevSales,
                    'refills' => $prevRefills,
                    'startDate' => $prevStartDate->toDateString(),
                    'endDate' => $prevEndDate->toDateString()
                ],
                'percentChanges' => [
                    'rentals' => $prevRentals > 0 ? (($customRentals - $prevRentals) / $prevRentals) * 100 : 0,
                    'sales' => $prevSales > 0 ? (($customSales - $prevSales) / $prevSales) * 100 : 0,
                    'refills' => $prevRefills > 0 ? (($customRefills - $prevRefills) / $prevRefills) * 100 : 0
                ]
            ];
            
            // Add comparison data to chart
            $comparisonChartData = [
                ['label' => 'Custom Range', 'rentals' => $customRentals, 'sales' => (float) $customSales, 'refills' => $customRefills],
                ['label' => 'Previous Period', 'rentals' => $prevRentals, 'sales' => (float) $prevSales, 'refills' => $prevRefills]
            ];
        }
        
        return Inertia::render('reports/index', [
            'chartData' => $chartData,
            'tableData' => $tableData,
            'totalRentals' => $totalRentals,
            'totalSales' => (float) $totalSales,
            'currentPeriodRentals' => $currentPeriodRentals,
            'currentPeriodSales' => (float) $currentPeriodSales,
            'cylinderDistribution' => $cylinderDistribution,
            'currentPeriod' => $period,
            'comparisonData' => $comparisonData,
            'compareMode' => $compareMode,
            'comparisonChartData' => $comparisonChartData
        ]);
    })->name('reports');
});

require __DIR__.'/settings.php';
require __DIR__.'/auth.php';
