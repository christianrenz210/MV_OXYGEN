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
    when: 'today' | 'all' | 'delivered';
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

    const go = (next: { type?: TaskTab; when?: 'today' | 'all' | 'delivered' }) => {
        const t = next.type ?? type;
        const w = next.when ?? when;
        router.get('/rider/tasks', { ...(t !== 'all' ? { type: t } : {}), ...(w !== 'all' ? { when: w } : {}) }, { preserveScroll: true });
    };

    // View always answers: the details come into view and flash, even for
    // the task already open (with one task, nothing seemed to happen).
    const [flash, setFlash] = useState(false);
    const select = (t: RiderTask) => {
        setSelectedId(t.id);
        const panel = detailsRef.current;
        if (panel) {
            const box = panel.getBoundingClientRect();
            if (window.innerWidth < 1280 || box.top < 0 || box.top > window.innerHeight - 80) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        setFlash(true);
        window.setTimeout(() => setFlash(false), 700);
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
                            <p className="mt-1 text-gray-600 dark:text-gray-400">{when === 'today' ? 'Due today, and anything overdue.' : when === 'delivered' ? 'Trips you have completed, newest first.' : head.subtitle}</p>
                        </div>
                    </div>
                    <div className="inline-flex self-start rounded-lg border border-gray-200 bg-white p-1 shadow-sm dark:border-gray-700 dark:bg-gray-800">
                        {(['today', 'all', 'delivered'] as const).map((w) => (
                            <button
                                key={w}
                                type="button"
                                onClick={() => go({ when: w })}
                                className={`rounded-md px-3 py-1.5 text-sm font-medium ${
                                    when === w ? 'bg-blue-600 text-white' : 'text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700'
                                }`}
                            >
                                {w === 'today' ? 'Today' : w === 'delivered' ? 'Delivered' : 'All dates'}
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
                            emptyText={when === 'today' ? 'Nothing due today.' : when === 'delivered' ? 'Nothing delivered yet.' : 'No open tasks. New assignments will appear here.'}
                        />
                    </section>
                    <aside ref={detailsRef} className={`scroll-mt-4 self-start overflow-hidden rounded-xl border bg-white shadow-sm transition-shadow duration-300 xl:sticky xl:top-4 dark:bg-gray-800 ${flash ? 'border-blue-400 ring-4 ring-blue-200 dark:ring-blue-900' : 'border-gray-200 dark:border-gray-700'}`}>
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
