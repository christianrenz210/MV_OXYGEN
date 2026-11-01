import { Breadcrumbs } from '@/components/breadcrumbs';
import { peso, refillStatusLabel, refillStatusStyle, shortDate } from '@/components/refills/refill-status';
import AppLayout from '@/layouts/app-layout';
import { type BreadcrumbItem } from '@/types';
import { Head, Link } from '@inertiajs/react';
import { Eye, RefreshCw, Search } from 'lucide-react';
import { useMemo, useState } from 'react';

interface RefillRow {
    id: number;
    tracking_number: string | null;
    customer: string | null;
    contact_number: string | null;
    tank_id: string | null;
    tank_type: string;
    tank_size: string | null;
    fulfillment_method: 'delivery' | 'pickup' | null;
    payment_method: 'cash' | 'gcash' | null;
    payment_review: 'awaiting' | 'confirmed' | 'rejected' | null;
    total: number;
    status: string;
    source_tracking_number: string | null;
    created_at: string | null;
}

/** A walk-in refill taken at the cashier's counter. */
interface CounterRefillRow {
    id: number;
    number: string;
    tracking_number: string;
    customer: string;
    contact_number: string | null;
    arrival: string;
    lines: { tank_type: string; size: string | null; fill_litres: number | null; quantity: number; unit_price: number; subtotal: number }[];
    quantity: number;
    total: number;
    payment_method: 'cash' | 'gcash';
    cashier: string | null;
    created_at: string | null;
}

type Filter = 'all' | 'pending' | 'active' | 'done';

const ACTIVE = ['approved', 'preparing', 'in_transit'];
const DONE = ['delivered', 'completed', 'rejected', 'canceled'];

const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Dashboard', href: '/dashboard' },
    { title: 'Refills', href: '/refills' },
];

/**
 * Refill requests customers send from My Refills, for staff to look over.
 * View only: approving and dispatching happen on the request's Rentals page.
 */
export default function RefillsIndex({ refills, counterRefills = [] }: { refills: RefillRow[]; counterRefills?: CounterRefillRow[] }) {
    const [filter, setFilter] = useState<Filter>('all');
    const [search, setSearch] = useState('');

    const counts = {
        all: refills.length,
        pending: refills.filter((r) => r.status === 'pending').length,
        active: refills.filter((r) => ACTIVE.includes(r.status)).length,
        done: refills.filter((r) => DONE.includes(r.status)).length,
    };

    const visible = useMemo(() => {
        const q = search.trim().toLowerCase();
        return refills.filter((r) => {
            const inFilter =
                filter === 'all' || (filter === 'pending' ? r.status === 'pending' : filter === 'active' ? ACTIVE.includes(r.status) : DONE.includes(r.status));
            const matches =
                !q || [r.tracking_number, r.customer, r.tank_id, r.tank_type, r.source_tracking_number].some((v) => v?.toLowerCase().includes(q));
            return inFilter && matches;
        });
    }, [refills, filter, search]);

    const tabs: [Filter, string][] = [
        ['all', 'All'],
        ['pending', 'Pending Review'],
        ['active', 'In Progress'],
        ['done', 'Finished'],
    ];

    return (
        <AppLayout>
            <Head title="Refills - MV Oxygen Trading" />

            <div className="space-y-6 p-4 sm:p-6">
                <div className="flex items-center space-x-2 text-sm text-muted-foreground">
                    <Breadcrumbs breadcrumbs={breadcrumbs} />
                </div>

                <div>
                    <h1 className="text-3xl font-bold text-gray-900 dark:text-gray-100">Refills</h1>
                    <p className="mt-2 text-gray-600 dark:text-gray-400">Refill requests from customers for the tanks they are renting. Open one to see its details.</p>
                </div>

                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter refills">
                        {tabs.map(([key, label]) => (
                            <button
                                key={key}
                                type="button"
                                role="tab"
                                aria-selected={filter === key}
                                onClick={() => setFilter(key)}
                                className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                                    filter === key
                                        ? 'bg-blue-600 text-white dark:bg-blue-500'
                                        : 'bg-white text-gray-700 ring-1 ring-gray-200 hover:bg-gray-50 dark:bg-gray-800 dark:text-gray-300 dark:ring-gray-700 dark:hover:bg-gray-700'
                                }`}
                            >
                                {label} <span className="ml-1 tabular-nums opacity-75">{counts[key]}</span>
                            </button>
                        ))}
                    </div>
                    <label className="flex h-10 items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 text-gray-500 sm:w-72 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-400">
                        <Search className="h-4 w-4 flex-none" aria-hidden="true" />
                        <span className="sr-only">Search refills</span>
                        <input
                            type="search"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Search customer, tank, tracking no."
                            className="w-full min-w-0 border-0 bg-transparent text-sm text-gray-900 outline-none placeholder:text-gray-400 dark:text-gray-100"
                        />
                    </label>
                </div>

                {visible.length === 0 ? (
                    <div className="rounded-lg bg-white p-12 text-center shadow dark:bg-gray-800">
                        <RefreshCw className="mx-auto mb-4 h-14 w-14 text-gray-300 dark:text-gray-500" />
                        <h3 className="mb-1 text-lg font-medium text-gray-900 dark:text-gray-100">{refills.length === 0 ? 'No refill requests yet' : 'No refills match'}</h3>
                        <p className="text-gray-500 dark:text-gray-400">
                            {refills.length === 0 ? 'Requests customers send from My Refills will show up here.' : 'Try another filter or search.'}
                        </p>
                    </div>
                ) : (
                    <>
                        {/* Phones: one card per refill. */}
                        <div className="space-y-3 md:hidden">
                            {visible.map((r) => (
                                <Link
                                    key={r.id}
                                    href={`/refills/${r.id}`}
                                    className="block rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800"
                                >
                                    <div className="flex items-start justify-between gap-3">
                                        <div className="min-w-0">
                                            <p className="truncate font-semibold text-gray-900 dark:text-gray-100">{r.customer ?? 'Unknown customer'}</p>
                                            <p className="font-mono text-xs text-gray-500 dark:text-gray-400">{r.tracking_number ?? `#${r.id}`}</p>
                                        </div>
                                        <span className={`flex-none rounded-full px-2 py-1 text-xs ${refillStatusStyle(r.status)}`}>{refillStatusLabel(r.status)}</span>
                                    </div>
                                    <div className="mt-3 flex items-end justify-between gap-3 text-sm">
                                        <div className="min-w-0 text-gray-600 dark:text-gray-400">
                                            <p className="truncate text-gray-800 dark:text-gray-200">{r.tank_type}</p>
                                            <p className="font-mono text-xs">{r.tank_id}</p>
                                            <p className="text-xs">
                                                {r.fulfillment_method === 'delivery' ? 'Delivery' : 'Pickup'} · {shortDate(r.created_at)}
                                            </p>
                                        </div>
                                        <p className="flex-none font-bold tabular-nums text-gray-900 dark:text-gray-100">{peso(r.total)}</p>
                                    </div>
                                </Link>
                            ))}
                        </div>

                        {/* Wider screens: a table. */}
                        <div className="hidden overflow-x-auto rounded-lg bg-white shadow md:block dark:bg-gray-800">
                            <table className="w-full text-sm">
                                <thead>
                                    <tr className="border-b border-gray-200 dark:border-gray-700">
                                        {['Tracking No.', 'Customer', 'Tank', 'Method', 'Payment', 'Amount', 'Requested', 'Status', ''].map((h) => (
                                            <th key={h} className="px-4 py-3 text-left font-semibold text-gray-700 dark:text-gray-300">
                                                {h}
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {visible.map((r) => (
                                        <tr key={r.id} className="border-b border-gray-100 hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-700">
                                            <td className="px-4 py-3 font-mono text-[12.5px] text-gray-600 dark:text-gray-300">{r.tracking_number ?? `#${r.id}`}</td>
                                            <td className="px-4 py-3">
                                                <div className="font-medium text-gray-800 dark:text-gray-100">{r.customer ?? 'Unknown customer'}</div>
                                                <div className="text-xs text-gray-500 dark:text-gray-400">{r.contact_number}</div>
                                            </td>
                                            <td className="px-4 py-3 text-gray-800 dark:text-gray-100">
                                                <div>{r.tank_type}</div>
                                                <div className="font-mono text-xs text-gray-500 dark:text-gray-400">{r.tank_id}</div>
                                            </td>
                                            <td className="px-4 py-3 text-gray-800 dark:text-gray-100">{r.fulfillment_method === 'delivery' ? 'Delivery' : 'Pickup'}</td>
                                            <td className="px-4 py-3 text-gray-800 dark:text-gray-100">
                                                {r.payment_method === 'gcash' ? 'GCash' : 'Cash'}
                                                {r.payment_review === 'awaiting' && (
                                                    <span className="mt-1 block w-fit rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                                                        Check payment
                                                    </span>
                                                )}
                                            </td>
                                            <td className="px-4 py-3 font-semibold tabular-nums text-gray-900 dark:text-gray-100">{peso(r.total)}</td>
                                            <td className="px-4 py-3 text-gray-800 dark:text-gray-100">{shortDate(r.created_at)}</td>
                                            <td className="px-4 py-3">
                                                <span className={`rounded-full px-2 py-1 text-xs ${refillStatusStyle(r.status)}`}>{refillStatusLabel(r.status)}</span>
                                            </td>
                                            <td className="px-4 py-3">
                                                <Link
                                                    href={`/refills/${r.id}`}
                                                    className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300"
                                                    title="View refill details"
                                                >
                                                    <Eye className="h-4 w-4" />
                                                    <span className="sr-only">View</span>
                                                </Link>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </>
                )}

                {/* Walk-in refills from the cashier: done and paid when recorded, no approval. */}
                <section className="space-y-3">
                    <div>
                        <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100">Walk-in Refills</h2>
                        <p className="text-sm text-gray-600 dark:text-gray-400">Refills taken at the cashier's counter. Paid in full when recorded; no approval needed.</p>
                    </div>
                    {counterRefills.length === 0 ? (
                        <div className="rounded-lg bg-white p-8 text-center text-gray-500 shadow dark:bg-gray-800 dark:text-gray-400">No walk-in refills yet.</div>
                    ) : (
                        <div className="overflow-x-auto rounded-lg bg-white shadow dark:bg-gray-800">
                            <table className="w-full min-w-max text-sm">
                                <thead>
                                    <tr className="border-b border-gray-200 dark:border-gray-700">
                                        {['Refill No.', 'Customer', 'Tanks', 'Received', 'Payment', 'Amount', 'Date', 'Cashier'].map((h) => (
                                            <th key={h} className="px-4 py-3 text-left font-semibold text-gray-700 dark:text-gray-300">
                                                {h}
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {counterRefills.map((r) => (
                                        <tr key={r.id} className="border-b border-gray-100 align-top dark:border-gray-700">
                                            <td className="px-4 py-3">
                                                <div className="font-semibold text-gray-800 dark:text-gray-100">{r.number}</div>
                                                <div className="font-mono text-xs text-gray-500 dark:text-gray-400">{r.tracking_number}</div>
                                            </td>
                                            <td className="px-4 py-3">
                                                <div className="font-medium text-gray-800 dark:text-gray-100">{r.customer}</div>
                                                <div className="text-xs text-gray-500 dark:text-gray-400">{r.contact_number}</div>
                                            </td>
                                            <td className="px-4 py-3 text-gray-800 dark:text-gray-100">
                                                {r.lines.map((l, i) => (
                                                    <div key={i}>
                                                        {l.quantity} × {l.tank_type}
                                                        {l.fill_litres ? <span className="text-xs text-gray-500 dark:text-gray-400"> · {l.fill_litres.toLocaleString('en-PH')} L</span> : null}
                                                    </div>
                                                ))}
                                            </td>
                                            <td className="px-4 py-3 text-gray-800 dark:text-gray-100">{r.arrival}</td>
                                            <td className="px-4 py-3 text-gray-800 dark:text-gray-100">{r.payment_method === 'gcash' ? 'GCash' : 'Cash'}</td>
                                            <td className="px-4 py-3 font-semibold tabular-nums text-gray-900 dark:text-gray-100">{peso(r.total)}</td>
                                            <td className="px-4 py-3 text-gray-800 dark:text-gray-100">{shortDate(r.created_at)}</td>
                                            <td className="px-4 py-3 text-gray-800 dark:text-gray-100">{r.cashier ?? '—'}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </section>
            </div>
        </AppLayout>
    );
}
