<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Inertia\Inertia;

class ReportController extends Controller
{
    /**
     * Low-stock threshold for tanks. Reads config/tanks.php so the public
     * badges, inventory alert, cashier dashboard and reports never disagree.
     */
    private static function lowStockThreshold(): int
    {
        return (int) config('tanks.low_stock_threshold', 10);
    }

    /**
     * Human-readable labels for RentalRequest delivery statuses.
     */
    private const DELIVERY_STATUS_LABELS = [
        'pending' => 'Pending Review',
        'approved' => 'Approved',
        'preparing' => 'Preparing',
        'in_transit' => 'Out for Delivery',
        'delivered' => 'Active Rental',
        'completed' => 'Completed',
        'rejected' => 'Declined',
        // Short here for the same reason as the rentals list: these are chart
        // and legend labels sitting beside seven others. Every cancellation is
        // a before-release cancellation, and the detail pages say so in full.
        'canceled' => 'Cancelled',
    ];

    public function index(Request $request)
    {
        $period = $request->get('period', 'monthly');
        $compareMode = $request->get('compare', 'none');
        $customStartDate = $request->get('start_date');
        $customEndDate = $request->get('end_date'); // daily, weekly, monthly

        $chartData = collect();
        $tableData = collect();

        if ($period === 'daily') {
            // Last 7 days, fetched once rather than four queries per day.
            $windowRentals = \App\Models\Rental::whereBetween('created_at', [
                now()->subDays(6)->startOfDay(), now()->endOfDay(),
            ])->with(['customer', 'tank', 'rentalRequest'])->get();

            $windowSales = \App\Models\Sale::whereBetween('created_at', [
                now()->subDays(6)->startOfDay(), now()->endOfDay(),
            ])->with('user')->get();

            for ($i = 6; $i >= 0; $i--) {
                $date = now()->subDays($i);
                $dayName = $date->format('D'); // Mon, Tue, etc.

                $rentals = $windowRentals->filter(
                    fn ($r) => $r->created_at->toDateString() === $date->toDateString(),
                );
                $sales = $windowSales->filter(
                    fn ($sale) => $sale->created_at->toDateString() === $date->toDateString(),
                );

                $rentalCount = $rentals->count();
                $salesTotal = $sales->sum('total_amount') ?? 0;

                $chartData->push([
                    'label' => $dayName,
                    'rentals' => $rentalCount,
                    'sales' => (float) $salesTotal
                ]);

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
            }
        } elseif ($period === 'weekly') {
            // Last 4 weeks, fetched once.
            $windowRentals = \App\Models\Rental::whereBetween('created_at', [
                now()->subWeeks(3)->startOfWeek(), now()->endOfWeek(),
            ])->with(['customer', 'tank', 'rentalRequest'])->get();

            $windowSales = \App\Models\Sale::whereBetween('created_at', [
                now()->subWeeks(3)->startOfWeek(), now()->endOfWeek(),
            ])->with('user')->get();

            for ($i = 3; $i >= 0; $i--) {
                $startOfWeek = now()->subWeeks($i)->startOfWeek();
                $endOfWeek = now()->subWeeks($i)->endOfWeek();
                $weekLabel = 'Week ' . now()->subWeeks($i)->weekOfYear;

                $rentals = $windowRentals->filter(
                    fn ($r) => $r->created_at >= $startOfWeek && $r->created_at <= $endOfWeek,
                );
                $sales = $windowSales->filter(
                    fn ($sale) => $sale->created_at >= $startOfWeek && $sale->created_at <= $endOfWeek,
                );

                $rentalCount = $rentals->count();
                $salesTotal = $sales->sum('total_amount') ?? 0;

                $chartData->push([
                    'label' => $weekLabel,
                    'rentals' => $rentalCount,
                    'sales' => (float) $salesTotal
                ]);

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
            }
        } else {
            // Monthly - Last 6 months (default), fetched once.
            $windowRentals = \App\Models\Rental::whereBetween('created_at', [
                now()->subMonths(5)->startOfMonth(), now()->endOfMonth(),
            ])->with(['customer', 'tank', 'rentalRequest'])->get();

            $windowSales = \App\Models\Sale::whereBetween('created_at', [
                now()->subMonths(5)->startOfMonth(), now()->endOfMonth(),
            ])->with('user')->get();

            for ($i = 5; $i >= 0; $i--) {
                $date = now()->subMonths($i);
                $monthName = $date->format('M');

                $rentals = $windowRentals->filter(
                    fn ($r) => $r->created_at->year === $date->year && $r->created_at->month === $date->month,
                );
                $sales = $windowSales->filter(
                    fn ($sale) => $sale->created_at->year === $date->year && $sale->created_at->month === $date->month,
                );

                $rentalCount = $rentals->count();
                $salesTotal = $sales->sum('total_amount') ?? 0;

                $chartData->push([
                    'label' => $monthName,
                    'rentals' => $rentalCount,
                    'sales' => (float) $salesTotal
                ]);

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
        // Cylinders on the shelf per type, counted from the cylinders.
        $cylinderDistribution = app(\App\Services\TankInventory::class)->stockLines()
            ->sortByDesc('quantity')
            ->values()
            ->map(function ($line, $index) {
                $colors = ['#3b82f6', '#22c55e', '#f59e0b', '#6b7280', '#8b5cf6', '#ef4444'];
                return [
                    'name' => $line['tank_type'],
                    'quantity' => $line['quantity'],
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

            $yesterdayRentals = \App\Models\Rental::whereDate('created_at', now()->subDay()->toDateString())->count();
            $yesterdaySales = \App\Models\Rental::whereDate('created_at', now()->subDay()->toDateString())->sum('total_amount') ?? 0;

            $comparisonData = [
                'today' => [
                    'rentals' => $todayRentals,
                    'sales' => (float) $todaySales
                ],
                'yesterday' => [
                    'rentals' => $yesterdayRentals,
                    'sales' => (float) $yesterdaySales
                ],
                'percentChanges' => [
                    'rentals' => $yesterdayRentals > 0 ? (($todayRentals - $yesterdayRentals) / $yesterdayRentals) * 100 : 0,
                    'sales' => $yesterdaySales > 0 ? (($todaySales - $yesterdaySales) / $yesterdaySales) * 100 : 0
                ]
            ];

            // Add comparison data to chart
            $comparisonChartData = [
                ['label' => 'Today', 'rentals' => $todayRentals, 'sales' => (float) $todaySales],
                ['label' => 'Yesterday', 'rentals' => $yesterdayRentals, 'sales' => (float) $yesterdaySales]
            ];
        } elseif ($compareMode === 'last30') {
            // Last 30 days comparison
            $last30DaysRentals = \App\Models\Rental::whereDate('created_at', '>=', now()->subDays(30))->count();
            $last30DaysSales = \App\Models\Rental::whereDate('created_at', '>=', now()->subDays(30))->sum('total_amount') ?? 0;

            $previous30DaysRentals = \App\Models\Rental::whereBetween('created_at', [now()->subDays(60), now()->subDays(30)])->count();
            $previous30DaysSales = \App\Models\Rental::whereBetween('created_at', [now()->subDays(60), now()->subDays(30)])->sum('total_amount') ?? 0;

            $comparisonData = [
                'last30Days' => [
                    'rentals' => $last30DaysRentals,
                    'sales' => (float) $last30DaysSales
                ],
                'previous30Days' => [
                    'rentals' => $previous30DaysRentals,
                    'sales' => (float) $previous30DaysSales
                ],
                'percentChanges' => [
                    'rentals' => $previous30DaysRentals > 0 ? (($last30DaysRentals - $previous30DaysRentals) / $previous30DaysRentals) * 100 : 0,
                    'sales' => $previous30DaysSales > 0 ? (($last30DaysSales - $previous30DaysSales) / $previous30DaysSales) * 100 : 0
                ]
            ];

            // Add comparison data to chart
            $comparisonChartData = [
                ['label' => 'Last 30 Days', 'rentals' => $last30DaysRentals, 'sales' => (float) $last30DaysSales],
                ['label' => 'Previous 30 Days', 'rentals' => $previous30DaysRentals, 'sales' => (float) $previous30DaysSales]
            ];
        } elseif ($compareMode === 'custom' && $customStartDate && $customEndDate) {
            // Custom date range
            $startDate = \Carbon\Carbon::parse($customStartDate);
            $endDate = \Carbon\Carbon::parse($customEndDate);

            $customRentals = \App\Models\Rental::whereBetween('created_at', [$startDate, $endDate])->count();
            $customSales = \App\Models\Rental::whereBetween('created_at', [$startDate, $endDate])->sum('total_amount') ?? 0;

            // Compare with same period length from previous period
            $daysDiff = $startDate->diffInDays($endDate) + 1;
            $prevStartDate = $startDate->copy()->subDays($daysDiff);
            $prevEndDate = $endDate->copy()->subDays($daysDiff);

            $prevRentals = \App\Models\Rental::whereBetween('created_at', [$prevStartDate, $prevEndDate])->count();
            $prevSales = \App\Models\Rental::whereBetween('created_at', [$prevStartDate, $prevEndDate])->sum('total_amount') ?? 0;

            $comparisonData = [
                'custom' => [
                    'rentals' => $customRentals,
                    'sales' => (float) $customSales,
                    'startDate' => $customStartDate,
                    'endDate' => $customEndDate
                ],
                'previous' => [
                    'rentals' => $prevRentals,
                    'sales' => (float) $prevSales,
                    'startDate' => $prevStartDate->toDateString(),
                    'endDate' => $prevEndDate->toDateString()
                ],
                'percentChanges' => [
                    'rentals' => $prevRentals > 0 ? (($customRentals - $prevRentals) / $prevRentals) * 100 : 0,
                    'sales' => $prevSales > 0 ? (($customSales - $prevSales) / $prevSales) * 100 : 0
                ]
            ];

            // Add comparison data to chart
            $comparisonChartData = [
                ['label' => 'Custom Range', 'rentals' => $customRentals, 'sales' => (float) $customSales],
                ['label' => 'Previous Period', 'rentals' => $prevRentals, 'sales' => (float) $prevSales]
            ];
        }

        // ==================== PAYMENT REPORT ====================
        $paymentBuckets = $this->getPeriodBuckets($period);
        $paymentChartData = collect();
        $paymentTableData = collect();

        // Fetched once over the whole reporting window and grouped in memory.
        // Querying inside the loop meant two round trips per bucket — sixty of
        // them for a month — to assemble one page.
        $windowStart = collect($paymentBuckets)->min('start');
        $windowEnd = collect($paymentBuckets)->max('end');

        $allSales = \App\Models\Sale::whereBetween('created_at', [$windowStart, $windowEnd])->get();
        $allDeposits = \App\Models\Deposit::with('customer')
            ->where('status', 'paid')
            ->whereBetween('payment_date', [$windowStart, $windowEnd])
            ->get();

        foreach ($paymentBuckets as $bucket) {
            $salesInBucket = $allSales->filter(
                fn ($sale) => $sale->created_at >= $bucket['start'] && $sale->created_at <= $bucket['end'],
            );
            $depositsInBucket = $allDeposits->filter(
                fn ($deposit) => $deposit->payment_date
                    && $deposit->payment_date >= $bucket['start']
                    && $deposit->payment_date <= $bucket['end'],
            );

            $cashTotal = (float) $salesInBucket->where('payment_method', 'cash')->sum('amount_paid')
                + (float) $depositsInBucket->where('payment_method', 'cash')->sum('amount');
            $gcashTotal = (float) $salesInBucket->where('payment_method', 'gcash')->sum('amount_paid')
                + (float) $depositsInBucket->where('payment_method', 'gcash')->sum('amount');

            $paymentChartData->push([
                'label' => $bucket['label'],
                'cash' => $cashTotal,
                'gcash' => $gcashTotal,
                'total' => $cashTotal + $gcashTotal,
            ]);

            foreach ($salesInBucket as $sale) {
                $paymentTableData->push([
                    'period' => $bucket['label'],
                    'full_date' => $sale->created_at->format('M d, Y'),
                    'type' => 'sale_payment',
                    'customer_name' => $sale->customer_name ?? 'Unknown',
                    'method' => $sale->payment_method ?? 'N/A',
                    'payment_type' => $sale->payment_type ?? 'N/A',
                    'amount' => (float) ($sale->amount_paid ?? 0),
                ]);
            }

            foreach ($depositsInBucket as $deposit) {
                $paymentTableData->push([
                    'period' => $bucket['label'],
                    'full_date' => optional($deposit->payment_date)->format('M d, Y') ?? $deposit->created_at->format('M d, Y'),
                    'type' => 'deposit_payment',
                    'customer_name' => $deposit->customer->name ?? 'Unknown',
                    'method' => $deposit->payment_method ?? 'N/A',
                    'payment_type' => 'deposit',
                    'amount' => (float) ($deposit->amount ?? 0),
                ]);
            }
        }

        $paymentTotalsWindow = $this->getTotalsWindow($period);

        $salesTotalsQuery = \App\Models\Sale::query();
        $depositTotalsQuery = \App\Models\Deposit::where('status', 'paid');
        if ($paymentTotalsWindow['start']) {
            $salesTotalsQuery->where('created_at', '>=', $paymentTotalsWindow['start']);
            $depositTotalsQuery->where('payment_date', '>=', $paymentTotalsWindow['start']);
            if ($paymentTotalsWindow['end']) {
                $salesTotalsQuery->where('created_at', '<=', $paymentTotalsWindow['end']);
                $depositTotalsQuery->where('payment_date', '<=', $paymentTotalsWindow['end']);
            }
        }

        $totalCashPayments = (float) ((clone $salesTotalsQuery)->where('payment_method', 'cash')->sum('amount_paid'))
            + (float) ((clone $depositTotalsQuery)->where('payment_method', 'cash')->sum('amount'));
        $totalGcashPayments = (float) ((clone $salesTotalsQuery)->where('payment_method', 'gcash')->sum('amount_paid'))
            + (float) ((clone $depositTotalsQuery)->where('payment_method', 'gcash')->sum('amount'));
        $totalPaymentsCollected = $totalCashPayments + $totalGcashPayments;

        [$curPayStart, $curPayEnd] = $this->getCurrentPeriodWindow($period);
        $currentPeriodPayments = (float) (\App\Models\Sale::whereBetween('created_at', [$curPayStart, $curPayEnd])->sum('amount_paid') ?? 0)
            + (float) (\App\Models\Deposit::where('status', 'paid')->whereBetween('payment_date', [$curPayStart, $curPayEnd])->sum('amount') ?? 0);

        // ==================== OUTSTANDING BALANCE REPORT ====================
        $outstandingRentals = \App\Models\Rental::with('customer')
            ->get()
            ->filter(fn ($r) => $r->outstanding_balance > 0)
            ->values();

        $outstandingTableData = $outstandingRentals->map(function ($r) {
            return [
                'customer_name' => $r->customer->name ?? 'Unknown',
                'total_amount' => (float) ($r->total_amount ?? 0),
                'amount_paid' => (float) $r->amount_paid,
                'outstanding_balance' => (float) $r->outstanding_balance,
                'payment_status' => $r->payment_status,
                'full_date' => $r->created_at->format('M d, Y'),
            ];
        })->values();

        $totalOutstandingBalance = (float) $outstandingRentals->sum('outstanding_balance');
        $outstandingCount = $outstandingRentals->count();
        $averageOutstandingBalance = $outstandingCount > 0 ? $totalOutstandingBalance / $outstandingCount : 0;

        $outstandingChartData = collect([
            [
                'label' => 'Unpaid',
                'count' => $outstandingRentals->where('payment_status', 'unpaid')->count(),
                'amount' => (float) $outstandingRentals->where('payment_status', 'unpaid')->sum('outstanding_balance'),
            ],
            [
                'label' => 'Partially Paid',
                'count' => $outstandingRentals->where('payment_status', 'partially_paid')->count(),
                'amount' => (float) $outstandingRentals->where('payment_status', 'partially_paid')->sum('outstanding_balance'),
            ],
        ]);

        // ==================== INVENTORY REPORT (extends cylinder distribution) ====================
        // One line per type. The status used to be whichever the aggregate row
        // happened to carry; it is now read from what the cylinders are doing.
        $fleetCounts = app(\App\Services\TankInventory::class)->countsByType();
        $stockLines = app(\App\Services\TankInventory::class)->stockLines();

        $inventoryTableData = $stockLines->map(function ($line) use ($fleetCounts) {
            $counts = $fleetCounts[$line['tank_type']] ?? [];

            return [
                'tank_type' => $line['tank_type'],
                'quantity' => $line['quantity'],
                'price' => $line['price'],
                'status' => $line['quantity'] > 0
                    ? 'available'
                    : (($counts['maintenance'] ?? 0) > 0 ? 'maintenance' : 'out of stock'),
                'low_stock' => $line['quantity'] <= self::lowStockThreshold() ? 'Yes' : 'No',
            ];
        })->values();

        $lowStockCount = $cylinderDistribution->filter(fn ($item) => $item['quantity'] <= self::lowStockThreshold())->count();
        // Shelf stock at the rental rate: the same figure as before, counted.
        $totalInventoryValue = (float) $stockLines->sum(fn ($line) => $line['quantity'] * $line['price']);

        // ==================== SUPPLIER / PURCHASE REPORT ====================
        $purchaseBuckets = $this->getPeriodBuckets($period);
        $supplierChartData = collect();
        $supplierTableData = collect();

        // One query for the window, grouped below, rather than one per bucket.
        $allPos = \App\Models\PurchaseOrder::with(['supplier', 'payments'])
            ->whereBetween('order_date', [
                collect($purchaseBuckets)->min('start'),
                collect($purchaseBuckets)->max('end'),
            ])
            ->get();

        foreach ($purchaseBuckets as $bucket) {
            $posInBucket = $allPos->filter(
                fn ($po) => $po->order_date
                    && $po->order_date >= $bucket['start']
                    && $po->order_date <= $bucket['end'],
            );

            $orderedTotal = (float) $posInBucket->sum('total_amount');
            $paidTotal = (float) $posInBucket->sum(fn ($po) => $po->amount_paid);
            $outstandingTotal = (float) $posInBucket->sum(fn ($po) => $po->outstanding_balance);

            $supplierChartData->push([
                'label' => $bucket['label'],
                'ordered' => $orderedTotal,
                'paid' => $paidTotal,
                'outstanding' => $outstandingTotal,
            ]);

            foreach ($posInBucket as $po) {
                $supplierTableData->push([
                    'period' => $bucket['label'],
                    'full_date' => optional($po->order_date)->format('M d, Y') ?? $po->created_at->format('M d, Y'),
                    'supplier_name' => $po->supplier->name ?? 'Unknown Supplier',
                    'status' => $po->status,
                    'payment_status' => $po->payment_status,
                    'total_amount' => (float) ($po->total_amount ?? 0),
                    'amount_paid' => (float) $po->amount_paid,
                    'outstanding_balance' => (float) $po->outstanding_balance,
                ]);
            }
        }

        $allPurchaseOrders = \App\Models\PurchaseOrder::with(['supplier', 'payments'])->get();
        $supplierSummary = $allPurchaseOrders
            ->groupBy(fn ($po) => $po->supplier->name ?? 'Unknown Supplier')
            ->map(function ($orders, $supplierName) {
                return [
                    'supplier_name' => $supplierName,
                    'order_count' => $orders->count(),
                    'total_amount' => (float) $orders->sum('total_amount'),
                    'amount_paid' => (float) $orders->sum(fn ($po) => $po->amount_paid),
                    'outstanding_balance' => (float) $orders->sum(fn ($po) => $po->outstanding_balance),
                ];
            })
            ->sortByDesc('total_amount')
            ->values();

        $purchaseTotalsWindow = $this->getTotalsWindow($period);
        $totalsPoQuery = \App\Models\PurchaseOrder::with('payments');
        if ($purchaseTotalsWindow['start']) {
            $totalsPoQuery->where('order_date', '>=', $purchaseTotalsWindow['start']);
            if ($purchaseTotalsWindow['end']) {
                $totalsPoQuery->where('order_date', '<=', $purchaseTotalsWindow['end']);
            }
        }
        $totalsPos = $totalsPoQuery->get();
        $totalPurchaseOrders = $totalsPos->count();
        $totalPurchaseAmount = (float) $totalsPos->sum('total_amount');
        $totalPurchasePaid = (float) $totalsPos->sum(fn ($po) => $po->amount_paid);
        $totalPurchaseOutstanding = (float) $totalsPos->sum(fn ($po) => $po->outstanding_balance);

        [$curPoStart, $curPoEnd] = $this->getCurrentPeriodWindow($period);
        $currentPeriodPurchaseAmount = (float) (\App\Models\PurchaseOrder::whereBetween('order_date', [$curPoStart, $curPoEnd])->sum('total_amount') ?? 0);

        // ==================== DELIVERY REPORT ====================
        $deliveryBuckets = $this->getPeriodBuckets($period);
        $deliveryChartData = collect();
        $deliveryTableData = collect();

        // Same again: fetch the window once, bucket it in memory.
        $allDeliveryRequests = \App\Models\RentalRequest::with('customer')
            ->whereBetween('created_at', [
                collect($deliveryBuckets)->min('start'),
                collect($deliveryBuckets)->max('end'),
            ])
            ->get();

        foreach ($deliveryBuckets as $bucket) {
            $requestsInBucket = $allDeliveryRequests->filter(
                fn ($request) => $request->created_at >= $bucket['start']
                    && $request->created_at <= $bucket['end'],
            );

            $statusCounts = [
                'pending' => 0,
                'approved' => 0,
                'preparing' => 0,
                'in_transit' => 0,
                'delivered' => 0,
                'completed' => 0,
                'rejected' => 0,
                'canceled' => 0,
            ];

            foreach ($requestsInBucket as $reqRow) {
                if (array_key_exists($reqRow->status, $statusCounts)) {
                    $statusCounts[$reqRow->status]++;
                }

                $deliveryTableData->push([
                    'period' => $bucket['label'],
                    'full_date' => $reqRow->created_at->format('M d, Y'),
                    'customer_name' => $reqRow->customer->name ?? 'Unknown',
                    'tracking_number' => $reqRow->tracking_number ?? 'N/A',
                    'status' => $reqRow->status,
                    'status_label' => self::DELIVERY_STATUS_LABELS[$reqRow->status] ?? ucfirst($reqRow->status),
                ]);
            }

            $deliveryChartData->push(array_merge(['label' => $bucket['label']], $statusCounts));
        }

        $deliveryTotalsWindow = $this->getTotalsWindow($period);
        $totalsDeliveryQuery = \App\Models\RentalRequest::query();
        if ($deliveryTotalsWindow['start']) {
            $totalsDeliveryQuery->where('created_at', '>=', $deliveryTotalsWindow['start']);
            if ($deliveryTotalsWindow['end']) {
                $totalsDeliveryQuery->where('created_at', '<=', $deliveryTotalsWindow['end']);
            }
        }
        $totalsDeliveryRequests = $totalsDeliveryQuery->get();
        $totalDeliveries = $totalsDeliveryRequests->count();
        $deliveryStatusTotals = collect(self::DELIVERY_STATUS_LABELS)->map(function ($label, $status) use ($totalsDeliveryRequests) {
            return [
                'status' => $status,
                'label' => $label,
                'count' => $totalsDeliveryRequests->where('status', $status)->count(),
            ];
        })->values();

        [$curDelStart, $curDelEnd] = $this->getCurrentPeriodWindow($period);
        $currentPeriodDeliveries = \App\Models\RentalRequest::whereBetween('created_at', [$curDelStart, $curDelEnd])->count();

        return Inertia::render('reports/index', [
            // Existing props (unchanged shape)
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
            'comparisonChartData' => $comparisonChartData,

            // Payment Report
            'paymentChartData' => $paymentChartData,
            'paymentTableData' => $paymentTableData,
            'totalPaymentsCollected' => $totalPaymentsCollected,
            'currentPeriodPayments' => $currentPeriodPayments,
            'totalCashPayments' => $totalCashPayments,
            'totalGcashPayments' => $totalGcashPayments,

            // Outstanding Balance Report
            'outstandingTableData' => $outstandingTableData,
            'outstandingChartData' => $outstandingChartData,
            'totalOutstandingBalance' => $totalOutstandingBalance,
            'outstandingCount' => $outstandingCount,
            'averageOutstandingBalance' => $averageOutstandingBalance,

            // Inventory Report
            'inventoryTableData' => $inventoryTableData,
            'lowStockCount' => $lowStockCount,
            'totalInventoryValue' => $totalInventoryValue,

            // Supplier / Purchase Report
            'supplierChartData' => $supplierChartData,
            'supplierTableData' => $supplierTableData,
            'supplierSummary' => $supplierSummary,
            'totalPurchaseOrders' => $totalPurchaseOrders,
            'totalPurchaseAmount' => $totalPurchaseAmount,
            'totalPurchasePaid' => $totalPurchasePaid,
            'totalPurchaseOutstanding' => $totalPurchaseOutstanding,
            'currentPeriodPurchaseAmount' => $currentPeriodPurchaseAmount,

            // Delivery Report
            'deliveryChartData' => $deliveryChartData,
            'deliveryTableData' => $deliveryTableData,
            'deliveryStatusTotals' => $deliveryStatusTotals,
            'totalDeliveries' => $totalDeliveries,
            'currentPeriodDeliveries' => $currentPeriodDeliveries,
        ]);
    }

    /**
     * Build period buckets (label + start/end Carbon instants) for the given
     * period type, matching the date ranges used by the existing
     * rentals/sales chart loop (daily: last 7 days, weekly: last 4 weeks,
     * monthly: last 6 months).
     */
    private function getPeriodBuckets(string $period): array
    {
        $buckets = [];

        if ($period === 'daily') {
            for ($i = 6; $i >= 0; $i--) {
                $date = now()->subDays($i);
                $buckets[] = [
                    'label' => $date->format('D'),
                    'start' => $date->copy()->startOfDay(),
                    'end' => $date->copy()->endOfDay(),
                ];
            }
        } elseif ($period === 'weekly') {
            for ($i = 3; $i >= 0; $i--) {
                $ref = now()->subWeeks($i);
                $buckets[] = [
                    'label' => 'Week ' . $ref->weekOfYear,
                    'start' => $ref->copy()->startOfWeek(),
                    'end' => $ref->copy()->endOfWeek(),
                ];
            }
        } else {
            for ($i = 5; $i >= 0; $i--) {
                $date = now()->subMonths($i);
                $buckets[] = [
                    'label' => $date->format('M'),
                    'start' => $date->copy()->startOfMonth(),
                    'end' => $date->copy()->endOfMonth(),
                ];
            }
        }

        return $buckets;
    }

    /**
     * Totals window matching the pattern used for totalRentals/totalSales:
     * daily -> last 7 days, weekly -> last 4 weeks, monthly -> all-time.
     */
    private function getTotalsWindow(string $period): array
    {
        if ($period === 'daily') {
            return ['start' => now()->subDays(7)->startOfDay(), 'end' => null];
        }

        if ($period === 'weekly') {
            return ['start' => now()->subWeeks(4)->startOfWeek(), 'end' => now()];
        }

        return ['start' => null, 'end' => null];
    }

    /**
     * "Current period" window matching currentPeriodRentals/currentPeriodSales:
     * daily -> today, weekly -> this week, monthly -> this month.
     */
    private function getCurrentPeriodWindow(string $period): array
    {
        if ($period === 'daily') {
            return [now()->startOfDay(), now()->endOfDay()];
        }

        if ($period === 'weekly') {
            return [now()->startOfWeek(), now()->endOfWeek()];
        }

        return [now()->startOfMonth(), now()->endOfMonth()];
    }
}
