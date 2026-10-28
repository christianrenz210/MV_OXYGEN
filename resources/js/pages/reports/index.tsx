import AppLayout from '@/layouts/app-layout';
import { Head, router } from '@inertiajs/react';
import { Download, FileText, Printer } from 'lucide-react';
import { OtherReports, type OtherReportsData } from '@/components/reports/other-reports';
import { RentalReports, reportQuery, type RentalReportData } from '@/components/reports/rental-reports';
import { showAlert } from '@/lib/toast';

/**
 * Reports.
 *
 * Rental Reports (the panelists' layout) opens by default; Other Reports
 * holds inventory, payments, outstanding balances, supplier purchases,
 * deliveries and refills as a carousel of slides in the same layout.
 */

interface Props {
    rentalReport: RentalReportData;
    otherReports: OtherReportsData;
    activeTab: 'rental' | 'other';
}

const toQuery = (q: Record<string, string | number>) =>
    new URLSearchParams(Object.entries(q).map(([k, v]) => [k, String(v)])).toString();

export default function Reports({ rentalReport, otherReports, activeTab }: Props) {
    const onRental = activeTab === 'rental';
    const f = rentalReport.filters;

    const periodQuery: Record<string, string> = { from: f.from };
    if (f.range !== 'monthly') periodQuery.range = f.range;
    if (f.range === 'custom') periodQuery.to = f.to;

    const csvHref = onRental
        ? '/reports/rentals.csv?' + toQuery(reportQuery(f))
        : '/reports/other.csv?' + toQuery({ ...periodQuery, slide: otherReports.slide });

    // Print Report and Export PDF open the report laid out for paper (A4 /
    // Letter) in a new tab, the same on a phone as on a computer, and open
    // the print window there; "Save as PDF" in it gives the PDF file.
    const printHref =
        '/reports/print?' +
        toQuery(onRental ? { ...reportQuery(f), autoprint: 1 } : { tab: 'other', ...periodQuery, slide: otherReports.slide, autoprint: 1 });
    const exportPdf = () => showAlert('Export PDF', 'In the print window that opens, choose "Save as PDF" as the printer.', 'info');

    const tab = (value: 'rental' | 'other', label: string) => (
        <button
            type="button"
            onClick={() => router.get('/reports', value === 'other' ? { tab: 'other', ...periodQuery } : periodQuery, { preserveScroll: true })}
            className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
                activeTab === value
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'bg-white text-gray-700 hover:bg-gray-100 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700'
            }`}
        >
            {label}
        </button>
    );

    const outline =
        'inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200';

    return (
        <AppLayout>
            <Head title={onRental ? 'Rental Reports' : 'Other Reports'} />
            <div id="report-print-area" className="min-h-screen w-full max-w-none bg-gray-50 p-4 sm:p-6 dark:bg-gray-900">
                <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div>
                        <h1 className="mb-1 text-3xl font-bold text-gray-800 dark:text-gray-100">Rental Reports</h1>
                        <p className="text-gray-600 dark:text-gray-400">Monitor rental activity, returns, tank utilization, and rental sales.</p>
                    </div>
                    <div className="no-print flex flex-wrap gap-2">
                        <a href={csvHref} className={outline}>
                            <Download className="h-4 w-4" /> Export CSV
                        </a>
                        <a href={printHref} target="_blank" rel="noopener" onClick={exportPdf} className={outline}>
                            <FileText className="h-4 w-4" /> Export PDF
                        </a>
                        <a
                            href={printHref}
                            target="_blank"
                            rel="noopener"
                            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700"
                        >
                            <Printer className="h-4 w-4" /> Print Report
                        </a>
                    </div>
                </div>

                <div className="no-print mb-6 flex gap-2">
                    {tab('rental', 'Rental Reports')}
                    {tab('other', 'Other Reports')}
                </div>

                {onRental ? (
                    <RentalReports report={rentalReport} />
                ) : (
                    <OtherReports data={otherReports} range={f.range} from={f.from} to={f.to} />
                )}
            </div>
        </AppLayout>
    );
}
