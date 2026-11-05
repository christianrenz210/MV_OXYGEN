@php
    /*
     * Print Report / Export PDF (ReportController::print).
     *
     * A paper document rather than the screen: plain tables at A4 / Letter
     * width, black on white whatever theme the app is in, and sections kept
     * whole across pages. Tables and percentage bars only — no charts drawn
     * by script — so the browser's print and "Save as PDF" give the same page
     * on a phone as on a computer.
     */
    $peso = fn ($n) => '₱' . number_format((float) $n, 2);
    $int = fn ($n) => number_format((float) $n);
    $pct = fn ($part, $whole) => $whole > 0 ? max(0, min(100, round($part / $whole * 100))) : 0;
    $isRental = $tab === 'rental';

    $slideTitles = [
        'inventory' => 'Inventory Report',
        'payments' => 'Payments Report',
        'outstanding' => 'Outstanding Balances Report',
        'purchases' => 'Supplier Purchases Report',
        'deliveries' => 'Deliveries Report',
        'refills' => 'Refills Report',
    ];
    $title = $isRental ? 'Rental Report' : ($slideTitles[$slide] ?? 'Report');
    $periodLabel = $isRental ? $report['periodLabel'] : $other['periodLabel'];
    $rangeLabel = $isRental ? $report['rangeLabel'] : $other['rangeLabel'];
@endphp
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex">
    <title>{{ $title }} – {{ $periodLabel }} – MV Oxygen Trading</title>
    <style>
        @page { size: A4; margin: 12mm 12mm 14mm; }
        * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        html, body { margin: 0; background: #e5e7eb; color: #111827; }
        body { font: 10.5pt/1.45 "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }

        .toolbar { position: sticky; top: 0; z-index: 10; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; justify-content: center;
            padding: 10px 12px; background: #111827; color: #f9fafb; font-size: 14px; }
        .toolbar button, .toolbar a { border: 0; border-radius: 8px; padding: 9px 16px; font: 600 14px/1 inherit; cursor: pointer; text-decoration: none; }
        .toolbar .primary { background: #2563eb; color: #fff; }
        .toolbar .secondary { background: #374151; color: #f9fafb; }
        .toolbar .hint { width: 100%; text-align: center; font-size: 12px; color: #d1d5db; }

        /* On screen, a sheet of A4 paper; a narrow screen shows it shrunk to
           fit (zoom, set below) so the preview is the page that prints. */
        .sheet { width: 210mm; margin: 16px auto; padding: 12mm; background: #fff; box-shadow: 0 2px 12px rgba(0, 0, 0, .15); }

        .head { width: 100%; border-collapse: collapse; border-bottom: 2.5px solid #1d4ed8; margin-bottom: 14px; }
        .head td { vertical-align: middle; padding: 0 0 10px; }
        .brand img { width: 46px; height: 46px; vertical-align: middle; margin-right: 10px; }
        .brand .name { display: inline-block; vertical-align: middle; }
        .brand strong { display: block; font-size: 15pt; color: #1d4ed8; }
        .brand span { font-size: 9pt; color: #4b5563; }
        .doc { text-align: right; }
        .doc strong { display: block; font-size: 15pt; }
        .doc span { display: block; font-size: 9pt; color: #4b5563; }

        h2 { font-size: 11.5pt; margin: 18px 0 6px; padding-bottom: 3px; border-bottom: 1px solid #d1d5db; color: #1e3a8a; }
        p.note { margin: 4px 0 0; font-size: 8.5pt; color: #6b7280; }
        .filters { margin: 0 0 10px; font-size: 9pt; color: #374151; }

        table.kpis { width: 100%; border-collapse: separate; border-spacing: 6px; margin: 0 -6px; }
        table.kpis td { width: 33.33%; border: 1px solid #d1d5db; border-radius: 6px; padding: 8px 10px; vertical-align: top; }
        table.kpis.four td { width: 25%; }
        .kpi-label { font-size: 8.5pt; color: #4b5563; }
        .kpi-value { font-size: 15pt; font-weight: 700; margin: 2px 0; }
        .kpi-note { font-size: 8pt; color: #6b7280; }
        .up { color: #047857; } .down { color: #b91c1c; }

        table.data { width: 100%; border-collapse: collapse; font-size: 9pt; }
        table.data th { background: #eff6ff; color: #1e3a8a; text-align: left; font-weight: 600; padding: 5px 6px; border-bottom: 1.5px solid #93c5fd; }
        table.data td { padding: 4.5px 6px; border-bottom: 1px solid #e5e7eb; vertical-align: top; }
        table.data tr:nth-child(even) td { background: #f9fafb; }
        table.data .num { text-align: right; white-space: nowrap; }
        table.data tfoot td { font-weight: 700; border-top: 1.5px solid #9ca3af; border-bottom: 0; background: #fff; }
        /* Column headings repeat on every page; the total prints once, at the end. */
        table.data thead { display: table-header-group; }
        table.data tfoot { display: table-row-group; }
        .new-page { page-break-before: always; break-before: page; }
        table.data tr { page-break-inside: avoid; break-inside: avoid; }

        .bar { height: 9px; background: #e5e7eb; border-radius: 5px; overflow: hidden; min-width: 60px; }
        .bar i { display: block; height: 100%; background: #2563eb; border-radius: 5px; }
        .bar.green i { background: #059669; }

        .keep { page-break-inside: avoid; break-inside: avoid; }
        table.sign { width: 100%; margin-top: 34px; border-collapse: collapse; font-size: 9pt; }
        table.sign td { width: 50%; padding: 0 16px 0 0; }
        table.sign .line { border-top: 1px solid #111827; padding-top: 3px; margin-top: 28px; }
        .foot { margin-top: 16px; font-size: 8pt; color: #9ca3af; text-align: center; }

        @media print {
            html, body { background: #fff; }
            .toolbar { display: none !important; }
            .sheet { width: auto; margin: 0; padding: 0; box-shadow: none; zoom: 1 !important; }
            body { font-size: 10pt; }
        }
    </style>
</head>
<body>
    <div class="toolbar">
        <button type="button" class="primary" id="print-now">Print / Save as PDF</button>
        <a class="secondary" href="{{ $backUrl }}">Back to Reports</a>
        <span class="hint">To get a PDF file, choose “Save as PDF” as the printer.</span>
    </div>

    <main class="sheet">
        <table class="head">
            <tr>
                <td class="brand">
                    <img src="/images/mv-oxygen-logo.png" alt="">
                    <span class="name">
                        <strong>MV Oxygen Trading</strong>
                        <span>General Tinio, Nueva Ecija</span>
                    </span>
                </td>
                <td class="doc">
                    <strong>{{ $title }}</strong>
                    <span>{{ $periodLabel }}@if ($periodLabel !== $rangeLabel) ({{ $rangeLabel }})@endif</span>
                    <span>Generated {{ $generatedAt }} by {{ $generatedBy }}</span>
                </td>
            </tr>
        </table>

        @if ($isRental)
            @php
                $f = $report['filters'];
                $statusLabels = collect($report['options']['statuses'])->pluck('label', 'value');
                $applied = array_filter([
                    $f['status'] !== '' ? 'Status: ' . ($statusLabels[$f['status']] ?? $f['status']) : null,
                    $f['tank_type'] !== '' ? 'Tank type: ' . $f['tank_type'] : null,
                    $f['customer'] !== '' ? 'Customer: “' . $f['customer'] . '”' : null,
                ]);
                $k = $report['kpis'];
                $change = function ($c) {
                    if ($c === null) return '';
                    $cls = $c > 0 ? 'up' : ($c < 0 ? 'down' : '');
                    return '<span class="' . $cls . '">' . ($c > 0 ? '▲ ' : ($c < 0 ? '▼ ' : '')) . abs($c) . '% vs previous</span>';
                };
                $cards = [
                    ['Rentals This Period', $int($k['rentals']['value']), 'released in the date range', $k['rentals']['change']],
                    ['Active Rentals', $int($k['active']['value']), 'tanks out right now', null],
                    ['Overdue Rentals', $int($k['overdue']['value']), 'past the end date', null],
                    ['Rental Sales', $peso($k['sales']['value']), 'collected in the period', $k['sales']['change']],
                    ['Average Rental Value', $peso($k['average']['value']), 'rental charge ÷ rentals', $k['average']['change']],
                    ['Outstanding Rental Balance', $peso($k['outstanding']['value']), 'charged but not yet paid', $k['outstanding']['change']],
                ];
                $series = $report['series'];
                $maxRentals = max(1, ...array_map(fn ($p) => $p['rentals'], $series ?: [['rentals' => 0]]));
                $maxSales = max(1, ...array_map(fn ($p) => $p['sales'], $series ?: [['sales' => 0]]));
                $statusTotal = array_sum(array_column($report['statusSplit'], 'count'));
                $chargeTotal = array_sum(array_map(fn ($r) => (float) ($r['charge'] ?? 0), $rows));
                $paidTotal = array_sum(array_column($rows, 'paid'));
            @endphp

            @if ($applied)
                <p class="filters"><strong>Filters:</strong> {{ implode(' · ', $applied) }}</p>
            @endif

            <h2>Summary</h2>
            <table class="kpis">
                @foreach (array_chunk($cards, 3) as $line)
                    <tr>
                        @foreach ($line as [$label, $value, $note, $c])
                            <td>
                                <div class="kpi-label">{{ $label }}</div>
                                <div class="kpi-value">{{ $value }}</div>
                                <div class="kpi-note">{{ $note }} {!! $change($c) !!}</div>
                            </td>
                        @endforeach
                    </tr>
                @endforeach
            </table>

            <div class="keep">
                <h2>Rental Activity by Period</h2>
                <table class="data">
                    <thead><tr><th style="width:22%">Period</th><th class="num" style="width:10%">Rentals</th><th></th><th class="num" style="width:18%">Rental Sales</th><th style="width:22%"></th></tr></thead>
                    <tbody>
                        @foreach ($series as $p)
                            <tr>
                                <td>{{ $p['label'] }}</td>
                                <td class="num">{{ $int($p['rentals']) }}</td>
                                <td><div class="bar"><i style="width: {{ $pct($p['rentals'], $maxRentals) }}%"></i></div></td>
                                <td class="num">{{ $peso($p['sales']) }}</td>
                                <td><div class="bar green"><i style="width: {{ $pct($p['sales'], $maxSales) }}%"></i></div></td>
                            </tr>
                        @endforeach
                    </tbody>
                    <tfoot><tr><td>Total</td><td class="num">{{ $int(array_sum(array_column($series, 'rentals'))) }}</td><td></td><td class="num">{{ $peso(array_sum(array_column($series, 'sales'))) }}</td><td></td></tr></tfoot>
                </table>
            </div>

            <table style="width:100%; border-collapse:collapse"><tr>
                <td style="width:50%; vertical-align:top; padding-right:10px" class="keep">
                    <h2>Rental Status</h2>
                    @if ($report['statusSplit'])
                        <table class="data">
                            <thead><tr><th>Status</th><th class="num">Rentals</th><th style="width:40%">Share</th></tr></thead>
                            <tbody>
                                @foreach ($report['statusSplit'] as $s)
                                    <tr>
                                        <td>{{ $s['label'] }}</td>
                                        <td class="num">{{ $s['count'] }} ({{ $pct($s['count'], $statusTotal) }}%)</td>
                                        <td><div class="bar"><i style="width: {{ $pct($s['count'], $statusTotal) }}%"></i></div></td>
                                    </tr>
                                @endforeach
                            </tbody>
                        </table>
                    @else
                        <p class="note">No rentals in this period.</p>
                    @endif
                </td>
                <td style="width:50%; vertical-align:top; padding-left:10px" class="keep">
                    <h2>Tank Utilization (now)</h2>
                    @if ($report['utilization'])
                        <table class="data">
                            <thead><tr><th>Tank Type</th><th class="num">Out / Fleet</th><th style="width:34%">Used</th></tr></thead>
                            <tbody>
                                @foreach ($report['utilization'] as $u)
                                    <tr>
                                        <td>{{ $u['tank_type'] }}</td>
                                        <td class="num">{{ $u['out'] }} / {{ $u['fleet'] }} ({{ $u['percent'] }}%)</td>
                                        <td><div class="bar green"><i style="width: {{ $u['percent'] }}%"></i></div></td>
                                    </tr>
                                @endforeach
                            </tbody>
                        </table>
                    @else
                        <p class="note">No cylinders in the fleet.</p>
                    @endif
                </td>
            </tr></table>

            <div class="keep">
                <h2>Payments and Deposits</h2>
                <table class="kpis four">
                    <tr>
                        <td><div class="kpi-label">{{ $report['depositsAreRefundable'] ? 'Paid on online rentals' : 'Collected on online rentals' }}</div><div class="kpi-value">{{ $peso($report['deposits']['collected']) }}</div></td>
                        @if ($report['depositsAreRefundable'])
                            <td><div class="kpi-label">Security deposits held</div><div class="kpi-value">{{ $peso($report['deposits']['held']) }}</div></td>
                        @endif
                        <td><div class="kpi-label">Balance still owed</div><div class="kpi-value">{{ $peso($report['deposits']['owed']) }}</div></td>
                        <td><div class="kpi-label">Rentals settled</div><div class="kpi-value">{{ $report['deposits']['fullyPaid'] }}</div><div class="kpi-note">{{ $report['deposits']['notFullyPaid'] }} with a balance</div></td>
                    </tr>
                </table>
                <p class="note">
                    {{ $report['depositsAreRefundable']
                        ? 'Deposits are refundable, so the minimum deposit on each rental is held, not counted as Rental Sales.'
                        : 'The deposit taken before release is the first payment toward the rental charge, so it is part of Rental Sales.' }}
                </p>
            </div>

            <h2 class="{{ count($rows) > 0 ? 'new-page' : '' }}">Rental Details ({{ count($rows) }})</h2>
            @if ($rows)
                <table class="data">
                    <thead>
                        <tr><th>Rental No.</th><th>Date</th><th>Customer</th><th>Tank Type</th><th>Tank ID</th><th>Status</th><th class="num">Charge</th><th class="num">Paid</th></tr>
                    </thead>
                    <tbody>
                        @foreach ($rows as $r)
                            <tr>
                                <td style="white-space:nowrap">{{ $r['number'] }}</td>
                                <td style="white-space:nowrap">{{ $r['date'] }}</td>
                                <td>{{ $r['customer'] }}</td>
                                <td>{{ $r['tank_type'] }}</td>
                                <td>{{ $r['tank_ids'] ?? '—' }}</td>
                                <td>{{ $r['status_label'] }}</td>
                                <td class="num">{{ $r['charge'] === null ? 'Not set' : $peso($r['charge']) }}</td>
                                <td class="num">{{ $peso($r['paid']) }}</td>
                            </tr>
                        @endforeach
                    </tbody>
                    <tfoot><tr><td colspan="6">Total</td><td class="num">{{ $peso($chargeTotal) }}</td><td class="num">{{ $peso($paidTotal) }}</td></tr></tfoot>
                </table>
            @else
                <p class="note">No rentals match these filters.</p>
            @endif
        @else
            @php
                $kpis = $slideData['kpis'] ?? [];
                $seriesRows = $slideData['series'] ?? [];
                $seriesKeys = $seriesRows ? array_values(array_filter(array_keys($seriesRows[0]), fn ($k) => $k !== 'label')) : [];
                $moneySlide = in_array($slide, ['payments', 'outstanding', 'purchases'], true);
            @endphp

            <h2>Summary</h2>
            <table class="kpis four">
                @foreach (array_chunk($kpis, 4) as $kpiRow)
                <tr>
                    @foreach ($kpiRow as $kpi)
                        <td>
                            <div class="kpi-label">{{ $kpi['label'] }}</div>
                            <div class="kpi-value">{{ ! empty($kpi['money']) ? $peso($kpi['value']) : $int($kpi['value']) }}</div>
                            <div class="kpi-note">{{ $kpi['note'] ?? '' }}</div>
                        </td>
                    @endforeach
                </tr>
                @endforeach
            </table>

            @if ($seriesRows)
                <div class="keep">
                    <h2>By Period</h2>
                    <table class="data">
                        <thead><tr><th>Period</th>@foreach ($seriesKeys as $key)<th class="num">{{ ucwords(str_replace('_', ' ', $key)) }}</th>@endforeach</tr></thead>
                        <tbody>
                            @foreach ($seriesRows as $p)
                                <tr><td>{{ $p['label'] }}</td>@foreach ($seriesKeys as $key)<td class="num">{{ $moneySlide ? $peso($p[$key]) : $int($p[$key]) }}</td>@endforeach</tr>
                            @endforeach
                        </tbody>
                    </table>
                </div>
            @endif

            <h2>Details ({{ count($tableRows) }})</h2>
            @if ($tableRows)
                <table class="data">
                    <thead><tr>@foreach ($tableHead as $h)<th>{{ $h }}</th>@endforeach</tr></thead>
                    <tbody>
                        @foreach ($tableRows as $line)
                            <tr>@foreach ($line as $cell)<td class="{{ is_numeric($cell) ? 'num' : '' }}">{{ is_numeric($cell) && str_contains((string) $cell, '.') ? $peso($cell) : $cell }}</td>@endforeach</tr>
                        @endforeach
                    </tbody>
                </table>
            @else
                <p class="note">Nothing to show for this period.</p>
            @endif
        @endif

        <table class="sign keep">
            <tr>
                <td><div class="line">Prepared by: {{ $generatedBy }}</div></td>
                <td><div class="line">Checked / Approved by</div></td>
            </tr>
        </table>
        <p class="foot">MV Oxygen Trading · {{ $title }} · {{ $periodLabel }} · Generated {{ $generatedAt }}</p>
    </main>

    <script nonce="{{ \Illuminate\Support\Facades\Vite::cspNonce() }}">
        document.getElementById('print-now').addEventListener('click', function () { window.print(); });

        // Shrink the paper preview to fit a phone; printing ignores it.
        (function () {
            var sheet = document.querySelector('.sheet');
            var fit = function () {
                sheet.style.zoom = '';
                var room = document.documentElement.clientWidth - 16;
                var scale = Math.min(1, room / sheet.offsetWidth);
                if (scale < 1) sheet.style.zoom = String(scale);
            };
            fit();
            window.addEventListener('resize', fit);
        })();
        @if ($autoprint)
            // Opened from Print Report / Export PDF: wait for the logo, then open the print window.
            window.addEventListener('load', function () { setTimeout(function () { window.print(); }, 300); });
        @endif
    </script>
</body>
</html>
