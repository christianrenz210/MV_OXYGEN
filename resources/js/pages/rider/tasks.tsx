import { TaskDetails } from '@/components/rider/task-details';
import { TaskTable } from '@/components/rider/task-table';
import type { RiderTask, TaskTab } from '@/components/rider/types';
import RiderLayout from '@/layouts/rider-layout';
import { Head, Link, router } from '@inertiajs/react';
import { ClipboardList, PackageCheck, Truck } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useAnnounceNew, useLiveRefresh } from '@/hooks/use-live-refresh';

interface Props {
    tasks: RiderTask[];
    type: TaskTab;
    when: 'today' | 'all';
    counts: Record<TaskTab, number>;
    today: string;
    failReasons: string[];
    selectedTaskId: number | null;
}

const TITLES: Record<TaskTab, { title: string; subtitle: string; icon: React.ReactNode }> = {
    all: { title: 'Assigned Tasks', subtitle: 'Every delivery and return pickup assigned to you that is not finished yet.', icon: <ClipboardList className="h-6 w-6 text-blue-600" /> },
    delivery: { title: 'Deliveries', subtitle: 'Tanks to bring to customers.', icon: <Truck className="h-6 w-6 text-blue-600" /> },
    pickup: { title: 'Return Pickups', subtitle: 'Tanks to collect from customers at the end of their rental.', icon: <PackageCheck className="h-6 w-6 text-violet-600" /> },
};

/** Assigned Tasks, Deliveries and Return Pickups — one page, filtered by ?type= and ?when=. */
export default function RiderTasks({ tasks, type, when, counts, failReasons, selectedTaskId }: Props) {
    useLiveRefresh(['tasks', 'counts'], 10_000);
    // A delivery or pickup the admin assigns shows up here without a refresh.
    useAnnounceNew(tasks, (t) => t.id, (t) => `New ${t.type === 'pickup' ? 'return pickup' : 'delivery'} assigned: ${t.code} · ${t.customer_name ?? t.recipient ?? ''}`.trim());
    const [selectedId, setSelectedId] = useState<number | null>(selectedTaskId ?? tasks[0]?.id ?? null);
    const detailsRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (selectedId && !tasks.some((t) => t.id === selectedId)) setSelectedId(tasks[0]?.id ?? null);
    }, [tasks, selectedId]);

    const go = (next: { type?: TaskTab; when?: 'today' | 'all' }) => {
        const t = next.type ?? type;
        const w = next.when ?? when;
        router.get('/rider/tasks', { ...(t !== 'all' ? { type: t } : {}), ...(w === 'today' ? { when: 'today' } : {}) }, { preserveScroll: true });
    };

    const select = (t: RiderTask) => {
        setSelectedId(t.id);
        if (window.innerWidth < 1280) detailsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };

    const head = TITLES[type];
    const selected = tasks.find((t) => t.id === selectedId) ?? null;

    return (
        <RiderLayout>
            <Head title={`${when === 'today' ? "Today's Assignments" : head.title} - MV Oxygen Trading`} />

            <div className="space-y-6">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                    <div className="flex items-start gap-3">
                        {head.icon}
                        <div>
                            <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">{when === 'today' ? "Today's Assignments" : head.title}</h1>
                            <p className="mt-1 text-gray-600 dark:text-gray-400">{when === 'today' ? 'Due today, and anything overdue.' : head.subtitle}</p>
                        </div>
                    </div>
                    <div className="inline-flex self-start rounded-lg border border-gray-200 bg-white p-1 shadow-sm dark:border-gray-700 dark:bg-gray-800">
                        {(['today', 'all'] as const).map((w) => (
                            <button
                                key={w}
                                type="button"
                                onClick={() => go({ when: w })}
                                className={`rounded-md px-3 py-1.5 text-sm font-medium ${
                                    when === w ? 'bg-blue-600 text-white' : 'text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700'
                                }`}
                            >
                                {w === 'today' ? 'Today' : 'All dates'}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px] 2xl:grid-cols-[minmax(0,1fr)_380px]">
                    <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm dark:border-gray-700 dark:bg-gray-800">
                        <TaskTable
                            tasks={tasks}
                            tab={type}
                            onTab={(t) => go({ type: t })}
                            counts={counts}
                            selectedId={selectedId}
                            onSelect={select}
                            emptyText={when === 'today' ? 'Nothing due today.' : 'No open tasks. New assignments will appear here.'}
                        />
                    </section>
                    <aside ref={detailsRef} className="scroll-mt-4 self-start overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm xl:sticky xl:top-4 dark:border-gray-700 dark:bg-gray-800">
                        <TaskDetails task={selected} failReasons={failReasons} />
                    </aside>
                </div>

                <p className="text-sm text-gray-500 dark:text-gray-400">
                    Finished and failed trips are in{' '}
                    <Link href="/rider/history" className="font-medium text-blue-600 hover:underline dark:text-blue-400">
                        Delivery History
                    </Link>
                    .
                </p>
            </div>
        </RiderLayout>
    );
}
