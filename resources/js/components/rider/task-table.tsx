import { AlertTriangle, Eye, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { TaskStatusBadge, TaskTypeBadge } from './task-badges';
import type { RiderTask, TaskTab } from './types';

interface Props {
    tasks: RiderTask[];
    tab: TaskTab;
    onTab: (tab: TaskTab) => void;
    counts: Record<TaskTab, number>;
    selectedId: number | null;
    onSelect: (task: RiderTask) => void;
    emptyText: string;
}

const TABS: { key: TaskTab; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'delivery', label: 'Deliveries' },
    { key: 'pickup', label: 'Return Pickups' },
];

/** Tabs, a search box and one row per task; "View" opens the Assigned Task Details. */
export function TaskTable({ tasks, tab, onTab, counts, selectedId, onSelect, emptyText }: Props) {
    const [query, setQuery] = useState('');

    // Overdue tasks get their own table, so the rider chases them first instead
    // of hunting for a red label in one long list.
    const { overdue, regular } = useMemo(() => {
        const q = query.trim().toLowerCase();
        const matched = !q
            ? tasks
            : tasks.filter((t) =>
                  [t.code, t.rental_no, t.recipient, t.customer_name, t.address, t.tank_type, t.tracking_number]
                      .filter(Boolean)
                      .some((v) => String(v).toLowerCase().includes(q)),
              );
        return { overdue: matched.filter((t) => t.overdue), regular: matched.filter((t) => !t.overdue) };
    }, [tasks, query]);

    const total = overdue.length + regular.length;

    return (
        <div>
            <div className="flex flex-col gap-3 border-b border-gray-100 px-5 py-3 sm:flex-row sm:items-center sm:justify-between dark:border-gray-700">
                <div className="flex flex-wrap gap-1.5">
                    {TABS.map((t) => (
                        <button
                            key={t.key}
                            type="button"
                            onClick={() => onTab(t.key)}
                            className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                                tab === t.key
                                    ? 'bg-blue-600 text-white shadow-sm'
                                    : 'text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700'
                            }`}
                        >
                            {t.label} ({counts[t.key]})
                        </button>
                    ))}
                </div>
                <label className="relative block sm:w-72">
                    <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-gray-400" />
                    <input
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Search by customer, address, or task number…"
                        className="w-full rounded-lg border border-gray-200 py-2 pr-3 pl-9 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100"
                    />
                </label>
            </div>

            {total === 0 ? (
                <p className="px-5 py-12 text-center text-sm text-gray-500 dark:text-gray-400">{query ? 'No task matches your search.' : emptyText}</p>
            ) : (
                <div>
                    {/* Overdue: past the scheduled date and still open, in a table of its own. */}
                    {overdue.length > 0 && (
                        <section aria-labelledby="rider-overdue-heading">
                            <div className="flex flex-wrap items-center gap-2 border-b border-red-100 bg-red-50/60 px-5 py-2.5 dark:border-red-900/40 dark:bg-red-900/10">
                                <span id="rider-overdue-heading" className="inline-flex items-center gap-1.5 text-sm font-semibold text-red-700 dark:text-red-300">
                                    <AlertTriangle className="h-4 w-4" /> Overdue ({overdue.length})
                                </span>
                                <span className="text-xs text-red-600/80 dark:text-red-400/80">Past the scheduled date and still open.</span>
                            </div>
                            <TaskRows tasks={overdue} selectedId={selectedId} onSelect={onSelect} />
                        </section>
                    )}

                    {/* Everything else, on schedule. */}
                    {regular.length > 0 && (
                        <section aria-labelledby={overdue.length > 0 ? 'rider-scheduled-heading' : undefined}>
                            {overdue.length > 0 && (
                                <div className="border-b border-gray-100 px-5 py-2.5 dark:border-gray-700">
                                    <span id="rider-scheduled-heading" className="text-sm font-semibold text-gray-700 dark:text-gray-200">
                                        On Schedule ({regular.length})
                                    </span>
                                </div>
                            )}
                            <TaskRows tasks={regular} selectedId={selectedId} onSelect={onSelect} />
                        </section>
                    )}
                </div>
            )}
        </div>
    );
}

/** One table of tasks. Overdue and on-schedule tasks share this markup. */
function TaskRows({ tasks, selectedId, onSelect }: { tasks: RiderTask[]; selectedId: number | null; onSelect: (task: RiderTask) => void }) {
    return (
        <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-sm">
                <thead>
                    <tr className="text-left text-xs font-semibold tracking-wide text-gray-500 uppercase dark:text-gray-400">
                        <th className="px-4 py-3">Task / Rental No.</th>
                        <th className="px-3 py-3">Customer</th>
                        <th className="px-3 py-3">Service Type</th>
                        <th className="px-3 py-3">Address</th>
                        <th className="px-3 py-3">Schedule</th>
                        <th className="px-3 py-3">Status</th>
                        <th className="px-3 py-3 text-right">Actions</th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                    {tasks.map((t) => (
                        <tr
                            key={t.id}
                            onClick={() => onSelect(t)}
                            className={`cursor-pointer transition-colors ${
                                selectedId === t.id ? 'bg-blue-50/70 dark:bg-blue-900/20' : 'hover:bg-gray-50 dark:hover:bg-gray-700/40'
                            }`}
                        >
                            <td className="px-4 py-3 whitespace-nowrap">
                                <span className="block font-semibold text-gray-900 dark:text-gray-100">{t.code}</span>
                                <span className="block text-xs text-gray-500 dark:text-gray-400">{t.rental_no}</span>
                            </td>
                            <td className="px-3 py-3 text-gray-800 dark:text-gray-100">{t.recipient ?? '—'}</td>
                            <td className="px-3 py-3">
                                <TaskTypeBadge type={t.type} />
                            </td>
                            <td className="max-w-[140px] truncate px-3 py-3 text-gray-600 dark:text-gray-300" title={t.address ?? ''}>
                                {t.address ?? '—'}
                            </td>
                            <td className="px-3 py-3 whitespace-nowrap">
                                <span className={t.overdue ? 'font-medium text-red-600 dark:text-red-400' : 'text-gray-700 dark:text-gray-200'}>
                                    {t.scheduled_label}
                                </span>
                                {t.overdue && <span className="block text-xs text-red-500">overdue</span>}
                                {t.eta && (
                                    <span className="block text-xs text-gray-500 dark:text-gray-400">
                                        {t.eta.arrival ? `ETA ${t.eta.arrival}` : t.eta.label}
                                    </span>
                                )}
                            </td>
                            <td className="px-3 py-3">
                                <TaskStatusBadge status={t.status} />
                            </td>
                            <td className="px-3 py-3 text-right">
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        onSelect(t);
                                    }}
                                    aria-label={`View ${t.code}`}
                                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm font-medium text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-900/30"
                                >
                                    <Eye className="h-4 w-4" /> <span className="hidden 2xl:inline">View</span>
                                </button>
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
