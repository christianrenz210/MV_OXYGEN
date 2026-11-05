<?php

namespace App\Services;

use App\Models\Deposit;
use App\Models\PurchaseOrder;
use App\Models\Rental;
use App\Models\RentalRequest;
use App\Models\Sale;
use App\Models\TankType;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;

/**
 * The six slides under Other Reports: inventory, payments, outstanding
 * balances, supplier purchases, deliveries and refills.
 *
 * They share the Rental Reports filter bar (period and date range) and its
 * date buckets, so "Sep 21–27" means the same thing on both tabs. Each slide
 * returns the same shape — four KPI cards, a chart, a breakdown and table
 * rows — so the page lays them out identically.
 *
 * This replaces the controller's older per-report code, which used its own
 * windows ("last 6 months", all-time totals beside monthly charts) and
 * counted a rental's down payment and its completion sale as two payments.
 */
class OtherReports
{
    public const SLIDES = ['inventory', 'payments', 'outstanding', 'purchases', 'deliveries', 'refills'];

    public const STOCK_LABELS = ['out' => 'Out of Stock', 'low' => 'Low Stock', 'ok' => 'In Stock'];

    public const MOVEMENT_LABELS = ['fast' => 'Fast Moving', 'slow' => 'Slow Moving', 'non_moving' => 'Non-Moving'];

    private const DELIVERY_STATUSES = [
        'pending' => 'Pending Review',
        'approved' => 'Approved',
        'preparing' => 'Preparing',
        'in_transit' => 'Out for Delivery',
        'delivered' => 'Active Rental',
        'completed' => 'Completed',
        'rejected' => 'Declined',
        'canceled' => 'Cancelled',
    ];

    public function __construct(private TankInventory $inventory, private RentalReport $rental)
    {
    }

    public function build(array $filters, string $slide): array
    {
        [$from, $to] = [CarbonImmutable::parse($filters['from']), CarbonImmutable::parse($filters['to'])];
        $buckets = $this->rental->periodBuckets($filters['range'], $from, $to);

        return [
            'slide' => in_array($slide, self::SLIDES, true) ? $slide : 'inventory',
            'periodLabel' => $this->rental->periodLabel($filters['range'], $from, $to),
            'rangeLabel' => $this->rental->rangeLabel($from, $to),
            'slides' => [
                'inventory' => $this->inventory($from, $to),
                'payments' => $this->payments($from, $to, $buckets),
                'outstanding' => $this->outstanding(),
                'purchases' => $this->purchases($from, $to, $buckets),
                'deliveries' => $this->deliveries($from, $to, $buckets),
                'refills' => $this->refills($from, $to, $buckets),
            ],
        ];
    }

    /**
     * Standing stock — what the fleet looks like right now — and how each
     * tank type moved in the period.
     *
     * Stock: Out of Stock (none available), Low Stock (at or below the
     * threshold) or In Stock.
     *
     * Movement, from the rentals and walk-in sales in the period, per
     * cylinder so a big fleet is not called fast just for being big:
     *  - Non-Moving: not rented at all in the period;
     *  - Fast Moving: rented at least as often per cylinder as the average
     *    tank type;
     *  - Slow Moving: rented, but less often than that.
     * Most Rented is the type rented the most times in the period.
     */
    public function inventory(?CarbonImmutable $from = null, ?CarbonImmutable $to = null): array
    {
        $to ??= CarbonImmutable::today();
        $from ??= $to->startOfMonth();

        $counts = $this->inventory->countsByType();
        $threshold = (int) config('tanks.low_stock_threshold', 10);

        $rented = $this->rental->rows($from, $to, ['status' => '', 'tank_type' => '', 'customer' => ''])
            ->filter(fn ($r) => filled($r['tank_type']))
            ->countBy(fn ($r) => mb_strtolower((string) $r['tank_type']));

        $rows = TankType::orderBy('name')->get()->map(function (TankType $type) use ($counts, $threshold, $rented) {
            $c = $counts[$type->name] ?? ['available' => 0, 'reserved' => 0, 'rented' => 0, 'maintenance' => 0, 'retired' => 0];
            $fleet = $c['available'] + $c['reserved'] + $c['rented'] + $c['maintenance'];
            $times = (int) ($rented[mb_strtolower($type->name)] ?? 0);

            return [
                'tank_type' => $type->name,
                'available' => $c['available'],
                'reserved' => $c['reserved'],
                'rented' => $c['rented'],
                'maintenance' => $c['maintenance'],
                'fleet' => $fleet,
                'rate_label' => $type->rate_label,
                'rate' => (float) $type->rental_rate,
                'low' => $c['available'] <= $threshold,
                'stock' => $c['available'] <= 0 ? 'out' : ($c['available'] <= $threshold ? 'low' : 'ok'),
                'times_rented' => $times,
                'turnover' => $fleet > 0 ? round($times / $fleet, 2) : 0.0,
            ];
        })->filter(fn ($r) => $r['fleet'] > 0)->values();

        $average = $rows->isNotEmpty() ? $rows->avg('turnover') : 0;
        $rows = $rows->map(fn ($r) => $r + [
            'movement' => match (true) {
                $r['times_rented'] === 0 => 'non_moving',
                $r['turnover'] >= $average => 'fast',
                default => 'slow',
            },
        ]);

        $top = $rows->where('times_rented', '>', 0)
            ->sortBy([['times_rented', 'desc'], ['turnover', 'desc']])
            ->first();
        $rows = $rows->map(fn ($r) => $r + ['most_rented' => $top !== null && $r['tank_type'] === $top['tank_type']])
            ->sortBy([['times_rented', 'desc'], ['tank_type', 'asc']])
            ->values();

        $names = fn (string $key, string $value) => $rows->where($key, $value)->pluck('tank_type')->implode(', ');

        return [
            'kpis' => [
                ['label' => 'Total Tanks', 'value' => $rows->sum('fleet'), 'note' => 'cylinders in the fleet'],
                ['label' => 'Tank Types', 'value' => $rows->count(), 'note' => $rows->pluck('tank_type')->sort()->implode(', ') ?: 'none yet'],
                ['label' => 'Low Stock Types', 'value' => $rows->where('low', true)->count(), 'note' => "at or below {$threshold} available", 'tone' => 'bad'],
                ['label' => 'Shelf Value', 'value' => $rows->sum(fn ($r) => $r['available'] * $r['rate']), 'money' => true, 'note' => 'available × rental rate'],
                ['label' => 'Out of Stock', 'value' => $rows->where('stock', 'out')->count(), 'note' => $names('stock', 'out') ?: 'every type has stock', 'tone' => 'bad'],
                ['label' => 'Fast Moving', 'value' => $rows->where('movement', 'fast')->count(), 'note' => $names('movement', 'fast') ?: 'no rentals this period', 'tone' => 'good'],
                ['label' => 'Non-Moving', 'value' => $rows->where('movement', 'non_moving')->count(), 'note' => $names('movement', 'non_moving') ?: 'every type was rented', 'tone' => 'warn'],
                ['label' => 'Most Rented', 'value' => $top['times_rented'] ?? 0, 'note' => $top ? "{$top['tank_type']} · times rented" : 'no rentals this period', 'tone' => 'info'],
            ],
            'averageTurnover' => round($average, 2),
            'rows' => $rows->all(),
        ];
    }

    /**
     * Money received in the period: each payment recorded on a rental, plus
     * walk-in counter sales. The sale booked when an online rental completes
     * (RNT- reference) mirrors payments already counted, so it is skipped.
     */
    public function payments(CarbonImmutable $from, CarbonImmutable $to, array $buckets): array
    {
        $rows = collect()
            ->concat(Deposit::with('rental.rentalRequest.customer')
                ->where('status', 'paid')
                ->whereDate('payment_date', '>=', $from->toDateString())->whereDate('payment_date', '<=', $to->toDateString())
                ->get()
                ->map(fn (Deposit $p) => [
                    'date' => CarbonImmutable::parse($p->payment_date),
                    'reference' => $p->rental?->rental_request_id
                        ? 'RNT-' . str_pad((string) $p->rental->rental_request_id, 4, '0', STR_PAD_LEFT) : '—',
                    'customer' => $p->rental?->rentalRequest?->customer?->name ?? 'Customer',
                    'method' => strtolower((string) $p->payment_method) === 'gcash' ? 'gcash' : 'cash',
                    'kind' => 'Rental payment',
                    'amount' => (float) $p->amount,
                ]))
            ->concat(Sale::whereBetween('created_at', [$from->startOfDay(), $to->endOfDay()])
                ->where(fn ($q) => $q->whereNull('tracking_number')->orWhere('tracking_number', 'not like', 'RNT-%'))
                ->where('amount_paid', '>', 0)
                ->get()
                ->map(fn (Sale $s) => [
                    'date' => CarbonImmutable::parse($s->created_at),
                    'reference' => $s->tracking_number ?: 'SALE-' . $s->id,
                    'customer' => $s->customer_name ?: 'Walk-in customer',
                    'method' => strtolower((string) $s->payment_method) === 'gcash' ? 'gcash' : 'cash',
                    'kind' => 'Walk-in',
                    'amount' => (float) $s->amount_paid,
                ]))
            ->sortByDesc(fn ($r) => $r['date']->timestamp)
            ->values();

        $cash = $rows->where('method', 'cash');
        $gcash = $rows->where('method', 'gcash');

        return [
            'kpis' => [
                ['label' => 'Payments Collected', 'value' => $rows->sum('amount'), 'money' => true, 'note' => $this->count($rows->count(), 'payment')],
                ['label' => 'Cash', 'value' => $cash->sum('amount'), 'money' => true, 'note' => $this->count($cash->count(), 'payment'), 'tone' => 'good'],
                ['label' => 'GCash', 'value' => $gcash->sum('amount'), 'money' => true, 'note' => $this->count($gcash->count(), 'payment'), 'tone' => 'info'],
                ['label' => 'Average Payment', 'value' => $rows->isEmpty() ? 0 : round($rows->avg('amount'), 2), 'money' => true, 'note' => 'per payment'],
            ],
            'series' => collect($buckets)->map(function ($b) use ($rows) {
                $in = $this->inBucket($rows, $b);

                return [
                    'label' => $b['label'],
                    'cash' => round($in->where('method', 'cash')->sum('amount'), 2),
                    'gcash' => round($in->where('method', 'gcash')->sum('amount'), 2),
                ];
            })->all(),
            'split' => [
                ['label' => 'Cash', 'value' => round($cash->sum('amount'), 2), 'count' => $cash->count()],
                ['label' => 'GCash', 'value' => round($gcash->sum('amount'), 2), 'count' => $gcash->count()],
            ],
            'rows' => $rows->map(fn ($r) => ['date' => $r['date']->format('M j, Y')] + $r)->all(),
        ];
    }

    /**
     * Balances owed right now on released rentals, by how long they have
     * been owed (days since the rental started).
     */
    public function outstanding(): array
    {
        $today = CarbonImmutable::today();

        $released = Rental::with('rentalRequest.customer')
            ->whereHas('rentalRequest', fn ($q) => $q->whereIn('status', RentalReport::RELEASED))
            ->get()
            ->filter(fn (Rental $r) => (float) $r->total_amount > 0);

        $owing = $released->filter(fn (Rental $r) => $r->outstanding_balance > 0)
            ->map(fn (Rental $r) => [
                'reference' => 'RNT-' . str_pad((string) $r->rental_request_id, 4, '0', STR_PAD_LEFT),
                'customer' => $r->rentalRequest?->customer?->name ?? 'Customer',
                'charge' => (float) $r->total_amount,
                'paid' => $r->amount_paid,
                'balance' => $r->outstanding_balance,
                'days' => $r->start_date ? max(0, (int) CarbonImmutable::parse($r->start_date)->diffInDays($today)) : 0,
                'status' => $r->amount_paid > 0 ? 'Deposit paid' : 'Unpaid',
                'link' => "/rentals/{$r->rental_request_id}",
            ])
            ->sortByDesc('balance')
            ->values();

        $age = fn ($min, $max) => $owing->filter(fn ($r) => $r['days'] >= $min && ($max === null || $r['days'] <= $max));

        return [
            'kpis' => [
                ['label' => 'Outstanding Balance', 'value' => $owing->sum('balance'), 'money' => true, 'note' => 'charged, not yet paid', 'tone' => 'bad'],
                ['label' => 'Rentals Owing', 'value' => $owing->count(), 'note' => 'with a balance'],
                ['label' => 'Average Balance', 'value' => $owing->isEmpty() ? 0 : round($owing->avg('balance'), 2), 'money' => true, 'note' => 'per rental owing'],
                ['label' => 'Fully Paid', 'value' => $released->count() - $owing->count(), 'note' => 'released rentals', 'tone' => 'good'],
            ],
            'series' => [
                ['label' => '0–7 days', 'amount' => round($age(0, 7)->sum('balance'), 2), 'count' => $age(0, 7)->count()],
                ['label' => '8–30 days', 'amount' => round($age(8, 30)->sum('balance'), 2), 'count' => $age(8, 30)->count()],
                ['label' => '31+ days', 'amount' => round($age(31, null)->sum('balance'), 2), 'count' => $age(31, null)->count()],
            ],
            'split' => [
                ['label' => 'Unpaid', 'value' => round($owing->where('status', 'Unpaid')->sum('balance'), 2), 'count' => $owing->where('status', 'Unpaid')->count()],
                ['label' => 'Deposit paid', 'value' => round($owing->where('status', 'Deposit paid')->sum('balance'), 2), 'count' => $owing->where('status', 'Deposit paid')->count()],
            ],
            'rows' => $owing->all(),
        ];
    }

    /** Purchase orders placed in the period, and what is still owed on them. */
    public function purchases(CarbonImmutable $from, CarbonImmutable $to, array $buckets): array
    {
        // A draft has not been sent to the supplier, so it is not a purchase yet.
        $orders = PurchaseOrder::with(['supplier', 'payments'])
            ->where('status', '!=', PurchaseOrder::DRAFT)
            ->whereDate('order_date', '>=', $from->toDateString())->whereDate('order_date', '<=', $to->toDateString())
            ->get()
            ->map(fn (PurchaseOrder $po) => [
                'date' => CarbonImmutable::parse($po->order_date),
                'reference' => $po->po_number ?: 'PO-' . $po->id,
                'supplier' => $po->supplier?->name ?? 'Supplier',
                'status' => $po->status_label,
                'total' => (float) $po->total_amount,
                'paid' => $po->amount_paid,
                'owed' => $po->outstanding_balance,
            ])
            ->sortByDesc(fn ($r) => $r['date']->timestamp)
            ->values();

        return [
            'kpis' => [
                ['label' => 'Purchase Orders', 'value' => $orders->count(), 'note' => 'placed in the period'],
                ['label' => 'Purchase Amount', 'value' => $orders->sum('total'), 'money' => true, 'note' => 'ordered'],
                ['label' => 'Paid to Suppliers', 'value' => $orders->sum('paid'), 'money' => true, 'note' => 'on those orders', 'tone' => 'good'],
                ['label' => 'Owed to Suppliers', 'value' => $orders->sum('owed'), 'money' => true, 'note' => 'still to pay', 'tone' => 'bad'],
            ],
            'series' => collect($buckets)->map(function ($b) use ($orders) {
                $in = $this->inBucket($orders, $b);

                return ['label' => $b['label'], 'ordered' => round($in->sum('total'), 2), 'paid' => round($in->sum('paid'), 2), 'owed' => round($in->sum('owed'), 2)];
            })->all(),
            'bySupplier' => $orders->groupBy('supplier')->map(fn ($g, $name) => [
                'supplier' => $name,
                'orders' => $g->count(),
                'total' => round($g->sum('total'), 2),
                'owed' => round($g->sum('owed'), 2),
            ])->sortByDesc('total')->values()->all(),
            'rows' => $orders->map(fn ($r) => ['date' => $r['date']->format('M j, Y')] + $r)->all(),
        ];
    }

    /** Rental requests placed in the period, by where they are now. */
    public function deliveries(CarbonImmutable $from, CarbonImmutable $to, array $buckets): array
    {
        $requests = RentalRequest::with('customer')
            ->whereBetween('created_at', [$from->startOfDay(), $to->endOfDay()])
            ->get()
            ->map(fn (RentalRequest $r) => [
                'date' => CarbonImmutable::parse($r->created_at),
                'customer' => $r->customer?->name ?? 'Customer',
                'reference' => $r->tracking_number ?: 'RNT-' . str_pad((string) $r->id, 4, '0', STR_PAD_LEFT),
                'tank_type' => $r->primary_tank_type,
                'status' => $r->status,
                'status_label' => self::DELIVERY_STATUSES[$r->status] ?? ucfirst((string) $r->status),
                'link' => "/rentals/{$r->id}",
            ])
            ->sortByDesc(fn ($r) => $r['date']->timestamp)
            ->values();

        return [
            'kpis' => [
                ['label' => 'Orders', 'value' => $requests->count(), 'note' => 'placed in the period'],
                ['label' => 'Out for Delivery', 'value' => RentalRequest::where('status', 'in_transit')->count(), 'note' => 'with a rider right now', 'tone' => 'warn'],
                ['label' => 'Delivered', 'value' => $requests->whereIn('status', ['delivered', 'completed'])->count(), 'note' => "of this period's orders", 'tone' => 'good'],
                ['label' => 'Declined or Cancelled', 'value' => $requests->whereIn('status', ['rejected', 'canceled'])->count(), 'note' => 'never released'],
            ],
            'series' => collect($buckets)->map(function ($b) use ($requests) {
                $in = $this->inBucket($requests, $b);

                return [
                    'label' => $b['label'],
                    'waiting' => $in->whereIn('status', ['pending', 'approved', 'preparing'])->count(),
                    'out' => $in->where('status', 'in_transit')->count(),
                    'delivered' => $in->whereIn('status', ['delivered', 'completed'])->count(),
                    'stopped' => $in->whereIn('status', ['rejected', 'canceled'])->count(),
                ];
            })->all(),
            'statuses' => collect(self::DELIVERY_STATUSES)->map(fn ($label, $status) => [
                'status' => $status,
                'label' => $label,
                'count' => $requests->where('status', $status)->count(),
            ])->values()->all(),
            'rows' => $requests->map(fn ($r) => ['date' => $r['date']->format('M j, Y')] + $r)->all(),
        ];
    }

    /**
     * Refills in the period: those customers asked for online (/user/refills,
     * a rental request with request_type refill, tied to an active rental),
     * and walk-in refills taken at the counter (CounterRefill), one row per
     * tank type refilled.
     */
    public function refills(CarbonImmutable $from, CarbonImmutable $to, array $buckets): array
    {
        $refills = RentalRequest::with('customer')
            ->where('request_type', 'refill')
            ->whereNotNull('source_rental_id')
            ->whereBetween('created_at', [$from->startOfDay(), $to->endOfDay()])
            ->get()
            ->map(fn (RentalRequest $r) => [
                'date' => CarbonImmutable::parse($r->created_at),
                'customer' => $r->customer?->name ?? 'Customer',
                'reference' => $r->tracking_number ?: 'RNT-' . str_pad((string) $r->id, 4, '0', STR_PAD_LEFT),
                'tank_id' => $r->assigned_tank_id,
                'tank_type' => $r->primary_tank_type,
                'method' => $r->fulfillment_method === 'pickup' ? 'Pickup' : 'Delivery',
                'total' => (float) $r->estimated_total,
                'status' => $r->status,
                'status_label' => $r->status === 'delivered' || $r->status === 'completed'
                    ? 'Refilled' : (self::DELIVERY_STATUSES[$r->status] ?? ucfirst((string) $r->status)),
                'link' => "/refills/{$r->id}",
            ])
            ->concat(\App\Models\CounterRefill::whereBetween('created_at', [$from->startOfDay(), $to->endOfDay()])->get()
                ->flatMap(fn (\App\Models\CounterRefill $r) => collect($r->lines)->map(fn ($l) => [
                    'date' => CarbonImmutable::parse($r->created_at),
                    'customer' => $r->customer_name,
                    'reference' => $r->tracking_number,
                    'tank_id' => null,
                    'tank_type' => $l['tank_type'],
                    'method' => $r->arrivalLabel(),
                    'total' => (float) $l['subtotal'],
                    'status' => 'completed',
                    'status_label' => 'Refilled',
                    // No page of its own: it is complete when it is recorded.
                    'link' => null,
                ])))
            ->sortByDesc(fn ($r) => $r['date']->timestamp)
            ->values();

        $done = $refills->whereIn('status', ['delivered', 'completed']);
        $open = $refills->whereNotIn('status', ['delivered', 'completed', 'rejected', 'canceled']);

        return [
            'kpis' => [
                ['label' => 'Refill Requests', 'value' => $refills->count(), 'note' => 'online and walk-in, in the period'],
                ['label' => 'Refilled', 'value' => $done->count(), 'note' => 'delivered or picked up', 'tone' => 'good'],
                ['label' => 'In Progress', 'value' => $open->count(), 'note' => 'pending to out for delivery', 'tone' => 'warn'],
                ['label' => 'Refill Sales', 'value' => $done->sum('total'), 'money' => true, 'note' => 'content charged on refills done'],
            ],
            'series' => collect($buckets)->map(function ($b) use ($refills) {
                $in = $this->inBucket($refills, $b);

                return [
                    'label' => $b['label'],
                    'refilled' => $in->whereIn('status', ['delivered', 'completed'])->count(),
                    'in_progress' => $in->whereNotIn('status', ['delivered', 'completed', 'rejected', 'canceled'])->count(),
                    'stopped' => $in->whereIn('status', ['rejected', 'canceled'])->count(),
                ];
            })->all(),
            'byType' => $refills->groupBy('tank_type')->map(fn ($g, $type) => [
                'tank_type' => $type ?: 'Unknown',
                'count' => $g->count(),
                'total' => round($g->whereIn('status', ['delivered', 'completed'])->sum('total'), 2),
            ])->sortByDesc('count')->values()->all(),
            'rows' => $refills->map(fn ($r) => ['date' => $r['date']->format('M j, Y')] + $r)->all(),
        ];
    }

    /** CSV rows for one slide, with the same column names as its table. */
    public function csv(string $slide, array $data): array
    {
        $rows = $data['slides'][$slide]['rows'];
        $peso = fn ($n) => number_format((float) $n, 2, '.', '');

        return match ($slide) {
            'payments' => [['Date', 'Reference', 'Customer', 'Method', 'Payment', 'Amount Paid'],
                ...array_map(fn ($r) => [$r['date'], $r['reference'], $r['customer'], $r['method'] === 'gcash' ? 'GCash' : 'Cash', $r['kind'], $peso($r['amount'])], $rows)],
            'outstanding' => [['Rental No.', 'Customer', 'Rental Charge', 'Amount Paid', 'Balance', 'Days Owing', 'Status'],
                ...array_map(fn ($r) => [$r['reference'], $r['customer'], $peso($r['charge']), $peso($r['paid']), $peso($r['balance']), $r['days'], $r['status']], $rows)],
            'purchases' => [['Date', 'PO No.', 'Supplier', 'Status', 'Total', 'Paid', 'Owed'],
                ...array_map(fn ($r) => [$r['date'], $r['reference'], $r['supplier'], $r['status'], $peso($r['total']), $peso($r['paid']), $peso($r['owed'])], $rows)],
            'deliveries' => [['Date', 'Customer', 'Tracking No.', 'Tank Type', 'Status'],
                ...array_map(fn ($r) => [$r['date'], $r['customer'], $r['reference'], $r['tank_type'], $r['status_label']], $rows)],
            'refills' => [['Date', 'Customer', 'Tracking No.', 'Tank ID', 'Tank Type', 'Method', 'Total', 'Status'],
                ...array_map(fn ($r) => [$r['date'], $r['customer'], $r['reference'], $r['tank_id'], $r['tank_type'], $r['method'], $peso($r['total']), $r['status_label']], $rows)],
            default => [['Tank Type', 'Available', 'Reserved', 'Rented', 'Maintenance', 'Fleet', 'Rental Rate', 'Stock', 'Times Rented', 'Per Cylinder', 'Movement'],
                ...array_map(fn ($r) => [$r['tank_type'], $r['available'], $r['reserved'], $r['rented'], $r['maintenance'], $r['fleet'], $r['rate_label'],
                    self::STOCK_LABELS[$r['stock']], $r['times_rented'], number_format($r['turnover'], 2) . '×',
                    self::MOVEMENT_LABELS[$r['movement']] . ($r['most_rented'] ? ' (Most Rented)' : '')], $rows)],
        };
    }

    private function inBucket(Collection $rows, array $bucket): Collection
    {
        return $rows->filter(fn ($r) => $r['date']->betweenIncluded($bucket['start']->startOfDay(), $bucket['end']->endOfDay()));
    }

    private function count(int $n, string $noun): string
    {
        return $n === 1 ? "1 {$noun}" : "{$n} {$noun}s";
    }
}
