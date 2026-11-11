<?php

use Illuminate\Support\Facades\Route;
use Inertia\Inertia;
use App\Http\Controllers\CustomerController;

// Serve storage files through Laravel (workaround for Windows junction 403 issue with php artisan serve)
// This must be registered before other routes to take priority over Laravel's default filesystem routes
Route::get('/storage/{path}', function (string $path) {
    // Uploads kept in the database (App\Models\StoredImage): Vercel's disk is read-only.
    if (str_starts_with($path, \App\Models\StoredImage::PREFIX)) {
        $image = \App\Models\StoredImage::forPath($path);
        abort_unless($image, 404);

        return response(base64_decode($image->data), 200, [
            'Content-Type' => $image->mime,
            // The key never changes for a picture, so browsers may keep it.
            'Cache-Control' => 'public, max-age=31536000, immutable',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    $fullPath = storage_path('app/public/' . $path);
    if (!file_exists($fullPath)) {
        abort(404);
    }
    return response()->file($fullPath);
})->where('path', '.*')->name('storage.serve');

use App\Http\Controllers\RentalController;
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
    // The same content price and deposit Request a Rental charges, and what
    // is in the cylinder, for the details a visitor opens before signing in.
    $details = function (array $line) {
        $terms = \App\Services\RentalQuote::priceTerms($line['tank_type']);
        $about = \App\Support\TankDescription::for($line['tank_type']);

        return [
            'price' => (float) ($terms['contract'] ?? $line['price']),
            'deposit' => $terms ? (float) $terms['deposit'] : null,
            'contents' => $about['contents'] ?? null,
            'description' => $about['description'] ?? null,
        ];
    };

    // One row per tank type, built from real inventory so the public page can
    // never advertise stock or a price the system does not actually hold.
    // `quantity` is the number of cylinders of that type on the shelf, counted
    // from the cylinders themselves.
    $tanks = app(\App\Services\TankInventory::class)->stockLines()
        ->map(fn ($line) => array_merge([
            'tank_type' => $line['tank_type'],
            'price' => $line['price'],
            'rate_label' => $line['rate_label'],
            'quantity' => $line['quantity'],
            'image' => $line['image'],
            // Catalogue drawing, matched on the gas in the type. Stands in
            // where no photo was uploaded, which is every tank today.
            'artwork_url' => $line['artwork_url'],
        ], $details($line)));

    return Inertia::render('welcome', [
        'tanks' => $tanks,
        'lowStockThreshold' => (int) config('tanks.low_stock_threshold', 10),
    ]);
})->name('home');

// Linkable Privacy Notice; registration shows the same text in a modal.
Route::get('/privacy', function () {
    return Inertia::render('privacy');
})->name('privacy');

// A browser that restored its device id from storage asks once whether that
// device is blocked: the gatekeeper (BlockListedIps) answers 403 before this runs.
Route::get('session/device-check', fn () => response()->noContent())
    ->middleware('throttle:30,1')
    ->name('device.check');

// Linkable Terms & Conditions; registration shows the same text in a modal.
Route::get('/terms', function () {
    return Inertia::render('terms');
})->name('terms');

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
// Rate limited like the authenticated resend route. These are reachable
// without signing in, so leaving them open let anyone send unlimited mail to
// any address; the disabled button on the form only stops honest mistakes.
Route::post('send-otp', [OtpController::class, 'sendOtp'])
    ->middleware('throttle:otp-resend')
    ->name('otp.send');
Route::post('verify-otp', [OtpController::class, 'verifyOtp'])
    ->middleware('throttle:6,1')
    ->name('otp.verify-unauthenticated');
Route::post('resend-otp', [OtpController::class, 'resendOtp'])
    ->middleware('throttle:otp-resend')
    ->name('otp.resend-unauthenticated');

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
})->middleware(['auth', 'admin'])->name('debug.mail');

Route::middleware(['auth'])->group(function () {
    // Search Route
    Route::get('/search', [SearchController::class, 'search'])->middleware('staff')->name('search');

    // "Was this you?" — a customer account signed in on another device.
    Route::get('session/login-alert', [\App\Http\Controllers\LoginAlertController::class, 'show'])->name('login-alerts.show');
    Route::post('session/login-alerts/{alert}/confirm', [\App\Http\Controllers\LoginAlertController::class, 'confirm'])->name('login-alerts.confirm');
    Route::post('session/login-alerts/{alert}/deny', [\App\Http\Controllers\LoginAlertController::class, 'deny'])->name('login-alerts.deny');
    Route::post('session/secure-password', [\App\Http\Controllers\LoginAlertController::class, 'securePassword'])->name('login-alerts.secure-password');
    // A login code shown on this device while another one waits for it.
    Route::post('session/login-codes/{codeRequest}/deny', [\App\Http\Controllers\LoginAlertController::class, 'denyCode'])->name('login-codes.deny');

    // Settings → Security: the two-factor switch and trusted devices.
    Route::post('settings/two-factor', [\App\Http\Controllers\TwoFactorSettingsController::class, 'update'])->name('two-factor.update');
    Route::post('settings/trusted-devices/forget', [\App\Http\Controllers\TwoFactorSettingsController::class, 'forgetDevices'])->name('two-factor.forget-devices');

    // Customer screens. A rider works from assigned tasks, not these (Section K).
    Route::middleware('not.rider')->group(function () {
        // User Dashboard Routes
        Route::get('user/dashboard', [UserDashboardController::class, 'index'])->name('user.dashboard');
        Route::get('user/dashboard-test', function () {
            return Inertia::render('user/dashboard-test');
        })->middleware('admin')->name('user.dashboard.test');
    
        // User Rental Routes
        Route::get('user/refills', [\App\Http\Controllers\UserRefillController::class, 'index'])->name('user.refills.index');
        Route::post('user/refills', [\App\Http\Controllers\UserRefillController::class, 'store'])->name('user.refills.store');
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
        Route::get('user/settings', [UserRentalController::class, 'settings'])->name('user.settings');
        Route::post('user/settings/profile', [UserRentalController::class, 'updateProfile'])->name('user.settings.profile');
        Route::post('user/settings/notifications', [UserRentalController::class, 'updateNotifications'])->name('user.settings.notifications');
        Route::post('user/settings/preferences', [UserRentalController::class, 'updatePreferences'])->name('user.settings.preferences');
    });
    
    // Admin Dashboard Routes
    Route::get('dashboard', function () {
        // The admin dashboard is staff only (client feedback 23 Sep: a rider
        // could reach it, and so could any customer). Everyone else goes to
        // their own dashboard.
        if (! auth()->user()->isStaff()) {
            return redirect()->route(auth()->user()->getDashboardRoute());
        }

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

        // Drives the "oldest waiting N days" line on the pending banner.
        $oldestPending = \App\Models\RentalRequest::where('status', 'pending')
            ->orderBy('created_at')
            ->value('created_at');
        $oldestPendingDays = $oldestPending
            ? (int) \Carbon\Carbon::parse($oldestPending)->startOfDay()->diffInDays(now()->startOfDay())
            : 0;

        // The period selector drives every chart, not just the rental one.
        switch ($period) {
            case 'daily':
                $salesRangeStart = now()->startOfDay();
                $salesBuckets = 1;
                break;
            case 'monthly':
                $salesRangeStart = now()->startOfMonth();
                $salesBuckets = (int) now()->startOfMonth()->diffInDays(now()) + 1;
                break;
            default: // weekly
                $salesRangeStart = now()->subDays(6)->startOfDay();
                $salesBuckets = 7;
                break;
        }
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

        for ($i = $salesBuckets - 1; $i >= 0; $i--) {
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

        // Operational figures for the KPI row. These deliberately ignore the
        // Daily / Weekly / Monthly selector: "how many tanks are overdue right
        // now" is a standing question, not a question about a reporting window.
        $activeStatuses = ['approved', 'preparing', 'in_transit', 'delivered'];

        $fleet = app(\App\Services\TankInventory::class)->countsByType();

        $operationsKpis = [
            'pendingRequests' => \App\Models\RentalRequest::where('status', 'pending')->count(),
            'activeRentals' => \App\Models\RentalRequest::whereIn('status', $activeStatuses)->count(),
            // Manila "today", not the app's UTC today(): the UTC date only flips
            // at 8am Manila, so before then these KPIs would count a day behind
            // and disagree with the Manila-based rentals list the cards open.
            'dueToday' => \App\Models\RentalRequest::whereIn('status', $activeStatuses)
                ->whereDate('end_date', \App\Services\DeliveryDispatch::today())
                ->count(),
            'overdue' => \App\Models\RentalRequest::whereIn('status', $activeStatuses)
                ->whereDate('end_date', '<', \App\Services\DeliveryDispatch::today())
                ->count(),
            // Counted from the cylinders, one row each. "Rented" covers both
            // reserved (promised to an approved rental, still on site) and
            // rented (out with the customer): neither is on the shelf.
            'availableTanks' => $fleet->sum(fn ($c) => $c['available']),
            'maintenanceTanks' => $fleet->sum(fn ($c) => $c['maintenance']),
            'rentedTanks' => $fleet->sum(fn ($c) => $c['reserved'] + $c['rented']),
        ];

        // Requests per day, bucketed the same way as the sales and transaction
        // series so all three graphs answer to the Daily/Weekly/Monthly selector.
        $requestsPerDay = \App\Models\RentalRequest::selectRaw('DATE(created_at) as request_date, status')
            ->selectRaw('COUNT(*) as total')
            ->whereBetween('created_at', [$salesRangeStart, $salesRangeEnd])
            ->groupBy('request_date', 'status')
            ->get()
            ->groupBy('request_date');

        $rentalRequestsChartData = [];

        for ($i = $salesBuckets - 1; $i >= 0; $i--) {
            $day = $referenceDate->copy()->subDays($i);

            // Pending, Declined, Cancelled, and Approved for everything past
            // approval, wherever its tank is now. Bars and table share these.
            $byStatus = ($requestsPerDay[$day->toDateString()] ?? collect())
                ->groupBy(fn ($row) => in_array($row->status, ['pending', 'rejected', 'canceled'], true) ? $row->status : 'approved')
                ->map(fn ($rows) => (int) $rows->sum('total'));

            $rentalRequestsChartData[] = $byStatus->all() + [
                'label' => $day->format('M d'),
                'count' => $byStatus->sum(),
            ];
        }

        // Rental Activity is fixed to the last 7 days, whatever the analytics
        // panel's Daily/Weekly/Monthly selector says; Rental Revenue has its own
        // switch on the card (revenueSeries below).
        $sevenDayStart = now()->subDays(6)->startOfDay();

        $weekRequestsPerDay = \App\Models\RentalRequest::selectRaw('DATE(created_at) as request_date')
            ->selectRaw('COUNT(*) as total')
            ->whereBetween('created_at', [$sevenDayStart, now()->endOfDay()])
            ->groupBy('request_date')
            ->pluck('total', 'request_date');

        // Rental Revenue: Daily (last 7 days), Weekly (last 8 weeks) or Monthly
        // (last 12 months), counted as Reports counts Rental Sales.
        // Lazy: a period switch on the analytics panel reloads only its own props.
        $revenueSeries = function () {
            $report = app(\App\Services\RentalReport::class);
            $reportToday = \Carbon\CarbonImmutable::today();

            return [
                'daily' => $report->revenueSeries('day', $reportToday->subDays(6), $reportToday),
                'weekly' => $report->revenueSeries('week', $reportToday->startOfWeek()->subWeeks(7), $reportToday),
                'monthly' => $report->revenueSeries('month', $reportToday->startOfMonth()->subMonths(11), $reportToday),
            ];
        };

        $rentalActivityLast7Days = [];

        for ($i = 6; $i >= 0; $i--) {
            $day = now()->copy()->subDays($i);
            $key = $day->toDateString();

            $rentalActivityLast7Days[] = [
                'label' => $day->format('M j'),
                'count' => (int) ($weekRequestsPerDay[$key] ?? 0),
            ];
        }

        // Week-on-week movement in rentals going out. Null when there is no
        // prior week to compare against, so the card shows nothing rather than
        // a meaningless "+100%".
        $startsThisWeek = \App\Models\RentalRequest::whereBetween('created_at', [now()->subDays(7), now()])->count();
        $startsLastWeek = \App\Models\RentalRequest::whereBetween('created_at', [now()->subDays(14), now()->subDays(7)])->count();
        $activeRentalsDelta = $startsLastWeek > 0
            ? (int) round((($startsThisWeek - $startsLastWeek) / $startsLastWeek) * 100)
            : null;

        // The tanks that need chasing soonest: anything already overdue, plus
        // the next week of returns, gathered by customer as in the redesign
        // ("Jefferson Casino · 10 rentals"), most urgent customer first.
        $upcomingReturns = \App\Models\RentalRequest::with(['customer:id,name', 'tanks:id,tank_id'])
            ->whereIn('status', $activeStatuses)
            ->whereNotNull('end_date')
            ->whereDate('end_date', '<=', today()->addDays(7))
            ->orderBy('end_date')
            ->limit(200)
            ->get()
            ->groupBy(fn ($r) => $r->customer_id ?: 'request-' . $r->id)
            ->map(function ($requests) {
                $first = $requests->first();
                $due = \Carbon\Carbon::parse($first->end_date)->startOfDay();
                $tankIds = $requests->flatMap(fn ($r) => $r->tanks->pluck('tank_id')->filter()->whenEmpty(fn () => collect([$r->assigned_tank_id])->filter()))
                    ->unique()->values();

                return [
                    'id' => $first->id,
                    'customer' => $first->customer->name ?? 'Walk-in customer',
                    'rentals' => $requests->count(),
                    // The physical cylinders, when assigned.
                    'tankIds' => $tankIds->take(2)->all(),
                    'moreTanks' => max($tankIds->count() - 2, 0),
                    'tankType' => $first->primary_tank_type,
                    'dueDate' => $due->format('M j'),
                    // Signed: negative is overdue, 0 is today. The earliest of them.
                    'daysUntilDue' => (int) today()->diffInDays($due, false),
                ];
            })
            ->sortBy('daysUntilDue')
            ->take(6)
            ->values();

        // The fourth Rental Operations card: this month's Rental Sales and
        // what is still unpaid, counted as Reports counts them.
        $monthSales = function () {
            $today = \Carbon\CarbonImmutable::today();

            return ['month' => $today->format('F')] + app(\App\Services\RentalReport::class)->salesSummary($today->startOfMonth(), $today);
        };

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
            'oldestPendingDays' => $oldestPendingDays,
            'statsPeriod' => $period,
            'rentalPagination' => [
                'currentPage' => $page,
                'totalPages' => ceil($totalPending / $perPage),
                'hasNext' => $page < ceil($totalPending / $perPage),
                'hasPrev' => $page > 1
            ],
            'salesChartData' => $salesChartData,
            'transactionsChartData' => $transactionsChartData,
            // One line per type with a count per status, for the availability
            // bar and the by-type breakdown.
            'tanks' => $fleet->map(fn ($c, $type) => ['tank_type' => $type] + $c)->values(),
            'operationsKpis' => $operationsKpis,
            'upcomingReturns' => $upcomingReturns,
            'monthSales' => $monthSales,
            'rentalRequestsChartData' => $rentalRequestsChartData,
            'rentalActivityLast7Days' => $rentalActivityLast7Days,
            'revenueSeries' => $revenueSeries,
            'activeRentalsDelta' => $activeRentalsDelta,
            'today' => now()->format('l, F j, Y'),
            'auth' => [
                'user' => auth()->user()
            ]
        ]);
    })->name('dashboard');
    
    // Customer Routes (staff)
    Route::middleware('staff')->group(function () {
        Route::get('customer', [CustomerController::class, 'index'])->name('customer');
        Route::get('customer/{id}', [CustomerController::class, 'show'])->name('customer.show');
        Route::get('customer/{id}/edit', [CustomerController::class, 'edit'])->name('customer.edit');
        Route::put('customer/{id}', [CustomerController::class, 'update'])->name('customer.update');
        Route::post('customer/{id}/archive', [CustomerController::class, 'archive'])->name('customer.archive');
        Route::post('customer/{id}/restore', [CustomerController::class, 'restore'])->name('customer.restore');
        Route::delete('customer/{id}', [CustomerController::class, 'destroy'])->name('customer.destroy');
    });
    
    // Cashier Routes
    Route::get('cashier', [CashierController::class, 'index'])->name('cashier.index');
    Route::get('cashier/end-shift', function() {
        return redirect()->route('cashier.index');
    })->name('cashier.end-shift.redirect');
    Route::post('cashier/start-shift', [CashierController::class, 'startShift'])->name('cashier.start-shift');
    Route::post('cashier/checkout', [CashierController::class, 'checkout'])->name('cashier.checkout');
    Route::post('cashier/refill', [CashierController::class, 'refill'])->name('cashier.refill');
    Route::post('cashier/end-shift', [CashierController::class, 'endShift'])->name('cashier.end-shift');
    
        
    // Activity Routes
    Route::get('activity-logs', [ActivityController::class, 'index'])->middleware('admin')->name('activity-logs.index');
    
    // Rental Routes
    Route::get('rentals', [RentalController::class, 'index'])->middleware('staff')->name('rentals.index');
    Route::get('rentals/{rentalRequest}', [RentalController::class, 'show'])->middleware('staff')->name('rentals.show');

    // Refill Routes: customers' refill requests, view only (actions stay on Rentals).
    Route::get('refills', [\App\Http\Controllers\RefillController::class, 'index'])->middleware('staff')->name('refills.index');
    Route::get('refills/{rentalRequest}', [\App\Http\Controllers\RefillController::class, 'show'])->middleware('staff')->name('refills.show');

    // Supplier Routes
    Route::get('suppliers', [SupplierController::class, 'index'])->middleware('staff')->name('suppliers.index');

    // Admin Settings, database backup/restore and user accounts: admin only.
    Route::middleware('admin')->group(function () {
        Route::get('admin/settings', [AdminController::class, 'settings'])->name('admin.settings');
        Route::post('admin/settings/profile', [AdminController::class, 'updateProfile'])->name('admin.settings.profile');
        Route::post('admin/settings/profile-image', [AdminController::class, 'updateProfileImage'])->name('admin.settings.profile.image');
        // The whole database as a .sql download (GET, so the browser saves it).
        Route::match(['get', 'post'], 'admin/backup', [AdminController::class, 'backup'])->name('admin.backup');
        // Restoring in chunks: Vercel caps a request body at 4.5 MB, so the file
        // arrives in pieces — start (takes a safety backup first), the chunks
        // themselves, then commit runs the file whole in one transaction.
        Route::post('admin/restore/start', [AdminController::class, 'restoreStart'])->name('admin.restore.start');
        Route::post('admin/restore/chunk', [AdminController::class, 'restoreChunk'])->name('admin.restore.chunk');
        Route::post('admin/restore/commit', [AdminController::class, 'restoreCommit'])->name('admin.restore.commit');
        Route::get('admin/restore/safety/{token}', [AdminController::class, 'restoreSafety'])->name('admin.restore.safety');
        Route::get('users', [UserRentalController::class, 'usersIndex'])->name('users.index');
        Route::post('users/{id}/archive', [UserRentalController::class, 'archiveUser'])->name('users.archive');
        Route::post('users/{id}/restore', [UserRentalController::class, 'restoreUser'])->name('users.restore');
        // Staff: cashiers and delivery riders, their details and requirements.
        Route::get('admin/staff', [\App\Http\Controllers\StaffController::class, 'index'])->name('admin.staff.index');
        Route::post('admin/staff', [\App\Http\Controllers\StaffController::class, 'store'])->name('admin.staff.store');
        Route::get('admin/staff/{staff}', [\App\Http\Controllers\StaffController::class, 'show'])->whereNumber('staff')->name('admin.staff.show');
        Route::put('admin/staff/{staff}', [\App\Http\Controllers\StaffController::class, 'update'])->whereNumber('staff')->name('admin.staff.update');
        Route::post('admin/staff/{staff}/archive', [\App\Http\Controllers\StaffController::class, 'archive'])->whereNumber('staff')->name('admin.staff.archive');
        Route::post('admin/staff/{staff}/restore', [\App\Http\Controllers\StaffController::class, 'restore'])->whereNumber('staff')->name('admin.staff.restore');
        Route::post('admin/staff/{staff}/documents/{document}/verify', [\App\Http\Controllers\StaffController::class, 'toggleVerified'])->whereNumber(['staff', 'document'])->name('admin.staff.requirements.verify');
        Route::delete('admin/staff/{staff}/documents/{document}', [\App\Http\Controllers\StaffController::class, 'deleteRequirement'])->whereNumber(['staff', 'document'])->name('admin.staff.requirements.delete');
        Route::get('admin/staff/{staff}/documents/{document}/file', [\App\Http\Controllers\StaffController::class, 'file'])->whereNumber(['staff', 'document'])->name('admin.staff.requirements.file');
        // Security: who is on the site now, visitor IPs, blocked IPs.
        Route::get('admin/settings/security', [\App\Http\Controllers\AdminSecurityController::class, 'index'])->name('admin.security');
        Route::post('admin/settings/security/blocked-ips', [\App\Http\Controllers\AdminSecurityController::class, 'block'])->name('admin.security.block');
        Route::delete('admin/settings/security/blocked-ips/{blockedIp}', [\App\Http\Controllers\AdminSecurityController::class, 'unblock'])->name('admin.security.unblock');
        Route::post('admin/settings/security/blocked-devices', [\App\Http\Controllers\AdminSecurityController::class, 'blockDevice'])->name('admin.security.block-device');
        Route::delete('admin/settings/security/blocked-devices/{blockedDevice}', [\App\Http\Controllers\AdminSecurityController::class, 'unblockDevice'])->name('admin.security.unblock-device');
        Route::post('admin/settings/security/protection', [\App\Http\Controllers\AdminSecurityController::class, 'protect'])->name('admin.security.protection');
        Route::post('admin/settings/security/shield', [\App\Http\Controllers\AdminSecurityController::class, 'shield'])->name('admin.security.shield');
        Route::get('admin/settings/security/paused-preview', [\App\Http\Controllers\AdminSecurityController::class, 'pausedPreview'])->name('admin.security.paused-preview');
        Route::redirect('admin/security', '/admin/settings/security');
    });

    // Supplier management (staff). Archive replaces delete: supplier_products cascades,
    // so a hard delete took the supplier's whole catalogue with it.
    Route::middleware('staff')->group(function () {
        Route::get('suppliers/create', [SupplierController::class, 'create'])->name('suppliers.create');
        Route::post('suppliers', [SupplierController::class, 'store'])->name('suppliers.store');
        Route::get('suppliers/{supplier}/edit', [SupplierController::class, 'edit'])->name('suppliers.edit');
        Route::put('suppliers/{supplier}', [SupplierController::class, 'update'])->name('suppliers.update');
        Route::get('suppliers/{supplier}', [SupplierController::class, 'show'])->name('suppliers.show');
        Route::post('suppliers/{supplier}/archive', [SupplierController::class, 'archive'])->name('suppliers.archive');
        Route::post('suppliers/{supplier}/restore', [SupplierController::class, 'restore'])->name('suppliers.restore');
        Route::post('suppliers/{supplier}/invite', [SupplierController::class, 'invite'])->name('suppliers.invite');
    });

    // Deposit Routes
    Route::middleware('staff')->group(function () {
        Route::post('deposits', [DepositController::class, 'store'])->name('deposits.store');
        Route::put('deposits/{deposit}', [DepositController::class, 'update'])->name('deposits.update');
        Route::delete('deposits/{deposit}', [DepositController::class, 'destroy'])->name('deposits.destroy');
        Route::post('rentals/{rental}/deposit', [DepositController::class, 'updateRentalDeposit'])->name('rentals.deposit.update');
    });

    // Inventory Routes
    Route::middleware('staff')->group(function () {
        Route::get('inventory', [InventoryController::class, 'index'])->name('inventory.index');
        // One record per physical cylinder. There is no route that sets a
        // quantity, a status or a last-refilled date by hand: the old
        // inventory.store / inventory.update let all three be typed over.
        Route::post('inventory/types', [InventoryController::class, 'storeType'])->name('inventory.types.store');
        Route::put('inventory/types/{tankType}', [InventoryController::class, 'updateType'])->name('inventory.types.update');
        Route::post('inventory/units', [InventoryController::class, 'registerUnits'])->name('inventory.units.store');
        Route::post('inventory/tanks/{tank}/refill', [InventoryController::class, 'recordRefill'])->name('inventory.tanks.refill');
        Route::post('inventory/tanks/{tank}/retire', [InventoryController::class, 'retire'])->name('inventory.tanks.retire');
        Route::post('inventory/maintenance', [InventoryController::class, 'sendToMaintenance'])->name('inventory.maintenance.store');
        Route::post('inventory/maintenance/{maintenance}/complete', [InventoryController::class, 'completeMaintenance'])->name('inventory.maintenance.complete');
    });

    // Purchase Order Routes
    // Section H — Purchase Orders. Staff only; the supplier's one step is ship.
    Route::middleware('staff')->group(function () {
        Route::get('purchase-order', [PurchaseOrderController::class, 'index'])->name('purchase-order.index');
        Route::post('purchase-order', [PurchaseOrderController::class, 'store'])->name('purchase-order.store');
        Route::get('purchase-order/{order}', [PurchaseOrderController::class, 'show'])->name('purchase-order.show');
        Route::get('purchase-order/{order}/print', [PurchaseOrderController::class, 'print'])->name('purchase-order.print');
        Route::get('purchase-order/{order}/receive-options', [PurchaseOrderController::class, 'receiveOptions'])->name('purchase-order.receive-options');
        Route::put('purchase-order/{order}', [PurchaseOrderController::class, 'update'])->name('purchase-order.update');
        Route::post('purchase-order/{order}/issue', [PurchaseOrderController::class, 'issue'])->name('purchase-order.issue');
        Route::post('purchase-order/{order}/receive', [PurchaseOrderController::class, 'receive'])->name('purchase-order.receive');
        Route::post('purchase-order/{order}/payments', [PurchaseOrderController::class, 'recordPayment'])->name('purchase-order.payments');
        Route::get('purchase-order/{order}/payments/{payment}/proof', [PurchaseOrderController::class, 'proof'])->name('purchase-order.payments.proof');
        Route::post('purchase-order/{order}/cancel', [PurchaseOrderController::class, 'cancel'])->name('purchase-order.cancel');
        Route::post('purchase-order/{order}/close-short', [PurchaseOrderController::class, 'closeShort'])->name('purchase-order.close-short');
    });
    Route::post('purchase-order/{order}/ship', [PurchaseOrderController::class, 'ship'])->name('purchase-order.ship');

    // Supplier Order Routes (Admin)
    Route::middleware('staff')->group(function () {
        Route::get('admin/supplier-orders', [SupplierOrderController::class, 'index'])->name('admin.supplier-orders.index');
        Route::post('admin/supplier-orders', [SupplierOrderController::class, 'store'])->name('admin.supplier-orders.store');
        Route::post('admin/supplier-orders/{order}/receive', [SupplierOrderController::class, 'receive'])->name('admin.supplier-orders.receive');
        Route::post('admin/supplier-orders/{order}/cancel', [SupplierOrderController::class, 'cancel'])->name('admin.supplier-orders.cancel');
        Route::put('admin/supplier-orders/{order}/payment', [SupplierOrderController::class, 'updatePayment'])->name('admin.supplier-orders.payment');
    });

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
    Route::middleware('staff')->group(function () {
        Route::post('rentals/{rentalRequest}/approve', [RentalController::class, 'approve'])->name('rentals.approve');
        Route::post('rentals/{rentalRequest}/preparing', [RentalController::class, 'markPreparing'])->name('rentals.preparing');
        Route::post('rentals/{rentalRequest}/dispatch', [RentalController::class, 'dispatchDelivery'])->name('rentals.dispatch');
        Route::post('rentals/{rentalRequest}/reject', [RentalController::class, 'reject'])->name('rentals.reject');
        // The GCash receipt sent with the order: confirm it before approving,
        // or reject it, which cancels the request and warns the customer.
        Route::post('rentals/{rentalRequest}/payment/confirm', [RentalController::class, 'confirmPayment'])->name('rentals.payment.confirm');
        Route::post('rentals/{rentalRequest}/payment/reject', [RentalController::class, 'rejectPayment'])->name('rentals.payment.reject');
        Route::post('rentals/{rentalRequest}/cancel', [RentalController::class, 'cancel'])->name('rentals.cancel');
        Route::post('rentals/{rentalRequest}/return', [RentalController::class, 'markAsReturned'])->name('rentals.return');
        Route::put('rentals/{rentalRequest}/notes', [RentalController::class, 'updateNotes'])->name('rentals.update-notes');
        Route::post('rentals/{rentalRequest}/pay-remaining-balance', [RentalController::class, 'payRemainingBalance'])->name('rentals.pay-remaining-balance');
        // Section K: the rider is chosen while the order is prepared; the rider starts the trip.
        Route::post('rentals/{rentalRequest}/assign-rider', [RentalController::class, 'assignRider'])->name('rentals.assign-rider');
        Route::post('rentals/{rentalRequest}/assign-pickup', [RentalController::class, 'assignPickup'])->name('rentals.assign-pickup');
        Route::post('rentals/{rentalRequest}/release-at-store', [RentalController::class, 'releaseAtStore'])->name('rentals.release-at-store');
    });

    // Purchase Request Routes (manual staff step between a low-stock alert and a Purchase Order)
    Route::middleware('staff')->group(function () {
        Route::get('purchase-requests', [\App\Http\Controllers\PurchaseRequestController::class, 'index'])->name('purchase-requests.index');
        Route::post('purchase-requests', [\App\Http\Controllers\PurchaseRequestController::class, 'store'])->name('purchase-requests.store');
        Route::post('purchase-requests/{purchaseRequest}/dismiss', [\App\Http\Controllers\PurchaseRequestController::class, 'dismiss'])->name('purchase-requests.dismiss');
        Route::post('purchase-requests/{purchaseRequest}/convert', [\App\Http\Controllers\PurchaseRequestController::class, 'convert'])->name('purchase-requests.convert');
    });

    // My Requirements: a cashier or rider uploads their own valid ID; admins verify it.
    Route::get('my-requirements', [\App\Http\Controllers\MyRequirementsController::class, 'show'])->name('my-requirements');
    Route::post('my-requirements/{requirement}', [\App\Http\Controllers\MyRequirementsController::class, 'upload'])->name('my-requirements.upload');
    Route::get('my-requirements/documents/{document}/file', [\App\Http\Controllers\MyRequirementsController::class, 'file'])->whereNumber('document')->name('my-requirements.file');

    // Rider Delivery Routes
    Route::get('rider/dashboard', [\App\Http\Controllers\RiderController::class, 'index'])->name('rider.dashboard');
    Route::get('rider/tasks', [\App\Http\Controllers\RiderController::class, 'tasks'])->name('rider.tasks');
    Route::get('rider/history', [\App\Http\Controllers\RiderController::class, 'history'])->name('rider.history');
    Route::post('rider/tasks/{task}/start', [\App\Http\Controllers\RiderController::class, 'start'])->name('rider.tasks.start');
    Route::post('rider/tasks/{task}/complete', [\App\Http\Controllers\RiderController::class, 'complete'])->name('rider.tasks.complete');
    Route::post('rider/tasks/{task}/fail', [\App\Http\Controllers\RiderController::class, 'fail'])->name('rider.tasks.fail');
    // Older links by request, before tasks existed; they act on the request's delivery task.
    Route::post('rider/deliveries/{rentalRequest}/start', [\App\Http\Controllers\RiderController::class, 'startDelivery'])->name('rider.deliveries.start');
    Route::post('rider/deliveries/{rentalRequest}/deliver', [\App\Http\Controllers\RiderController::class, 'deliver'])->name('rider.deliveries.deliver');

    // Notification Routes
    Route::get('notifications', [NotificationController::class, 'index'])->name('notifications.index');
    Route::post('notifications/{notification}/read', [NotificationController::class, 'markAsRead'])->name('notifications.read');
    Route::post('notifications/read-all', [NotificationController::class, 'markAllAsRead'])->name('notifications.read-all');
    Route::delete('notifications/{notification}', [NotificationController::class, 'destroy'])->name('notifications.destroy');

    // Reports Route
    Route::get('reports', [\App\Http\Controllers\ReportController::class, 'index'])->name('reports');
    Route::get('reports/print', [\App\Http\Controllers\ReportController::class, 'print'])->name('reports.print');
    Route::get('reports/rentals.csv', [\App\Http\Controllers\ReportController::class, 'rentalsCsv'])->name('reports.rentals.csv');
    Route::get('reports/other.csv', [\App\Http\Controllers\ReportController::class, 'otherCsv'])->name('reports.other.csv');

    // Airwallex GCash — customer-facing endpoints
    Route::post('payments/gcash/qr', [\App\Http\Controllers\AirwallexPaymentController::class, 'createQr'])
        ->name('payments.gcash.qr');
    Route::get('payments/gcash/{paymentIntentId}/status', [\App\Http\Controllers\AirwallexPaymentController::class, 'status'])
        ->name('payments.gcash.status');
});

// Airwallex calls this server-to-server, so it sits outside auth and CSRF.
Route::post('webhooks/airwallex', [\App\Http\Controllers\AirwallexWebhookController::class, 'handle'])
    ->name('webhooks.airwallex');

// SendGrid Event Webhook: undeliverable mail (a made-up sign-up address). Signed.
Route::post('webhooks/sendgrid', [\App\Http\Controllers\SendGridWebhookController::class, 'handle'])
    ->name('webhooks.sendgrid');

// Brevo transactional webhook: the same, authenticated by a secret token.
Route::post('webhooks/brevo', [\App\Http\Controllers\BrevoWebhookController::class, 'handle'])
    ->name('webhooks.brevo');

require __DIR__.'/settings.php';
require __DIR__.'/auth.php';