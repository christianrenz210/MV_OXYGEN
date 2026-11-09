import { TaskStatusBadge, TaskTypeBadge } from '@/components/rider/task-badges';
import { MapModal } from '@/components/rider/map-modal';
import { TaskDetails } from '@/components/rider/task-details';
import { TaskTable } from '@/components/rider/task-table';
import type { RiderTask, TaskTab } from '@/components/rider/types';
import RiderLayout from '@/layouts/rider-layout';
import { Head, Link } from '@inertiajs/react';
import { AlertTriangle, CalendarClock, CalendarDays, CheckCircle2, ChevronRight, ClipboardList, Clock, Maximize2, MapPinOff, ShieldCheck, Truck } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useAnnounceNew, useLiveRefresh } from '@/hooks/use-live-refresh';

// The map library only loads on this page.
const RouteMap = lazy(() => import('@/components/rider/route-map'));

interface Props {
    rider: { id: number; name: string; first_name: string };
    today: string;
    kpis: {
        pending: number;
        in_progress: number;
        due_today: number;
        overdue: number;
        completed_today: number;
        failed: number;
        upcoming: number;
    };
    tasks: RiderTask[];
    history: RiderTask[];
    failReasons: string[];
    selectedTaskId: number | null;
}

/** Good morning / afternoon / evening, by the clock in the Philippines. */
const greeting = () => {
    const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', hour: 'numeric', hourCycle: 'h23' }).format(new Date()));
    return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
};

const STOPS_PER_PAGE = 5;

const SAFETY = [
    'Secure every cylinder upright during transport.',
    'Handle cylinders with care; never drop or roll them.',
    'Check the customer’s identity before handing over.',
    'Take a clear photo as proof of delivery.',
    'Report a leak, damage or any issue right away.',
];

export default function RiderDashboard({ rider, today, kpis, tasks, history, failReasons, selectedTaskId }: Props) {
    useLiveRefresh(['tasks', 'kpis', 'history'], 10_000);
    // A delivery or pickup the admin assigns shows up here without a refresh.
    useAnnounceNew(tasks, (t) => t.id, (t) => `New ${t.type === 'pickup' ? 'return pickup' : 'delivery'} assigned: ${t.code} · ${t.customer_name ?? t.recipient ?? ''}`.trim());
    // A reminder of what is still to be delivered, once per sign-in session.
    const undelivered = tasks.filter((t) => t.type === 'delivery' && (t.status === 'assigned' || t.status === 'in_progress'));
    const [reminderOpen, setReminderOpen] = useState(() => {
        try {
            return undelivered.length > 0 && sessionStorage.getItem('rider-undelivered-reminder') !== today;
        } catch {
            return undelivered.length > 0;
        }
    });
    const closeReminder = () => {
        setReminderOpen(false);
        try {
            sessionStorage.setItem('rider-undelivered-reminder', today);
        } catch {
            /* private mode: it just shows again next time */
        }
    };
    const [tab, setTab] = useState<TaskTab>('all');
    const [selectedId, setSelectedId] = useState<number | null>(selectedTaskId ?? tasks[0]?.id ?? null);
    const detailsRef = useRef<HTMLDivElement>(null);

    // After an action the list reloads; keep the same task open if it is still listed.
    useEffect(() => {
        if (selectedId && !tasks.some((t) => t.id === selectedId)) setSelectedId(tasks[0]?.id ?? null);
    }, [tasks, selectedId]);

    const counts = useMemo(
        () => ({
            all: tasks.length,
            delivery: tasks.filter((t) => t.type === 'delivery').length,
            pickup: tasks.filter((t) => t.type === 'pickup').length,
        }),
        [tasks],
    );
    const shown = tab === 'all' ? tasks : tasks.filter((t) => t.type === tab);
    const selected = tasks.find((t) => t.id === selectedId) ?? null;
    const unpinned = tasks.filter((t) => t.lat === null || t.lng === null).length;

    // Delivery Sequence by page; the map keeps every stop. Clamped because
    // finished stops drop off the list on the live refresh.
    const [stopPage, setStopPage] = useState(1);
    const stopPages = Math.max(1, Math.ceil(tasks.length / STOPS_PER_PAGE));
    const currentStopPage = Math.min(stopPage, stopPages);
    const pagedStops = tasks.slice((currentStopPage - 1) * STOPS_PER_PAGE, currentStopPage * STOPS_PER_PAGE);

    // View always answers: the details come into view and flash, even for
    // the task already open (with one task, nothing seemed to happen).
    const [flash, setFlash] = useState(false);
    const [mapFull, setMapFull] = useState(false);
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

    const dateLabel = new Date(`${today}T00:00:00`).toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });

    return (
        <RiderLayout>
            <Head title="Rider Dashboard - MV Oxygen Trading" />

            <div className="space-y-6">
                {/* Greeting */}
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                        <h1 className="text-2xl font-bold text-gray-900 sm:text-3xl dark:text-gray-100">
                            {greeting()}, {rider.first_name}!
                        </h1>
                        <p className="mt-1 text-gray-600 dark:text-gray-400">Here are your assigned deliveries and return pickups.</p>
                    </div>
                    <div className="flex items-center gap-2 self-start rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm shadow-sm dark:border-gray-700 dark:bg-gray-800">
                        <CalendarDays className="h-4 w-4 text-blue-600" />
                        <div>
                            <p className="text-xs text-gray-500 dark:text-gray-400">Today</p>
                            <p className="font-semibold text-gray-900 dark:text-gray-100">{dateLabel}</p>
                        </div>
                    </div>
                </div>

                {/* KPIs */}
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
                    <Kpi href="/rider/tasks" icon={<ClipboardList className="h-5 w-5" />} tone="blue" label="Pending Assignments" value={kpis.pending} note="assigned, not started" />
                    <Kpi href="/rider/tasks" icon={<Truck className="h-5 w-5" />} tone="amber" label="Out for Delivery / In Progress" value={kpis.in_progress} note="on the road now" />
                    <Kpi
                        href="/rider/tasks?when=today"
                        icon={<CalendarClock className="h-5 w-5" />}
                        tone="sky"
                        label="Due Today"
                        value={kpis.due_today}
                        note={kpis.overdue ? `incl. ${kpis.overdue} overdue` : 'deliveries & pickups'}
                    />
                    <Kpi href="/rider/history" icon={<CheckCircle2 className="h-5 w-5" />} tone="green" label="Completed Today" value={kpis.completed_today} note="delivered or picked up" />
                    <Kpi href="/rider/history" icon={<AlertTriangle className="h-5 w-5" />} tone="red" label="Failed / Needs Reschedule" value={kpis.failed} note="waiting for the admin" />
                </div>

                {/* Today's tasks + details */}
                <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px] 2xl:grid-cols-[minmax(0,1fr)_380px]">
                    <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm dark:border-gray-700 dark:bg-gray-800">
                        <div className="flex items-center justify-between px-5 pt-4">
                            <h2 className="flex items-center gap-2 text-lg font-semibold text-gray-900 dark:text-gray-100">
                                <ClipboardList className="h-5 w-5 text-blue-600" /> Today&apos;s Assigned Tasks
                            </h2>
                        </div>
                        <TaskTable
                            tasks={shown}
                            tab={tab}
                            onTab={setTab}
                            counts={counts}
                            selectedId={selectedId}
                            onSelect={select}
                            emptyText="Nothing due today. New assignments will appear here."
                        />
                    </section>

                    <aside ref={detailsRef} className={`scroll-mt-4 self-start overflow-hidden rounded-xl border bg-white shadow-sm transition-shadow duration-300 xl:sticky xl:top-4 dark:bg-gray-800 ${flash ? 'border-blue-400 ring-4 ring-blue-200 dark:ring-blue-900' : 'border-gray-200 dark:border-gray-700'}`}>
                        <TaskDetails task={selected} failReasons={failReasons} />
                    </aside>
                </div>

                {/* Route + safety */}
                <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px] 2xl:grid-cols-[minmax(0,1fr)_380px]">
                    <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800">
                        <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-gray-900 dark:text-gray-100">
                            <Truck className="h-5 w-5 text-blue-600" /> Route Overview (Today)
                        </h2>
                        {tasks.length === 0 ? (
                            <p className="py-8 text-center text-sm text-gray-500 dark:text-gray-400">No stops today.</p>
                        ) : (
                            <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_240px]">
                                <div className="relative h-64 overflow-hidden rounded-lg border border-gray-200 md:h-72 dark:border-gray-700">
                                    <Suspense fallback={<div className="flex h-full items-center justify-center text-sm text-gray-400">Loading map…</div>}>
                                        <RouteMap stops={tasks} onSelect={select} />
                                    </Suspense>
                                    <button
                                        type="button"
                                        onClick={() => setMapFull(true)}
                                        aria-label="Fullscreen map"
                                        className="absolute top-2.5 right-2.5 z-[500] inline-flex items-center gap-1.5 rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-700 shadow-sm hover:bg-gray-50"
                                    >
                                        <Maximize2 className="h-3.5 w-3.5" /> Fullscreen
                                    </button>
                                </div>
                                <div>
                                    <p className="mb-2 text-sm font-semibold text-gray-700 dark:text-gray-200">Delivery Sequence</p>
                                    <ol className="space-y-2">
                                        {pagedStops.map((t) => (
                                            <li key={t.id}>
                                                <button
                                                    type="button"
                                                    onClick={() => select(t)}
                                                    className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-gray-50 dark:hover:bg-gray-700/40"
                                                >
                                                    <span
                                                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white ${
                                                            t.type === 'delivery' ? 'bg-blue-600' : 'bg-violet-600'
                                                        }`}
                                                    >
                                                        {t.sequence}
                                                    </span>
                                                    <span className="min-w-0 flex-1">
                                                        <span className="block truncate font-medium text-gray-800 dark:text-gray-100">{t.recipient}</span>
                                                        <span className="block truncate text-xs text-gray-500 dark:text-gray-400">
                                                            {t.code} · {t.lat === null ? 'no map pin' : t.type === 'delivery' ? 'delivery' : 'pickup'}
                                                        </span>
                                                    </span>
                                                </button>
                                            </li>
                                        ))}
                                    </ol>
                                    {stopPages > 1 && (
                                        <div className="mt-3 flex items-center justify-between gap-2 text-sm">
                                            <button
                                                type="button"
                                                disabled={currentStopPage <= 1}
                                                onClick={() => setStopPage(currentStopPage - 1)}
                                                className="rounded-lg border border-gray-300 px-3 py-1 text-gray-700 hover:bg-gray-50 disabled:opacity-40 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-700"
                                            >
                                                Prev
                                            </button>
                                            <span className="text-gray-600 dark:text-gray-300">
                                                Page {currentStopPage} of {stopPages}
                                            </span>
                                            <button
                                                type="button"
                                                disabled={currentStopPage >= stopPages}
                                                onClick={() => setStopPage(currentStopPage + 1)}
                                                className="rounded-lg border border-gray-300 px-3 py-1 text-gray-700 hover:bg-gray-50 disabled:opacity-40 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-700"
                                            >
                                                Next
                                            </button>
                                        </div>
                                    )}
                                    {unpinned > 0 && (
                                        <p className="mt-3 flex items-start gap-1.5 text-xs text-gray-500 dark:text-gray-400">
                                            <MapPinOff className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                            {unpinned} {unpinned === 1 ? 'address' : 'addresses'} could not be placed on the map; follow the address in the task details.
                                        </p>
                                    )}
                                </div>
                            </div>
                        )}
                    </section>

                    <section className="self-start rounded-xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800">
                        <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold text-gray-900 dark:text-gray-100">
                            <ShieldCheck className="h-5 w-5 text-green-600" /> Safety Reminders
                        </h2>
                        <ul className="space-y-2">
                            {SAFETY.map((s) => (
                                <li key={s} className="flex items-start gap-2 text-sm text-gray-700 dark:text-gray-300">
                                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-green-600" />
                                    {s}
                                </li>
                            ))}
                        </ul>
                    </section>
                </div>

                {/* History, lower down */}
                <section className="rounded-xl border border-gray-200 bg-white shadow-sm dark:border-gray-700 dark:bg-gray-800">
                    <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4 dark:border-gray-700">
                        <h2 className="flex items-center gap-2 text-lg font-semibold text-gray-900 dark:text-gray-100">
                            <Clock className="h-5 w-5 text-gray-500" /> Recent Delivery History
                        </h2>
                        <Link href="/rider/history" className="inline-flex items-center gap-1 text-sm font-medium text-blue-600 hover:underline dark:text-blue-400">
                            View all <ChevronRight className="h-4 w-4" />
                        </Link>
                    </div>
                    {history.length === 0 ? (
                        <p className="px-5 py-8 text-center text-sm text-gray-500 dark:text-gray-400">No finished trips yet.</p>
                    ) : (
                        <ul className="divide-y divide-gray-100 dark:divide-gray-700">
                            {history.map((t) => (
                                <li key={t.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-sm">
                                    <span className="font-semibold text-gray-900 dark:text-gray-100">{t.code}</span>
                                    <TaskTypeBadge type={t.type} />
                                    <span className="text-gray-700 dark:text-gray-200">{t.recipient}</span>
                                    <span className="text-gray-500 dark:text-gray-400">{t.completed_at ?? t.failed_at}</span>
                                    <span className="ml-auto">
                                        <TaskStatusBadge status={t.status} />
                                    </span>
                                </li>
                            ))}
                        </ul>
                    )}
                </section>
            </div>
            {reminderOpen && (
                <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby="undelivered-title">
                    <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-2xl dark:bg-gray-800">
                        <h3 id="undelivered-title" className="flex items-center gap-2 text-lg font-bold text-gray-900 dark:text-gray-100">
                            <Truck className="h-5 w-5 text-blue-600" />
                            {undelivered.length === 1 ? '1 tank delivery is not delivered yet' : `${undelivered.length} deliveries are not delivered yet`}
                        </h3>
                        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">Deliver these, then mark each one as delivered with the proof of delivery.</p>
                        <ul className="mt-4 max-h-64 space-y-2 overflow-y-auto">
                            {undelivered.map((t) => (
                                <li key={t.id}>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            closeReminder();
                                            select(t);
                                        }}
                                        className="w-full rounded-lg border border-gray-200 px-3 py-2 text-left text-sm hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-700/50"
                                    >
                                        <span className="flex items-center justify-between gap-2">
                                            <span className="font-semibold text-gray-900 dark:text-gray-100">{t.code}</span>
                                            <span className={`text-xs font-medium ${t.overdue ? 'text-red-600' : t.status === 'in_progress' ? 'text-amber-600' : 'text-gray-500'}`}>
                                                {t.overdue ? 'Overdue' : t.status === 'in_progress' ? 'On the way' : t.scheduled_label}
                                            </span>
                                        </span>
                                        <span className="block text-xs text-gray-600 dark:text-gray-400">
                                            {t.quantity} × {t.tank_type} · {t.customer_name ?? t.recipient}
                                        </span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                        <button type="button" onClick={closeReminder} className="mt-4 w-full rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">
                            OK
                        </button>
                    </div>
                </div>
            )}
            {mapFull && (
                <MapModal
                    title="Route Overview (Today)"
                    subtitle={`${tasks.length} ${tasks.length === 1 ? 'stop' : 'stops'}`}
                    stops={tasks}
                    onSelect={(t) => {
                        setMapFull(false);
                        select(t);
                    }}
                    onClose={() => setMapFull(false)}
                />
            )}
        </RiderLayout>
    );
}

const TONES = {
    blue: 'bg-blue-50 text-blue-600 dark:bg-blue-900/30 dark:text-blue-300',
    amber: 'bg-amber-50 text-amber-600 dark:bg-amber-900/30 dark:text-amber-300',
    sky: 'bg-sky-50 text-sky-600 dark:bg-sky-900/30 dark:text-sky-300',
    green: 'bg-green-50 text-green-600 dark:bg-green-900/30 dark:text-green-300',
    red: 'bg-red-50 text-red-600 dark:bg-red-900/30 dark:text-red-300',
};

function Kpi({ href, icon, tone, label, value, note }: { href: string; icon: React.ReactNode; tone: keyof typeof TONES; label: string; value: number; note: string }) {
    return (
        <Link
            href={href}
            className="group flex flex-col gap-2 rounded-xl border border-gray-200 bg-white p-4 shadow-sm transition-shadow hover:shadow-md dark:border-gray-700 dark:bg-gray-800"
        >
            <div className="flex items-start justify-between gap-2">
                <span className={`flex h-9 w-9 items-center justify-center rounded-lg ${TONES[tone]}`}>{icon}</span>
                <ChevronRight className="h-4 w-4 text-gray-300 transition-colors group-hover:text-gray-500" />
            </div>
            <p className="text-sm leading-tight font-medium text-gray-600 dark:text-gray-300">{label}</p>
            <p className="text-3xl font-bold text-gray-900 dark:text-gray-100">{value}</p>
            <p className="text-xs text-gray-500 dark:text-gray-400">{note}</p>
        </Link>
    );
}
