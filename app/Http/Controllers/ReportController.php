<?php

namespace App\Http\Controllers;

use App\Services\OtherReports;
use App\Services\RentalReport;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Reports: the Rental Reports tab and the five Other Reports slides.
 *
 * Both tabs read the same filter bar (period and date range), and every
 * number comes from a service rather than from queries written here — the
 * old version of this controller computed each report with its own date
 * window, so figures on one screen could disagree.
 */
class ReportController extends Controller
{
    public function index(Request $request, RentalReport $rental, OtherReports $other)
    {
        // Revenue and customer figures: staff only, like the CSV exports.
        abort_unless($request->user()?->isStaff(), 403);

        $filters = $rental->filters($request);

        return Inertia::render('reports/index', [
            'activeTab' => $request->query('tab') === 'other' ? 'other' : 'rental',
            'rentalReport' => $rental->build($filters),
            'otherReports' => $other->build($filters, (string) $request->query('slide', 'inventory')),
        ]);
    }

    /**
     * Export CSV for Rental Reports: every row for the filters, not just the
     * page on screen.
     */
    public function rentalsCsv(Request $request, RentalReport $report): StreamedResponse
    {
        // Customer names and money: staff only. The routes have no role
        // middleware, so this checks for itself.
        abort_unless($request->user()?->isStaff(), 403);

        $filters = $report->filters($request);
        $rows = $report->rows(CarbonImmutable::parse($filters['from']), CarbonImmutable::parse($filters['to']), $filters);

        $lines = [['Rental No.', 'Date', 'Customer', 'Tank Type', 'Tank ID', 'Rental Period', 'Status', 'Rental Charge', 'Amount Paid']];
        foreach ($rows as $row) {
            $r = $report->present($row);
            $lines[] = [
                $r['number'], $r['date'], $r['customer'], $r['tank_type'], $r['tank_ids'], $r['period'],
                $r['status_label'],
                $r['charge'] === null ? 'Charge not set' : number_format($r['charge'], 2, '.', ''),
                number_format($r['paid'], 2, '.', ''),
            ];
        }

        return $this->csv($lines, "rental-report_{$filters['from']}_to_{$filters['to']}.csv");
    }

    /** Export CSV for the Other Reports slide on screen. */
    public function otherCsv(Request $request, RentalReport $rental, OtherReports $other): StreamedResponse
    {
        abort_unless($request->user()?->isStaff(), 403);

        $filters = $rental->filters($request);
        $data = $other->build($filters, (string) $request->query('slide', 'inventory'));
        $slide = $data['slide'];

        return $this->csv($other->csv($slide, $data), "{$slide}-report_{$filters['from']}_to_{$filters['to']}.csv");
    }

    private function csv(array $lines, string $name): StreamedResponse
    {
        return response()->streamDownload(function () use ($lines) {
            $out = fopen('php://output', 'w');
            // So Excel reads the peso sign and accented names correctly.
            fwrite($out, "\xEF\xBB\xBF");
            foreach ($lines as $line) {
                fputcsv($out, $line);
            }
            fclose($out);
        }, $name, ['Content-Type' => 'text/csv; charset=UTF-8']);
    }
}
