<?php

namespace App\Services;

use App\Models\Rental;
use App\Models\Sale;
use App\Models\TankType;
use Carbon\CarbonImmutable;
use Carbon\CarbonPeriod;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;

/**
 * Rental Reports — every number on the page from one filtered set of rows.
 *
 * The old reports computed each figure with its own query, so a chart, the
 * table and the totals beside them could disagree. Here the rows are built
 * once for the filters and everything else is derived from them: the KPI
 * total, the chart total and the table's record count are the same number
 * by construction.
 *
 * A rental is a RELEASED rental — dispatched, not a request. Pending,
 * rejected and cancelled requests never count. Walk-in counter rentals (the
 * cashier's sales) count too; the sales mirroring completed online rentals
 * (RNT- references) are skipped so nothing is counted twice.
 */
class RentalReport
{
    public const RELEASED = ['in_transit', 'delivered', 'completed'];

    public const STATUS_LABELS = [
        'in_transit' => 'In Transit',
        'active' => 'Active',
        'overdue' => 'Overdue',
        'returned' => 'Returned',
        'walk_in' => 'Walk-in',
    ];

    public const PERIODS = ['daily', 'weekly', 'monthly', 'custom'];

    public function __construct(private TankInventory $inventory)
    {
    }

    /**
     * Read the filters from the query string, with safe defaults: this
     * month, every status, every tank type, no comparison.
     */
    public function filters(Request $request): array
    {
        $period = in_array($request->query('range'), self::PERIODS, true) ? $request->query('range') : 'monthly';
        $today = CarbonImmutable::today();
        $anchor = $this->date($request->query('from')) ?? $today;

        [$from, $to] = match ($period) {
            'daily' => [$anchor, $anchor],
            'weekly' => [$anchor->startOfWeek(), $anchor->endOfWeek()->startOfDay()],
            'custom' => $this->customRange($request, $today),
            default => [$anchor->startOfMonth(), $anchor->endOfMonth()->startOfDay()],
        };

        $status = (string) $request->query('status', '');

        return [
            'range' => $period,
            'from' => $from->toDateString(),
            'to' => $to->toDateString(),
            'status' => array_key_exists($status, self::STATUS_LABELS) ? $status : '',
            'tank_type' => trim((string) $request->query('tank_type', '')),
            'customer' => trim((string) $request->query('customer', '')),
            'compare' => $request->boolean('vs_previous'),
            'page' => max(1, (int) $request->query('page', 1)),
        ];
    }

    /** Everything the Rental Reports tab shows. */
    public function build(array $filters): array
    {
        [$from, $to] = [CarbonImmutable::parse($filters['from']), CarbonImmutable::parse($filters['to'])];
        [$prevFrom, $prevTo] = $this->previousWindow($filters['range'], $from, $to);

        $rows = $this->rows($from, $to, $filters);
        $previous = $filters['compare'] ? $this->rows($prevFrom, $prevTo, $filters) : null;

        $perPage = (int) config('reports.per_page', 25);
        $page = min($filters['page'], max(1, (int) ceil($rows->count() / $perPage)));
        $pageRows = $rows->slice(($page - 1) * $perPage, $perPage)->values();

        return [
            'filters' => $filters,
            'periodLabel' => $this->periodLabel($filters['range'], $from, $to),
            'rangeLabel' => $this->rangeLabel($from, $to),
            'kpis' => $this->kpis($rows, $previous, $filters),
            'series' => $this->series($filters['range'], $from, $to, $rows, $previous, $prevFrom),
            'statusSplit' => $this->statusSplit($rows),
            'utilization' => $this->utilization($filters['tank_type']),
            'deposits' => $this->deposits($rows),
            'table' => [
                'rows' => $pageRows->map(fn ($r) => $this->present($r))->all(),
                'total' => $rows->count(),
                'page' => $page,
                'perPage' => $perPage,
                'lastPage' => max(1, (int) ceil($rows->count() / $perPage)),
                'from' => $rows->isEmpty() ? 0 : ($page - 1) * $perPage + 1,
                'to' => ($page - 1) * $perPage + $pageRows->count(),
            ],
            'chargeNotSet' => $rows->whereNull('charge')->pluck('number')->values()->all(),
            'previousWindow' => [$prevFrom->toDateString(), $prevTo->toDateString()],
            'nextWindow' => $this->nextWindow($filters['range'], $from, $to),
            'options' => [
                'statuses' => collect(self::STATUS_LABELS)->map(fn ($label, $value) => compact('value', 'label'))->values()->all(),
                'tankTypes' => TankType::orderBy('name')->pluck('name')->all(),
            ],
            'depositsAreRefundable' => (bool) config('reports.deposits_are_refundable'),
            'generatedAt' => now()->timezone('Asia/Manila')->format('M j, Y g:i A'),
        ];
    }

    /**
     * The filtered rows for a window, newest first. One row per rental.
     *
     * @return Collection<int, array<string, mixed>>
     */
    public function rows(CarbonImmutable $from, CarbonImmutable $to, array $filters): Collection
    {
        $today = CarbonImmutable::today();

        $online = Rental::query()
            ->with(['rentalRequest.customer', 'rentalRequest.tanks'])
            ->whereHas('rentalRequest', fn ($q) => $q->whereIn('status', self::RELEASED))
            ->whereDate('start_date', '>=', $from->toDateString())->whereDate('start_date', '<=', $to->toDateString())
            ->get()
            ->map(function (Rental $rental) use ($today) {
                $request = $rental->rentalRequest;
                $end = $rental->end_date ? CarbonImmutable::parse($rental->end_date) : null;

                $status = match ($request->status) {
                    'completed' => 'returned',
                    'in_transit' => 'in_transit',
                    default => $end && $end->lt($today) ? 'overdue' : 'active',
                };

                $tankIds = $request->tanks->pluck('tank_id')->filter()->values();

                // Paid by Deposit, only the content charge, what was taken from the
                // deposit and the delivery fee are a sale; the rest of the deposit
                // is held, then refunded.
                $earned = DepositPlan::applies($request) ? DepositPlan::earned($request) : null;

                return [
                    'key' => 'rental-' . $rental->id,
                    'number' => 'RNT-' . str_pad((string) $request->id, 4, '0', STR_PAD_LEFT),
                    'date' => CarbonImmutable::parse($rental->start_date),
                    'end' => $end,
                    'customer' => $request->customer->name ?? $request->recipient_name ?? 'Customer',
                    'tank_type' => $request->primary_tank_type,
                    'tank_ids' => $tankIds->isNotEmpty() ? $tankIds->implode(', ') : ($request->assigned_tank_id ?: null),
                    'status' => $status,
                    // Null, not 0: a charge that was never set must not look like a free rental.
                    'charge' => $earned ?? ((float) $rental->total_amount > 0 ? (float) $rental->total_amount : null),
                    'paid' => $earned !== null ? DepositPlan::collected($request) : (float) $rental->deposit_amount,
                    'online' => true,
                    // Released at the cashier's counter: a walk-in, though it is
                    // the same rental record as an online one.
                    'walk_in' => $request->source === 'counter',
                    'deposit_plan' => $earned !== null,
                    'link' => "/rentals/{$request->id}",
                ];
            });

        $walkIns = Sale::query()
            ->whereBetween('created_at', [$from->startOfDay(), $to->endOfDay()])
            ->where(fn ($q) => $q->whereNull('tracking_number')->orWhere('tracking_number', 'not like', 'RNT-%'))
            ->get()
            ->map(function (Sale $sale) {
                $items = collect(is_array($sale->items) ? $sale->items : []);

                return [
                    'key' => 'sale-' . $sale->id,
                    'number' => $sale->tracking_number ?: 'SALE-' . $sale->id,
                    'date' => CarbonImmutable::parse($sale->created_at),
                    'end' => null,
                    'customer' => $sale->customer_name ?: 'Walk-in customer',
                    'tank_type' => $this->walkInTankType($items),
                    'tank_ids' => null,
                    'status' => 'walk_in',
                    'charge' => (float) $sale->total_amount > 0 ? (float) $sale->total_amount : null,
                    'paid' => (float) $sale->amount_paid,
                    'online' => false,
                    'walk_in' => true,
                    'link' => null,
                ];
            });

        return $online->concat($walkIns)
            // Walk-in is where the rental came from, not how far along it is: it
            // matches counter rentals whatever their status, and the old sales.
            ->when($filters['status'] === 'walk_in', fn ($c) => $c->where('walk_in', true))
            ->when(! in_array($filters['status'], ['', 'walk_in'], true), fn ($c) => $c->where('status', $filters['status']))
            ->when($filters['tank_type'] !== '', fn ($c) => $c->filter(
                fn ($r) => strcasecmp((string) $r['tank_type'], $filters['tank_type']) === 0
            ))
            ->when($filters['customer'] !== '', fn ($c) => $c->filter(
                fn ($r) => stripos((string) $r['customer'], $filters['customer']) !== false
            ))
            ->sortByDesc(fn ($r) => $r['date']->timestamp)
            ->values();
    }

    /**
     * The six cards. Rentals, sales, average and outstanding follow the date
     * range; Active and Overdue are standing numbers — tanks out right now —
     * narrowed only by tank type and customer.
     */
    private function kpis(Collection $rows, ?Collection $previous, array $filters): array
    {
        $standing = $this->rows(CarbonImmutable::create(2000), CarbonImmutable::today()->addYears(5), ['status' => ''] + $filters);
        $active = $standing->whereIn('status', ['active', 'overdue', 'in_transit'])->count();
        $overdue = $standing->where('status', 'overdue')->count();

        $current = $this->totals($rows);
        $prior = $previous ? $this->totals($previous) : null;

        $change = fn (string $key) => $prior === null ? null
            : ($prior[$key] > 0 ? round(($current[$key] - $prior[$key]) / $prior[$key] * 100, 1) : ($current[$key] > 0 ? 100.0 : 0.0));

        return [
            'rentals' => ['value' => $current['rentals'], 'change' => $change('rentals')],
            'active' => ['value' => $active, 'change' => null],
            'overdue' => ['value' => $overdue, 'change' => null],
            'sales' => ['value' => $current['sales'], 'change' => $change('sales')],
            'average' => ['value' => $current['average'], 'change' => $change('average')],
            'outstanding' => ['value' => $current['outstanding'], 'change' => $change('outstanding')],
        ];
    }

    /** @return array{rentals: int, sales: float, average: float, outstanding: float, held: float} */
    private function totals(Collection $rows): array
    {
        $held = $this->heldDeposits($rows);
        $charged = $rows->whereNotNull('charge');

        return [
            'rentals' => $rows->count(),
            'sales' => round($rows->sum('paid') - $held, 2),
            'average' => $charged->isEmpty() ? 0.0 : round($charged->sum('charge') / $charged->count(), 2),
            'outstanding' => round($charged->sum(fn ($r) => max($r['charge'] - $r['paid'], 0)), 2),
            'held' => $held,
        ];
    }

    /**
     * Deposits held rather than earned. Zero unless the owner says deposits
     * are refundable; then up to the minimum deposit of each online rental.
     */
    private function heldDeposits(Collection $rows): float
    {
        if (! config('reports.deposits_are_refundable')) {
            return 0.0;
        }

        $minimum = (float) config('tanks.minimum_deposit', 0);

        // A Deposit row already counts only what was taken from the deposit.
        return round($rows->where('online', true)->where('deposit_plan', false)->sum(fn ($r) => min($r['paid'], $minimum)), 2);
    }

    /**
     * Chart points over exactly the date range, so the chart total is the
     * KPI total. Real dates only: "Sep 21", "Sep 21–27", "Sep 2026".
     */
    private function series(string $range, CarbonImmutable $from, CarbonImmutable $to, Collection $rows, ?Collection $previous, CarbonImmutable $prevFrom): array
    {
        $buckets = $this->periodBuckets($range, $from, $to);
        $shift = (int) $from->diffInDays($prevFrom, false);

        return collect($buckets)->map(function ($b) use ($rows, $previous, $shift) {
            $in = fn (Collection $set, $start, $end) => $set->filter(
                fn ($r) => $r['date']->betweenIncluded($start->startOfDay(), $end->endOfDay())
            );

            $now = $in($rows, $b['start'], $b['end']);
            $point = [
                'label' => $b['label'],
                'rentals' => $now->count(),
                'sales' => round($now->sum('paid') - $this->heldDeposits($now), 2),
            ];

            if ($previous !== null) {
                $then = $in($previous, $b['start']->addDays($shift), $b['end']->addDays($shift));
                $point['previousRentals'] = $then->count();
                $point['previousSales'] = round($then->sum('paid') - $this->heldDeposits($then), 2);
            }

            return $point;
        })->all();
    }

    /**
     * The chart buckets for a date range, shared with Other Reports so both
     * tabs label periods the same way: a day or week shows days, a month
     * shows its weeks, a long custom range shows months.
     *
     * @return array<int, array{label: string, start: CarbonImmutable, end: CarbonImmutable}>
     */
    public function periodBuckets(string $range, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $days = (int) $from->diffInDays($to) + 1;
        $unit = match ($range) {
            'daily', 'weekly' => 'day',
            'monthly' => 'week',
            default => $days <= 14 ? 'day' : ($days <= 92 ? 'week' : 'month'),
        };

        return $this->buckets($unit, $from, $to);
    }

    /**
     * Rental Sales and what is still unpaid for a window, as the Reports KPIs
     * count them (the dashboard's "Rental Sales" card for this month).
     *
     * @return array{sales: float, outstanding: float}
     */
    public function salesSummary(CarbonImmutable $from, CarbonImmutable $to): array
    {
        $totals = $this->totals($this->rows($from, $to, ['status' => '', 'tank_type' => '', 'customer' => '']));

        return ['sales' => $totals['sales'], 'outstanding' => $totals['outstanding']];
    }

    /**
     * Rental revenue per day, week or month for the dashboard card, counted
     * exactly as Reports counts Rental Sales: what was paid on released
     * rentals by their start date, plus walk-in sales, less any deposit held.
     * The dashboard used to count only sales booked when a tank came back, so
     * a week of paid rentals still out read ₱0.
     *
     * @param  'day'|'week'|'month'  $unit
     * @return list<array{label: string, amount: float}>
     */
    public function revenueSeries(string $unit, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $rows = $this->rows($from, $to, ['status' => '', 'tank_type' => '', 'customer' => '']);

        return array_map(fn (array $bucket) => [
            'label' => $bucket['label'],
            'amount' => $this->totals($rows->filter(
                fn ($row) => $row['date']->startOfDay()->betweenIncluded($bucket['start'], $bucket['end'])
            ))['sales'],
        ], $this->buckets($unit, $from, $to));
    }

    /** @return array<int, array{label: string, start: CarbonImmutable, end: CarbonImmutable}> */
    private function buckets(string $unit, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $buckets = [];

        if ($unit === 'day') {
            foreach (CarbonPeriod::create($from, $to) as $day) {
                $day = CarbonImmutable::parse($day);
                $buckets[] = ['label' => $day->format('M j'), 'start' => $day, 'end' => $day];
            }

            return $buckets;
        }

        $cursor = $from;
        while ($cursor->lte($to)) {
            $end = $unit === 'week' ? $cursor->endOfWeek()->startOfDay() : $cursor->endOfMonth()->startOfDay();
            $end = $end->gt($to) ? $to : $end;

            $buckets[] = [
                'label' => $unit === 'week' ? $this->rangeLabel($cursor, $end, false) : $cursor->format('M Y'),
                'start' => $cursor,
                'end' => $end,
            ];

            $cursor = $end->addDay();
        }

        return $buckets;
    }

    private function statusSplit(Collection $rows): array
    {
        return collect(self::STATUS_LABELS)
            ->map(fn ($label, $status) => [
                'status' => $status,
                'label' => $label,
                'count' => $rows->where('status', $status)->count(),
            ])
            ->filter(fn ($s) => $s['count'] > 0)
            ->values()
            ->all();
    }

    /** Rented or reserved cylinders over the fleet, per tank type. */
    private function utilization(string $tankType): array
    {
        return $this->inventory->countsByType()
            ->map(function (array $c, string $type) {
                $fleet = $c['available'] + $c['reserved'] + $c['rented'] + $c['maintenance'];
                $out = $c['reserved'] + $c['rented'];

                return [
                    'tank_type' => $type,
                    'out' => $out,
                    'fleet' => $fleet,
                    'percent' => $fleet > 0 ? round($out / $fleet * 100) : 0,
                ];
            })
            ->when($tankType !== '', fn ($c) => $c->filter(fn ($u) => strcasecmp($u['tank_type'], $tankType) === 0))
            ->filter(fn ($u) => $u['fleet'] > 0)
            ->sortBy('tank_type')
            ->values()
            ->all();
    }

    private function deposits(Collection $rows): array
    {
        $totals = $this->totals($rows);
        $online = $rows->where('online', true);

        return [
            'collected' => round($online->sum('paid'), 2),
            'held' => $totals['held'],
            'owed' => $totals['outstanding'],
            'fullyPaid' => $online->filter(fn ($r) => $r['charge'] !== null && $r['paid'] >= $r['charge'])->count(),
            'notFullyPaid' => $online->filter(fn ($r) => $r['charge'] !== null && $r['paid'] < $r['charge'])->count(),
        ];
    }

    /** The row as the table and the CSV show it. */
    public function present(array $row): array
    {
        return [
            'key' => $row['key'],
            'number' => $row['number'],
            'date' => $row['date']->format('M j, Y'),
            'customer' => $row['customer'],
            'tank_type' => $row['tank_type'],
            'tank_ids' => $row['tank_ids'],
            'period' => $row['end'] ? $this->rangeLabel($row['date'], $row['end'], false) : null,
            'status' => $row['status'],
            'status_label' => ($row['walk_in'] ?? false) && $row['status'] !== 'walk_in'
                ? 'Walk-in · ' . self::STATUS_LABELS[$row['status']]
                : self::STATUS_LABELS[$row['status']],
            'charge' => $row['charge'],
            'paid' => round($row['paid'], 2),
            'link' => $row['link'],
        ];
    }

    /** "Sep 21–27, 2026", "Aug 31–Sep 6", "Dec 28, 2026–Jan 3, 2027". */
    public function rangeLabel(CarbonImmutable $from, CarbonImmutable $to, bool $withYear = true): string
    {
        if ($from->isSameDay($to)) {
            return $from->format($withYear ? 'M j, Y' : 'M j');
        }

        if ($from->year !== $to->year) {
            return $from->format('M j, Y') . '–' . $to->format('M j, Y');
        }

        $label = $from->isSameMonth($to)
            ? $from->format('M j') . '–' . $to->format('j')
            : $from->format('M j') . '–' . $to->format('M j');

        return $withYear ? $label . ', ' . $from->format('Y') : $label;
    }

    /** "September 2026" for a whole month, otherwise the range. */
    public function periodLabel(string $range, CarbonImmutable $from, CarbonImmutable $to): string
    {
        if ($range === 'monthly' || ($from->day === 1 && $to->isSameDay($from->endOfMonth()))) {
            return $from->format('F Y');
        }

        return $this->rangeLabel($from, $to);
    }

    /** The same length just before: last month, last week, the day before. */
    public function previousWindow(string $range, CarbonImmutable $from, CarbonImmutable $to): array
    {
        return match ($range) {
            'monthly' => [$from->subMonthNoOverflow()->startOfMonth(), $from->subMonthNoOverflow()->endOfMonth()->startOfDay()],
            'weekly' => [$from->subWeek(), $to->subWeek()],
            'daily' => [$from->subDay(), $to->subDay()],
            default => [$from->subDays((int) $from->diffInDays($to) + 1), $from->subDay()],
        };
    }

    public function nextWindow(string $range, CarbonImmutable $from, CarbonImmutable $to): array
    {
        [$f, $t] = match ($range) {
            'monthly' => [$from->addMonthNoOverflow()->startOfMonth(), $from->addMonthNoOverflow()->endOfMonth()->startOfDay()],
            'weekly' => [$from->addWeek(), $to->addWeek()],
            'daily' => [$from->addDay(), $to->addDay()],
            default => [$to->addDay(), $to->addDays((int) $from->diffInDays($to) + 1)],
        };

        return [$f->toDateString(), $t->toDateString()];
    }

    private function customRange(Request $request, CarbonImmutable $today): array
    {
        $from = $this->date($request->query('from')) ?? $today->subDays(29);
        $to = $this->date($request->query('to')) ?? $today;

        if ($from->gt($to)) {
            [$from, $to] = [$to, $from];
        }

        // A year at most, so a mistyped date cannot ask for decades of rows.
        return [$from->max($to->subDays(365)), $to];
    }

    private function date(mixed $value): ?CarbonImmutable
    {
        if (! is_string($value) || ! preg_match('/^\d{4}-\d{2}-\d{2}$/', $value)) {
            return null;
        }

        try {
            return CarbonImmutable::createFromFormat('Y-m-d', $value)->startOfDay();
        } catch (\Throwable) {
            return null;
        }
    }

    private function walkInTankType(Collection $items): ?string
    {
        $first = $items->first();

        if (! is_array($first)) {
            return null;
        }

        if (! empty($first['tank_type'])) {
            return (string) $first['tank_type'];
        }

        return isset($first['tank_id']) ? TankType::whereKey($first['tank_id'])->value('name') : null;
    }
}
