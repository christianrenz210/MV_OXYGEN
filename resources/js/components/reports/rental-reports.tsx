import { router } from '@inertiajs/react';
import { AlertTriangle, ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

/**
 * Rental Reports — one filtered set of released rentals feeds every number
 * here, so the KPI total, the chart total and the table's record count agree.
 *
 * Every filter lives in the address bar: a report can be bookmarked, and the
 * browser's back button undoes a filter change.
 */

type Range = 'daily' | 'weekly' | 'monthly' | 'custom';

export interface RentalReportFilters {
    range: Range;
    from: string;
    to: string;
    status: string;
    tank_type: string;
    customer: string;
    compare: boolean;
    page: number;
}

interface Kpi {
    value: number;
    change: number | null;
}

interface RentalRow {
    key: string;
    number: string;
    date: string;
    customer: string;
    tank_type: string | null;
    tank_ids: string | null;
    period: string | null;
    status: string;
    status_label: string;
    charge: number | null;
    paid: number;
    link: string | null;
}

export interface RentalReportData {
    filters: RentalReportFilters;
    periodLabel: string;
    rangeLabel: string;
    kpis: Record<'rentals' | 'active' | 'overdue' | 'sales' | 'average' | 'outstanding', Kpi>;
    series: { label: string; rentals: number; sales: number; previousRentals?: number; previousSales?: number }[];
    statusSplit: { status: string; label: string; count: number }[];
    utilization: { tank_type: string; out: number; fleet: number; percent: number }[];
    deposits: { collected: number; held: number; owed: number; fullyPaid: number; notFullyPaid: number };
    table: { rows: RentalRow[]; total: number; page: number; perPage: number; lastPage: number; from: number; to: number };
    chargeNotSet: string[];
    previousWindow: [string, string];
    nextWindow: [string, string];
    options: { statuses: { value: string; label: string }[]; tankTypes: string[] };
    depositsAreRefundable: boolean;
    generatedAt: string;
}

const peso = (n: number) => '₱' + n.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pesoShort = (n: number) => '₱' + n.toLocaleString('en-PH', { maximumFractionDigits: 0 });

const STATUS_COLOURS: Record<string, string> = {
    returned: '#2F6FB0',
    active: '#16A34A',
    overdue: '#DC2626',
    in_transit: '#F59E0B',
    walk_in: '#7C3AED',
};

const STATUS_BADGE: Record<string, string> = {
    returned: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300',
    active: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300',
    overdue: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
    in_transit: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
    walk_in: 'bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300',
};

/** The query string for a set of filters: only what differs from the defaults. */
export function reportQuery(f: Partial<RentalReportFilters>): Record<string, string | number> {
    const q: Record<string, string | number> = {};
    if (f.range && f.range !== 'monthly') q.range = f.range;
    if (f.from) q.from = f.from;
    if (f.range === 'custom' && f.to) q.to = f.to;
    if (f.status) q.status = f.status;
    if (f.tank_type) q.tank_type = f.tank_type;
    if (f.customer) q.customer = f.customer;
    if (f.compare) q.vs_previous = 1;
    if (f.page && f.page > 1) q.page = f.page;
    return q;
}

const inputClass =
    'h-9 rounded-lg border border-gray-300 bg-white px-2 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100';

function Change({ value }: { value: number | null }) {
    if (value === null) return null;
    const up = value >= 0;
    return (
        <p className={`mt-1 text-xs font-medium ${up ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
            {up ? '▲' : '▼'} {Math.abs(value)}% vs previous period
        </p>
    );
}

export function RentalReports({ report }: { report: RentalReportData }) {
    const f = report.filters;
    const [customer, setCustomer] = useState(f.customer);
    useEffect(() => setCustomer(f.customer), [f.customer]);

    const go = (changes: Partial<RentalReportFilters>) => {
        const next = { ...f, page: 1, ...changes };
        router.get('/reports', reportQuery(next), { preserveScroll: true, preserveState: true });
    };

    const setRange = (range: Range) => {
        const today = new Date().toISOString().slice(0, 10);
        go(range === 'custom' ? { range, from: f.from, to: f.to } : { range, from: today, to: undefined });
    };

    const last30 = () => {
        const to = new Date();
        const from = new Date(to.getTime() - 29 * 86_400_000);
        go({ range: 'custom', from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) });
    };

    const shift = (window: [string, string]) => go({ from: window[0], to: window[1] });

    const reset = () => router.get('/reports', {}, { preserveScroll: true });

    const kpiCards: { key: keyof RentalReportData['kpis']; title: string; money?: boolean; note: string }[] = [
        { key: 'rentals', title: 'Rentals This Period', note: 'released in the date range' },
        { key: 'active', title: 'Active Rentals', note: 'tanks out right now' },
        { key: 'overdue', title: 'Overdue Rentals', note: 'past the end date' },
        { key: 'sales', title: 'Rental Sales', money: true, note: 'collected in the period' },
        { key: 'average', title: 'Average Rental Value', money: true, note: 'rental charge ÷ rentals' },
        { key: 'outstanding', title: 'Outstanding Rental Balance', money: true, note: 'charged but not yet paid' },
    ];

    const periodButtons: { value: Range; label: string }[] = [
        { value: 'daily', label: 'Daily' },
        { value: 'weekly', label: 'Weekly' },
        { value: 'monthly', label: 'Monthly' },
        { value: 'custom', label: 'Custom' },
    ];

    const card = 'rounded-xl bg-white p-5 shadow dark:bg-gray-800';
    const hasRows = report.table.total > 0;

    return (
        <div className="space-y-6">
            {/* Filters */}
            <div className={`${card} no-print`}>
                <div className="flex flex-wrap gap-4">
                    <div>
                        <p className="mb-1 text-xs font-medium text-gray-500 dark:text-gray-400">Report Period</p>
                        <div className="inline-flex overflow-hidden rounded-lg border border-gray-300 dark:border-gray-600">
                            {periodButtons.map((p) => (
                                <button
                                    key={p.value}
                                    type="button"
                                    onClick={() => setRange(p.value)}
                                    className={`px-3 py-1.5 text-sm font-medium ${f.range === p.value ? 'bg-blue-600 text-white' : 'bg-white text-gray-700 hover:bg-gray-50 dark:bg-gray-900 dark:text-gray-300'}`}
                                >
                                    {p.label}
                                </button>
                            ))}
                        </div>
                    </div>
                    <div>
                        <p className="mb-1 text-xs font-medium text-gray-500 dark:text-gray-400">Date Range</p>
                        <div className="flex items-center gap-1">
                            <input type="date" value={f.from} onChange={(e) => e.target.value && go({ range: 'custom', from: e.target.value, to: f.to })} className={inputClass} aria-label="From" />
                            <span className="text-gray-400">to</span>
                            <input type="date" value={f.to} onChange={(e) => e.target.value && go({ range: 'custom', from: f.from, to: e.target.value })} className={inputClass} aria-label="To" />
                        </div>
                        <button type="button" onClick={last30} className="mt-1 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400">
                            Last 30 Days
                        </button>
                    </div>
                    <div className="min-w-[10rem] flex-1">
                        <p className="mb-1 text-xs font-medium text-gray-500 dark:text-gray-400">Rental Status</p>
                        <select value={f.status} onChange={(e) => go({ status: e.target.value })} className={`${inputClass} w-full`}>
                            <option value="">All Statuses</option>
                            {report.options.statuses.map((s) => (
                                <option key={s.value} value={s.value}>{s.label}</option>
                            ))}
                        </select>
                    </div>
                    <div className="min-w-[10rem] flex-1">
                        <p className="mb-1 text-xs font-medium text-gray-500 dark:text-gray-400">Tank Type</p>
                        <select value={f.tank_type} onChange={(e) => go({ tank_type: e.target.value })} className={`${inputClass} w-full`}>
                            <option value="">All Tank Types</option>
                            {report.options.tankTypes.map((t) => (
                                <option key={t} value={t}>{t}</option>
                            ))}
                        </select>
                    </div>
                    <div className="min-w-[12rem] flex-1">
                        <p className="mb-1 text-xs font-medium text-gray-500 dark:text-gray-400">Customer</p>
                        <input
                            type="search"
                            value={customer}
                            placeholder="Search customer…"
                            onChange={(e) => setCustomer(e.target.value)}
                            onKeyDown={(e) => e.key === 'Enter' && go({ customer })}
                            onBlur={() => customer !== f.customer && go({ customer })}
                            className={`${inputClass} w-full`}
                        />
                    </div>
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-3 dark:border-gray-700">
                    <label className="flex cursor-pointer items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
                        <input type="checkbox" checked={f.compare} onChange={(e) => go({ compare: e.target.checked })} className="h-4 w-4 rounded border-gray-300" />
                        Compare with previous period
                    </label>
                    <button type="button" onClick={reset} className="inline-flex items-center gap-1 text-sm font-medium text-blue-600 hover:underline dark:text-blue-400">
                        <RotateCcw className="h-4 w-4" /> Reset Filters
                    </button>
                </div>
            </div>

            <div className="print-only mb-2 text-sm text-gray-600">
                Rental Report · {report.rangeLabel} · Generated {report.generatedAt}
            </div>

            {/* KPI cards */}
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 2xl:grid-cols-6">
                {kpiCards.map((k) => (
                    <div key={k.key} className={card}>
                        <p className="text-xs font-medium text-gray-500 dark:text-gray-400">{k.title}</p>
                        <p className="mt-1 text-2xl font-bold text-gray-800 dark:text-gray-100">
                            {k.money ? pesoShort(report.kpis[k.key].value) : report.kpis[k.key].value}
                        </p>
                        <p className="text-xs text-gray-400">{k.note}</p>
                        <Change value={report.kpis[k.key].change} />
                    </div>
                ))}
            </div>

            {report.chargeNotSet.length > 0 && (
                <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-200">
                    <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
                    <p>
                        <span className="font-semibold">Rental charge not set</span> on {report.chargeNotSet.join(', ')}. These were shown as ₱0.00 before;
                        they are left out of the average and the outstanding balance until a charge is recorded.
                    </p>
                </div>
            )}

            {/* Period navigation */}
            <div className="no-print flex items-center justify-between">
                <button type="button" onClick={() => shift(report.previousWindow)} className="inline-flex items-center gap-1 text-sm font-medium text-blue-600 hover:underline dark:text-blue-400">
                    <ChevronLeft className="h-4 w-4" /> Previous Period
                </button>
                <span className="text-sm font-semibold text-gray-700 dark:text-gray-300">{report.rangeLabel}</span>
                <button type="button" onClick={() => shift(report.nextWindow)} className="inline-flex items-center gap-1 text-sm font-medium text-blue-600 hover:underline dark:text-blue-400">
                    Next Period <ChevronRight className="h-4 w-4" />
                </button>
            </div>

            {/* Time charts */}
            <div className="grid gap-6 lg:grid-cols-2">
                <div className={card}>
                    <h3 className="mb-3 font-semibold text-gray-800 dark:text-gray-100">Rental Transactions – {report.periodLabel}</h3>
                    <ResponsiveContainer width="100%" height={260}>
                        <BarChart data={report.series}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} />
                            <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                            <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                            <Tooltip />
                            {f.compare && <Legend />}
                            {f.compare && <Bar dataKey="previousRentals" name="Previous period" fill="#CBD5E1" isAnimationActive={false} />}
                            <Bar dataKey="rentals" name="Rentals" fill="#2F6FB0" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                        </BarChart>
                    </ResponsiveContainer>
                </div>
                <div className={card}>
                    <h3 className="mb-3 font-semibold text-gray-800 dark:text-gray-100">Rental Sales – {report.periodLabel}</h3>
                    <ResponsiveContainer width="100%" height={260}>
                        <LineChart data={report.series}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} />
                            <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                            <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => pesoShort(Number(v))} />
                            <Tooltip formatter={(v) => peso(Number(v))} />
                            {f.compare && <Legend />}
                            {f.compare && <Line type="linear" dataKey="previousSales" name="Previous period" stroke="#CBD5E1" strokeWidth={2} dot={false} isAnimationActive={false} />}
                            <Line type="linear" dataKey="sales" name="Rental Sales" stroke="#2F6FB0" strokeWidth={3} isAnimationActive={false} />
                        </LineChart>
                    </ResponsiveContainer>
                </div>
            </div>

            {/* Status + utilization */}
            <div className="grid gap-6 lg:grid-cols-2">
                {/* A column, so the chart can fill the height the Tank Utilization card beside it sets. */}
                <div className={`${card} flex flex-col`}>
                    <h3 className="mb-3 font-semibold text-gray-800 dark:text-gray-100">Rental Status Distribution</h3>
                    {report.statusSplit.length === 0 ? (
                        <p className="py-10 text-center text-sm text-gray-500">No rentals in this period.</p>
                    ) : (
                        // The pie and its legend sit in the middle of the card, across and down.
                        <div className="flex flex-1 flex-col items-center justify-center gap-6 py-2 sm:flex-row sm:gap-12">
                            <ResponsiveContainer width={260} height={260}>
                                <PieChart>
                                    <Pie data={report.statusSplit} dataKey="count" nameKey="label" innerRadius={72} outerRadius={120} isAnimationActive={false}>
                                        {report.statusSplit.map((s) => (
                                            <Cell key={s.status} fill={STATUS_COLOURS[s.status] ?? '#94A3B8'} />
                                        ))}
                                    </Pie>
                                    <Tooltip />
                                </PieChart>
                            </ResponsiveContainer>
                            <ul className="space-y-2 text-base">
                                {report.statusSplit.map((s) => (
                                    <li key={s.status} className="flex items-center gap-2.5 text-gray-700 dark:text-gray-300">
                                        <span className="h-3.5 w-3.5 rounded-sm" style={{ background: STATUS_COLOURS[s.status] }} />
                                        {s.label}: {s.count} ({Math.round((s.count / report.table.total) * 1000) / 10}%)
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                </div>
                <div className={card}>
                    <h3 className="mb-1 font-semibold text-gray-800 dark:text-gray-100">Tank Utilization</h3>
                    <p className="mb-3 text-xs text-gray-400">Cylinders out on rental ÷ fleet, right now</p>
                    {report.utilization.length === 0 ? (
                        <p className="py-10 text-center text-sm text-gray-500">No cylinders registered.</p>
                    ) : (
                        <ul className="space-y-3">
                            {report.utilization.map((u) => (
                                <li key={u.tank_type}>
                                    <div className="mb-1 flex justify-between text-sm text-gray-700 dark:text-gray-300">
                                        <span>{u.tank_type}</span>
                                        <span className="text-gray-500">
                                            {u.out}/{u.fleet} · {u.percent}%
                                        </span>
                                    </div>
                                    <div className="h-2 rounded-full bg-gray-100 dark:bg-gray-700">
                                        <div className="h-2 rounded-full bg-green-600" style={{ width: `${u.percent}%` }} />
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            </div>

            {/* Table */}
            <div className={card}>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-semibold text-gray-800 dark:text-gray-100">Rental Transactions ({report.rangeLabel})</h3>
                    {hasRows && (
                        <p className="text-sm text-gray-500">
                            Showing {report.table.from}–{report.table.to} of {report.table.total} record{report.table.total === 1 ? '' : 's'}
                        </p>
                    )}
                </div>
                {!hasRows ? (
                    <p className="py-12 text-center text-gray-500">No rentals match these filters. Try another period or Reset Filters.</p>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-max text-sm">
                            <thead>
                                <tr className="border-b text-left text-xs uppercase tracking-wide text-gray-500 dark:border-gray-700">
                                    {['Rental No.', 'Date', 'Customer', 'Tank Type', 'Tank ID', 'Rental Period', 'Status', 'Rental Charge', 'Amount Paid', ''].map((h) => (
                                        <th key={h} className={`px-3 py-2 ${h === 'Rental Charge' || h === 'Amount Paid' ? 'text-right' : ''}`}>{h}</th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {report.table.rows.map((r) => (
                                    <tr key={r.key} className="border-b last:border-0 dark:border-gray-700">
                                        <td className="px-3 py-2 font-medium text-gray-800 dark:text-gray-100">{r.number}</td>
                                        <td className="px-3 py-2 text-gray-600 dark:text-gray-300">{r.date}</td>
                                        <td className="px-3 py-2 text-gray-800 dark:text-gray-100">{r.customer}</td>
                                        <td className="px-3 py-2 text-gray-600 dark:text-gray-300">{r.tank_type ?? '—'}</td>
                                        <td className="px-3 py-2 font-mono text-xs text-gray-600 dark:text-gray-300">{r.tank_ids ?? '—'}</td>
                                        <td className="px-3 py-2 text-gray-600 dark:text-gray-300">{r.period ?? '—'}</td>
                                        <td className="px-3 py-2">
                                            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_BADGE[r.status] ?? ''}`}>{r.status_label}</span>
                                        </td>
                                        <td className="px-3 py-2 text-right">
                                            {r.charge === null ? <span className="text-xs font-medium text-amber-600">Charge not set</span> : peso(r.charge)}
                                        </td>
                                        <td className="px-3 py-2 text-right">{peso(r.paid)}</td>
                                        <td className="no-print px-3 py-2 text-right">
                                            {r.link && (
                                                <a href={r.link} className="font-medium text-blue-600 hover:underline dark:text-blue-400">View</a>
                                            )}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
                {/* Always shown with rows: Previous / Next simply stay disabled on a single page. */}
                {hasRows && (
                    <div className="no-print mt-4 flex items-center justify-end gap-2">
                        <button type="button" disabled={report.table.page <= 1} onClick={() => go({ page: report.table.page - 1 })} className="rounded-lg border px-3 py-1 text-sm disabled:opacity-40 dark:border-gray-600">
                            ‹ Previous
                        </button>
                        <span className="text-sm text-gray-600 dark:text-gray-300">
                            Page {report.table.page} of {report.table.lastPage}
                        </span>
                        <button type="button" disabled={report.table.page >= report.table.lastPage} onClick={() => go({ page: report.table.page + 1 })} className="rounded-lg border px-3 py-1 text-sm disabled:opacity-40 dark:border-gray-600">
                            Next ›
                        </button>
                    </div>
                )}
            </div>

            {/* Deposit summary */}
            <div className={card}>
                <h3 className="mb-1 font-semibold text-gray-800 dark:text-gray-100">Deposit Summary</h3>
                <p className="mb-4 text-xs text-gray-500">
                    {report.depositsAreRefundable
                        ? 'Deposits are refundable, so the minimum deposit on each rental is held, not counted as Rental Sales.'
                        : 'The deposit taken before release is the first payment toward the rental charge, so it is part of Rental Sales.'}
                </p>
                <div className="grid gap-4 sm:grid-cols-3">
                    <div>
                        <p className="text-xs text-gray-500">{report.depositsAreRefundable ? 'Paid on online rentals' : 'Collected on online rentals'}</p>
                        <p className="text-xl font-bold text-gray-800 dark:text-gray-100">{peso(report.deposits.collected)}</p>
                    </div>
                    {report.depositsAreRefundable && (
                        <div>
                            <p className="text-xs text-gray-500">Security Deposits Held</p>
                            <p className="text-xl font-bold text-gray-800 dark:text-gray-100">{peso(report.deposits.held)}</p>
                        </div>
                    )}
                    <div>
                        <p className="text-xs text-gray-500">Balance still owed</p>
                        <p className="text-xl font-bold text-gray-800 dark:text-gray-100">{peso(report.deposits.owed)}</p>
                        <p className="text-xs text-gray-400">
                            {report.deposits.fullyPaid} fully paid · {report.deposits.notFullyPaid} with a balance
                        </p>
                    </div>
                </div>
            </div>

            <p className="text-right text-xs text-gray-400">Generated {report.generatedAt}</p>
        </div>
    );
}
