import { router } from '@inertiajs/react';
import { RotateCcw } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';

/**
 * Building blocks shared by the report slides, so every slide has the same
 * cards, panels, tables and period bar.
 */

export const peso = (n: number) => '₱' + Number(n).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const pesoShort = (n: number) => '₱' + Number(n).toLocaleString('en-PH', { maximumFractionDigits: 0 });

export type Tone = 'good' | 'bad' | 'warn' | 'info' | undefined;

export interface Kpi {
    label: string;
    value: number;
    note?: string;
    money?: boolean;
    tone?: Tone;
}

const TONE_TEXT: Record<string, string> = {
    good: 'text-emerald-600 dark:text-emerald-400',
    bad: 'text-rose-600 dark:text-rose-400',
    warn: 'text-amber-600 dark:text-amber-400',
    info: 'text-blue-600 dark:text-blue-400',
};

const TONE_BAR: Record<string, string> = {
    good: 'bg-emerald-500',
    bad: 'bg-rose-500',
    warn: 'bg-amber-500',
    info: 'bg-blue-500',
};

export function KpiRow({ kpis }: { kpis: Kpi[] }) {
    return (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {kpis.map((k) => (
                <div key={k.label} className="relative overflow-hidden rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800">
                    <span className={`absolute inset-y-0 left-0 w-1 ${TONE_BAR[k.tone ?? ''] ?? 'bg-slate-300 dark:bg-slate-600'}`} />
                    <p className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">{k.label}</p>
                    <p className={`mt-2 text-2xl font-bold ${k.tone ? TONE_TEXT[k.tone] : 'text-gray-900 dark:text-gray-100'}`}>
                        {k.money ? pesoShort(k.value) : k.value.toLocaleString('en-PH')}
                    </p>
                    {k.note && <p className="mt-1 truncate text-xs text-gray-400" title={k.note}>{k.note}</p>}
                </div>
            ))}
        </div>
    );
}

export function Panel({ title, subtitle, children, className = '' }: { title: string; subtitle?: string; children: ReactNode; className?: string }) {
    return (
        <section className={`rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800 ${className}`}>
            <h3 className="font-semibold text-gray-900 dark:text-gray-100">{title}</h3>
            {subtitle && <p className="mt-0.5 text-xs text-gray-400">{subtitle}</p>}
            <div className="mt-4">{children}</div>
        </section>
    );
}

export function Empty({ children }: { children: ReactNode }) {
    return <p className="py-10 text-center text-sm text-gray-500 dark:text-gray-400">{children}</p>;
}

export interface Column<T> {
    label: string;
    cell: (row: T) => ReactNode;
    align?: 'right';
}

/** A table with its record count and 25-per-page paging. */
export function PagedTable<T>({ title, rows, columns, empty, noun, rowKey }: {
    title: string;
    rows: T[];
    columns: Column<T>[];
    empty: string;
    noun: [string, string];
    rowKey: (row: T, index: number) => string;
}) {
    const perPage = 25;
    const [page, setPage] = useState(1);
    useEffect(() => setPage(1), [rows]);

    const last = Math.max(1, Math.ceil(rows.length / perPage));
    const shown = useMemo(() => rows.slice((page - 1) * perPage, page * perPage), [rows, page]);
    const from = rows.length === 0 ? 0 : (page - 1) * perPage + 1;

    return (
        <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold text-gray-900 dark:text-gray-100">{title}</h3>
                <p className="text-sm text-gray-500">
                    {rows.length === 0
                        ? `0 ${noun[1]}`
                        : `Showing ${from}–${from + shown.length - 1} of ${rows.length} ${rows.length === 1 ? noun[0] : noun[1]}`}
                </p>
            </div>
            {rows.length === 0 ? (
                <Empty>{empty}</Empty>
            ) : (
                <div className="overflow-x-auto">
                    <table className="w-full min-w-max text-sm">
                        <thead>
                            <tr className="border-b border-gray-100 text-left text-xs uppercase tracking-wide text-gray-500 dark:border-gray-700">
                                {columns.map((c) => (
                                    <th key={c.label} className={`px-3 py-2 font-medium ${c.align === 'right' ? 'text-right' : ''}`}>{c.label}</th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {shown.map((row, i) => (
                                <tr key={rowKey(row, i)} className="border-b border-gray-50 last:border-0 hover:bg-gray-50/60 dark:border-gray-700/50 dark:hover:bg-gray-700/30">
                                    {columns.map((c) => (
                                        <td key={c.label} className={`px-3 py-2.5 text-gray-700 dark:text-gray-200 ${c.align === 'right' ? 'text-right tabular-nums' : ''}`}>{c.cell(row)}</td>
                                    ))}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
            {last > 1 && (
                <div className="no-print mt-4 flex items-center justify-end gap-2 text-sm">
                    <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className="rounded-lg border px-3 py-1 disabled:opacity-40 dark:border-gray-600">‹ Previous</button>
                    <span className="text-gray-600 dark:text-gray-300">Page {page} of {last}</span>
                    <button type="button" disabled={page >= last} onClick={() => setPage(page + 1)} className="rounded-lg border px-3 py-1 disabled:opacity-40 dark:border-gray-600">Next ›</button>
                </div>
            )}
        </section>
    );
}

export function Badge({ children, tone }: { children: ReactNode; tone?: Tone }) {
    const styles: Record<string, string> = {
        good: 'bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300 dark:ring-emerald-800',
        bad: 'bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-900/30 dark:text-rose-300 dark:ring-rose-800',
        warn: 'bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:ring-amber-800',
        info: 'bg-blue-50 text-blue-700 ring-blue-200 dark:bg-blue-900/30 dark:text-blue-300 dark:ring-blue-800',
    };
    return (
        <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${styles[tone ?? ''] ?? 'bg-gray-50 text-gray-700 ring-gray-200 dark:bg-gray-700 dark:text-gray-200 dark:ring-gray-600'}`}>
            {children}
        </span>
    );
}

type Range = 'daily' | 'weekly' | 'monthly' | 'custom';

/**
 * Report Period + Date Range, for a tab that has no other filters. Changes
 * go to the address bar with the given extra query (tab, slide).
 */
export function PeriodBar({ range, from, to, extra }: { range: Range; from: string; to: string; extra: Record<string, string> }) {
    const input = 'h-9 rounded-lg border border-gray-300 bg-white px-2 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100';

    const go = (next: { range: Range; from?: string; to?: string }) => {
        const q: Record<string, string> = { ...extra };
        if (next.range !== 'monthly') q.range = next.range;
        if (next.from) q.from = next.from;
        if (next.range === 'custom' && next.to) q.to = next.to;
        router.get('/reports', q, { preserveScroll: true, preserveState: true });
    };

    const today = () => new Date().toISOString().slice(0, 10);

    return (
        <div className="no-print rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800">
            <div className="flex flex-wrap items-end gap-6">
                <div>
                    <p className="mb-1 text-xs font-medium text-gray-500 dark:text-gray-400">Report Period</p>
                    <div className="inline-flex overflow-hidden rounded-lg border border-gray-300 dark:border-gray-600">
                        {(['daily', 'weekly', 'monthly', 'custom'] as Range[]).map((r) => (
                            <button
                                key={r}
                                type="button"
                                onClick={() => go(r === 'custom' ? { range: r, from, to } : { range: r, from: today() })}
                                className={`px-3 py-1.5 text-sm font-medium capitalize ${range === r ? 'bg-blue-600 text-white' : 'bg-white text-gray-700 hover:bg-gray-50 dark:bg-gray-900 dark:text-gray-300'}`}
                            >
                                {r}
                            </button>
                        ))}
                    </div>
                </div>
                <div>
                    <p className="mb-1 text-xs font-medium text-gray-500 dark:text-gray-400">Date Range</p>
                    <div className="flex items-center gap-1">
                        <input type="date" value={from} aria-label="From" onChange={(e) => e.target.value && go({ range: 'custom', from: e.target.value, to })} className={input} />
                        <span className="text-gray-400">to</span>
                        <input type="date" value={to} aria-label="To" onChange={(e) => e.target.value && go({ range: 'custom', from, to: e.target.value })} className={input} />
                    </div>
                </div>
                <button
                    type="button"
                    onClick={() => {
                        const end = new Date();
                        const start = new Date(end.getTime() - 29 * 86_400_000);
                        go({ range: 'custom', from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) });
                    }}
                    className="pb-2 text-sm font-medium text-blue-600 hover:underline dark:text-blue-400"
                >
                    Last 30 Days
                </button>
                <button
                    type="button"
                    onClick={() => router.get('/reports', { ...extra }, { preserveScroll: true })}
                    className="ml-auto inline-flex items-center gap-1 pb-2 text-sm font-medium text-blue-600 hover:underline dark:text-blue-400"
                >
                    <RotateCcw className="h-4 w-4" /> Reset Filters
                </button>
            </div>
        </div>
    );
}
