import { TaskStatusBadge, TaskTypeBadge } from '@/components/rider/task-badges';
import { TaskDetails } from '@/components/rider/task-details';
import type { RiderTask } from '@/components/rider/types';
import RiderLayout from '@/layouts/rider-layout';
import { Head, Link } from '@inertiajs/react';
import { Eye, History } from 'lucide-react';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useLiveRefresh } from '@/hooks/use-live-refresh';

interface Paginated<T> {
    data: T[];
    links: { url: string | null; label: string; active: boolean }[];
    total: number;
    from: number | null;
    to: number | null;
}

interface Props {
    history: Paginated<RiderTask>;
    totals: { completed: number; failed: number };
}

/** Delivery History: every finished or failed trip, with its proof or reason. */
export default function RiderHistory({ history, totals }: Props) {
    useLiveRefresh(['history', 'totals'], 30_000);
    const [open, setOpen] = useState<RiderTask | null>(null);

    return (
        <RiderLayout>
            <Head title="Delivery History - MV Oxygen Trading" />

            <div className="space-y-6">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                    <div className="flex items-start gap-3">
                        <History className="h-6 w-6 text-blue-600" />
                        <div>
                            <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Delivery History</h1>
                            <p className="mt-1 text-gray-600 dark:text-gray-400">Your delivered, collected and failed trips, newest first.</p>
                        </div>
                    </div>
                    <div className="flex gap-2 text-sm">
                        <span className="rounded-lg bg-green-50 px-3 py-1.5 font-medium text-green-700 dark:bg-green-900/30 dark:text-green-300">{totals.completed} completed</span>
                        <span className="rounded-lg bg-red-50 px-3 py-1.5 font-medium text-red-700 dark:bg-red-900/30 dark:text-red-300">{totals.failed} failed</span>
                    </div>
                </div>

                <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm dark:border-gray-700 dark:bg-gray-800">
                    {history.data.length === 0 ? (
                        <p className="px-5 py-12 text-center text-sm text-gray-500 dark:text-gray-400">No finished trips yet.</p>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[760px] text-sm">
                                <thead>
                                    <tr className="text-left text-xs font-semibold tracking-wide text-gray-500 uppercase dark:text-gray-400">
                                        <th className="px-5 py-3">Task No.</th>
                                        <th className="px-3 py-3">Rental No.</th>
                                        <th className="px-3 py-3">Customer</th>
                                        <th className="px-3 py-3">Service Type</th>
                                        <th className="px-3 py-3">Finished</th>
                                        <th className="px-3 py-3">Received by / Reason</th>
                                        <th className="px-3 py-3">Status</th>
                                        <th className="px-5 py-3 text-right">Actions</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                                    {history.data.map((t) => (
                                        <tr key={t.id} className="hover:bg-gray-50 dark:hover:bg-gray-700/40">
                                            <td className="px-5 py-3 font-semibold whitespace-nowrap text-gray-900 dark:text-gray-100">{t.code}</td>
                                            <td className="px-3 py-3 whitespace-nowrap text-gray-600 dark:text-gray-300">{t.rental_no}</td>
                                            <td className="px-3 py-3 text-gray-800 dark:text-gray-100">{t.recipient ?? '—'}</td>
                                            <td className="px-3 py-3">
                                                <TaskTypeBadge type={t.type} />
                                            </td>
                                            <td className="px-3 py-3 whitespace-nowrap text-gray-600 dark:text-gray-300">{t.completed_at ?? t.failed_at ?? '—'}</td>
                                            <td className="px-3 py-3 text-gray-700 dark:text-gray-200">
                                                {t.status === 'failed' ? <span className="text-red-600 dark:text-red-400">{t.failed_reason}</span> : t.pod_signed_by ?? '—'}
                                            </td>
                                            <td className="px-3 py-3">
                                                <TaskStatusBadge status={t.status} />
                                            </td>
                                            <td className="px-5 py-3 text-right">
                                                <button
                                                    type="button"
                                                    onClick={() => setOpen(t)}
                                                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm font-medium text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-900/30"
                                                >
                                                    <Eye className="h-4 w-4" /> View
                                                </button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}

                    {history.links.length > 3 && (
                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 px-5 py-3 text-sm dark:border-gray-700">
                            <span className="text-gray-500 dark:text-gray-400">
                                Showing {history.from}–{history.to} of {history.total}
                            </span>
                            <div className="flex flex-wrap gap-1">
                                {history.links.map((l, i) =>
                                    l.url ? (
                                        <Link
                                            key={i}
                                            href={l.url}
                                            preserveScroll
                                            className={`rounded-md px-3 py-1 ${l.active ? 'bg-blue-600 text-white' : 'text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700'}`}
                                            dangerouslySetInnerHTML={{ __html: l.label }}
                                        />
                                    ) : (
                                        <span key={i} className="rounded-md px-3 py-1 text-gray-300 dark:text-gray-600" dangerouslySetInnerHTML={{ __html: l.label }} />
                                    ),
                                )}
                            </div>
                        </div>
                    )}
                </section>
            </div>

            {open &&
                createPortal(
                <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" onClick={() => setOpen(null)}>
                    <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl bg-white shadow-2xl dark:bg-gray-800" onClick={(e) => e.stopPropagation()}>
                        <TaskDetails task={open} failReasons={[]} onClose={() => setOpen(null)} />
                    </div>
                </div>,
                document.body,
            )}
        </RiderLayout>
    );
}
