import AppLayout from '@/layouts/app-layout';
import { type BreadcrumbItem } from '@/types';
import { Head, router } from '@inertiajs/react';
import { useState, useEffect, useRef } from 'react';
import { Package, AlertCircle, CheckCircle, Clock, User, Calendar, ArrowRight, ArrowUp, ArrowDown, BarChart3, Printer } from 'lucide-react';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, AreaChart, Area, LabelList } from 'recharts';
import ConfirmModal from '@/components/confirm-modal';
import PromptModal from '@/components/prompt-modal';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useLiveRefresh } from '@/hooks/use-live-refresh';

const useScrollAnimation = () => {
    const [isVisible, setIsVisible] = useState(false);
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const observer = new IntersectionObserver(
            ([entry]) => {
                if (entry.isIntersecting) {
                    setIsVisible(true);
                }
            },
            { threshold: 0.1 }
        );

        if (ref.current) {
            observer.observe(ref.current);
        }

        return () => {
            if (ref.current) {
                observer.unobserve(ref.current);
            }
        };
    }, []);

    return [ref, isVisible] as const;
};

interface RentalRequest {
    id: number;
    customer: {
        name: string;
        email: string;
    };
    tank_type: string;
    quantity: number;
    start_date: string;
    end_date: string;
    purpose: string;
    contact_number: string;
    address: string;
    status: 'pending' | 'approved' | 'rejected' | 'completed';
    created_at: string;
    days_until_return?: number;
    rental?: {
        pickup_date?: string;
    };
}

interface Activity {
    id: number;
    user: {
        id: number;
        name: string;
        email: string;
    };
    customer?: {
        id: number;
        name: string;
    };
    rental_request?: {
        id: number;
        tank_type: string;
    };
    action: string;
    description: string;
    type: string;
    created_at: string;
}

/**
 * One line per tank type, counted from the cylinders themselves.
 *
 * This used to be one row per type with a stored quantity and a single status
 * for the whole line, which could not say "one of twenty is out".
 */
interface Tank {
    tank_type: string;
    available: number;
    reserved: number;
    rented: number;
    maintenance: number;
    retired: number;
}

/** How the chart and table sort requests. Approved covers everything past approval. */
const REQUEST_STATUSES = [
    { key: 'pending', name: 'Pending', color: '#38bdf8' },
    { key: 'approved', name: 'Approved', color: '#22c55e' },
    { key: 'rejected', name: 'Declined', color: '#f97316' },
    { key: 'canceled', name: 'Cancelled', color: '#94a3b8' },
] as const;

type RequestStatus = (typeof REQUEST_STATUSES)[number]['key'];
type RequestsDay = { label: string; count: number } & Partial<Record<RequestStatus, number>>;

/** Hovering a day's bar: only the statuses that day has. */
function RequestsTooltip({ active, payload }: { active?: boolean; payload?: { payload: RequestsDay }[] }) {
    const day = payload?.[0]?.payload;
    if (!active || !day) return null;

    return (
        <div className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs shadow-lg dark:border-gray-700 dark:bg-gray-800">
            <p className="mb-1 font-bold text-gray-900 dark:text-gray-100">
                {day.label} · {day.count} {day.count === 1 ? 'request' : 'requests'}
            </p>
            {REQUEST_STATUSES.filter((status) => day[status.key]).map((status) => (
                <p key={status.key} className="flex items-center gap-2 text-gray-600 dark:text-gray-300">
                    <span className="h-2 w-2 flex-none rounded-full" style={{ backgroundColor: status.color }} />
                    <span className="flex-1">{status.name}</span>
                    <span className="font-semibold tabular-nums">{day[status.key]}</span>
                </p>
            ))}
        </div>
    );
}

interface RentalStats {
    pending: number;
    approved: number;
    rejected: number;
    completed: number;
}

interface DailySales {
    total: number;
    count: number;
}

type ChartViewKey = 'rental' | 'sales' | 'transactions';

interface SalesChartDatum {
    label: string;
    amount: number;
}

interface TransactionsChartDatum {
    label: string;
    count: number;
}

interface ChartTab {
    key: ChartViewKey;
    label: string;
    description: string;
}

// A dashboard that invents numbers is worse than one that admits it has none,
// so these are empty. The chart bodies fall back to a no-data panel instead.
const DEFAULT_SALES_CHART_DATA: SalesChartDatum[] = [];

const DEFAULT_TRANSACTIONS_CHART_DATA: TransactionsChartDatum[] = [];

/** One customer's rentals due back (routes/web.php groups them). */
interface UpcomingReturn {
    id: number;
    customer: string;
    rentals: number;
    tankIds: string[];
    moreTanks: number;
    tankType: string;
    dueDate: string;
    /** Signed: negative is overdue, 0 is due today. The earliest of them. */
    daysUntilDue: number;
}

interface Props {
    breadcrumbs?: BreadcrumbItem[];
    activities?: Activity[];
    rentalStats?: RentalStats;
    dailySales?: DailySales;
    oldestPendingDays?: number;
    salesChartData?: SalesChartDatum[];
    transactionsChartData?: TransactionsChartDatum[];
    pendingRentalRequests?: any[];
    rentalPagination?: {
        currentPage: number;
        totalPages: number;
        hasNext: boolean;
        hasPrev: boolean;
    };
    tanks?: Tank[];
    operationsKpis?: OperationsKpis;
    upcomingReturns?: UpcomingReturn[];
    /** This month's Rental Sales and what is unpaid, as Reports counts them. */
    monthSales?: { month: string; sales: number; outstanding: number };
    rentalRequestsChartData?: RequestsDay[];
    rentalActivityLast7Days?: { label: string; count: number }[];
    /** Rental Revenue per day (last 7 days), week (last 8 weeks) and month (last 12 months), as Reports counts Rental Sales. */
    revenueSeries?: Record<RevenuePeriod, { label: string; amount: number }[]>;
    /** Percent change in rentals started week-on-week; null when there is no prior week. */
    activeRentalsDelta?: number | null;
    today?: string;
}

interface OperationsKpis {
    pendingRequests: number;
    activeRentals: number;
    dueToday: number;
    overdue: number;
    availableTanks: number;
    maintenanceTanks: number;
    /** Cylinders currently out on rentals, counted from the rentals. */
    rentedTanks: number;
}

const EMPTY_OPERATIONS_KPIS: OperationsKpis = {
    pendingRequests: 0,
    activeRentals: 0,
    dueToday: 0,
    overdue: 0,
    availableTanks: 0,
    maintenanceTanks: 0,
    rentedTanks: 0,
};

type RevenuePeriod = 'daily' | 'weekly' | 'monthly';

/** The Rental Revenue card's three views (routes/web.php revenueSeries). */
const REVENUE_VIEWS: Record<RevenuePeriod, { title: string; unitLabel: string; per: string }> = {
    daily: { title: 'Last 7 Days', unitLabel: 'Daily', per: 'day' },
    weekly: { title: 'Last 8 Weeks', unitLabel: 'Weekly', per: 'week' },
    monthly: { title: 'Last 12 Months', unitLabel: 'Monthly', per: 'month' },
};

export default function Dashboard({
    breadcrumbs = [{ title: 'Dashboard', href: '/dashboard' }],
    activities: initialActivities = [],
    rentalStats: initialRentalStats = { pending: 0, approved: 0, rejected: 0, completed: 0 },
    dailySales: initialDailySales = { total: 0, count: 0 },
    oldestPendingDays = 0,
    salesChartData: initialSalesChartData = DEFAULT_SALES_CHART_DATA,
    transactionsChartData: initialTransactionsChartData = DEFAULT_TRANSACTIONS_CHART_DATA,
    pendingRentalRequests = [],
    rentalPagination = { currentPage: 1, totalPages: 1, hasNext: false, hasPrev: false },
    tanks = [],
    operationsKpis = EMPTY_OPERATIONS_KPIS,
    upcomingReturns = [],
    monthSales = { month: '', sales: 0, outstanding: 0 },
    rentalRequestsChartData = [],
    rentalActivityLast7Days = [],
    revenueSeries = { daily: [], weekly: [], monthly: [] },
    activeRentalsDelta = null,
    today = ''
}: Props) {
    // Needs Attention, the KPIs, tanks and returns stay current; the charts and
    // activity feed keep their own period filters, so they are left alone.
    useLiveRefresh(['operationsKpis', 'pendingRentalRequests', 'oldestPendingDays', 'tanks', 'upcomingReturns', 'activeRentalsDelta', 'navCounts'], 30_000);
    const [activeTab, setActiveTab] = useState('inventory');
    const [activityFilter, setActivityFilter] = useState<'latest' | 'recent'>('latest');
    // Start from the period and month in the address, which is what the server answered for.
    const [statsPeriod, setStatsPeriod] = useState<'daily' | 'weekly' | 'monthly'>(() => {
        const period = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('period');
        return period === 'weekly' || period === 'monthly' ? period : 'daily';
    });
    const [selectedMonth, setSelectedMonth] = useState<string>(() => {
        const month = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('month');
        return month && /^\d{4}-\d{2}$/.test(month) ? month : new Date().toISOString().slice(0, 7); // YYYY-MM format
    });
    const [activities, setActivities] = useState<Activity[]>(initialActivities);
    const [rentalStats, setRentalStats] = useState(initialRentalStats);
    const [dailySales, setDailySales] = useState(initialDailySales);
    const monthInputRef = useRef<HTMLInputElement>(null);

    // Modal states
    const [showConfirmModal, setShowConfirmModal] = useState(false);
    const [showPromptModal, setShowPromptModal] = useState(false);
    const [confirmConfig, setConfirmConfig] = useState({
        title: '',
        message: '',
        onConfirm: () => {},
        type: 'warning' as 'warning' | 'danger' | 'info'
    });
    const [promptConfig, setPromptConfig] = useState({
        title: '',
        message: '',
        placeholder: '',
        onConfirm: (value: string) => {},
        type: 'info' as 'info' | 'warning' | 'danger'
    });

    const showConfirm = (title: string, message: string, onConfirm: () => void, type: 'warning' | 'danger' | 'info' = 'warning') => {
        setConfirmConfig({ title, message, onConfirm, type });
        setShowConfirmModal(true);
    };

    const showPrompt = (title: string, message: string, placeholder: string, onConfirm: (value: string) => void, type: 'info' | 'warning' | 'danger' = 'info') => {
        setPromptConfig({ title, message, placeholder, onConfirm, type });
        setShowPromptModal(true);
    };
    const [activityPage, setActivityPage] = useState(1);
    const [chartView, setChartView] = useState<ChartViewKey>('rental');
    const itemsPerPage = 5;

    const [headerRef, headerVisible] = useScrollAnimation();
    const [chartRef, chartVisible] = useScrollAnimation();
    const [activityRef, activityVisible] = useScrollAnimation();

    const salesChart = initialSalesChartData.length ? initialSalesChartData : DEFAULT_SALES_CHART_DATA;
    const transactionsChart = initialTransactionsChartData.length
        ? initialTransactionsChartData
        : DEFAULT_TRANSACTIONS_CHART_DATA;

    // Seven buckets of zero is not data. Plotting it draws a flat line along the
    // axis that reads as a broken chart rather than as an empty period.
    const salesChartHasData = salesChart.some((point) => point.amount > 0);
    const transactionsChartHasData = transactionsChart.some((point) => point.count > 0);

    const formatCurrency = (value: number) =>
        new Intl.NumberFormat('en-PH', {
            style: 'currency',
            currency: 'PHP',
            maximumFractionDigits: 0,
        }).format(value);

    const formatNumber = (value: number) =>
        new Intl.NumberFormat('en-PH', {
            maximumFractionDigits: 0,
        }).format(value);

    const normalizeTooltipValue = (value: unknown) => {
        if (Array.isArray(value)) {
            const [first] = value as Array<number | string>;
            return typeof first === 'number' ? first : Number(first ?? 0);
        }
        if (value === undefined || value === null) {
            return 0;
        }
        return typeof value === 'number' ? value : Number(value ?? 0);
    };

    const totalSalesInChart = salesChart.reduce((sum, entry) => sum + entry.amount, 0);
    const [revenuePeriod, setRevenuePeriod] = useState<RevenuePeriod>('daily');
    const revenue = revenueSeries[revenuePeriod] ?? [];
    const revenueTotal = revenue.reduce((sum, entry) => sum + entry.amount, 0);
    const revenueView = REVENUE_VIEWS[revenuePeriod];
    const bestSalesDay = salesChart.reduce(
        (best, entry) => (entry.amount > best.amount ? entry : best),
        salesChart[0] ?? { label: 'N/A', amount: 0 },
    );

    const totalTransactionsInChart = transactionsChart.reduce((sum, entry) => sum + entry.count, 0);
    const busiestTransactionsDay = transactionsChart.reduce(
        (best, entry) => (entry.count > best.count ? entry : best),
        transactionsChart[0] ?? { label: 'N/A', count: 0 },
    );
    const averageTransactions = transactionsChart.length
        ? Math.round(totalTransactionsInChart / transactionsChart.length)
        : 0;
    const latestTransactionsCount = transactionsChart.length
        ? transactionsChart[transactionsChart.length - 1].count
        : 0;

    // Each card carries the destination that answers it. The rentals and
    // inventory screens read these query strings on load and open already
    // filtered, so the number and the list that follows it always agree.
    // Pending Requests and Maintenance are not repeated here: they lead the
    // Needs Attention banner above, which is where an admin acts on them.
    const totalTanks = operationsKpis.availableTanks + operationsKpis.rentedTanks + operationsKpis.maintenanceTanks;
    const operationsCards = [
        {
            label: 'Active Rentals',
            value: formatNumber(operationsKpis.activeRentals),
            icon: Package,
            tone: 'info',
            href: '/rentals?view=active',
            hint: 'Tanks currently released',
            sub: 'currently out',
            delta: activeRentalsDelta,
        },
        {
            label: 'Due Today',
            value: formatNumber(operationsKpis.dueToday),
            icon: Calendar,
            tone: 'info',
            href: '/rentals?view=due_today',
            hint: 'Return date is today',
            sub: operationsKpis.dueToday === 0 ? 'no returns due today' : `${operationsKpis.dueToday === 1 ? 'return' : 'returns'} due today`,
            delta: null,
        },
        {
            label: 'Available Tanks',
            value: formatNumber(operationsKpis.availableTanks),
            icon: CheckCircle,
            tone: 'ok',
            href: '/inventory?status=available',
            hint: 'Ready to rent out',
            sub: `of ${formatNumber(totalTanks)} total`,
            delta: null,
        },
        {
            label: `Rental Sales${monthSales.month ? ` (${monthSales.month})` : ''}`,
            value: formatCurrency(monthSales.sales),
            icon: BarChart3,
            tone: 'warn',
            href: '/reports',
            hint: 'Counted as on Reports',
            sub: monthSales.outstanding > 0 ? `${formatCurrency(monthSales.outstanding)} still unpaid` : 'nothing unpaid',
            delta: null,
        },
    ];

    // The redesign's icon tiles: info blue, ok green, warn orange, bad red.
    const TONES: Record<string, string> = {
        info: 'bg-blue-100 text-blue-700 dark:bg-[rgba(118,146,255,.2)] dark:text-[#ABD2FA]',
        ok: 'bg-green-100 text-green-700 dark:bg-[rgba(110,231,160,.14)] dark:text-[#6EE7A0]',
        warn: 'bg-orange-100 text-orange-700 dark:bg-[rgba(253,186,116,.16)] dark:text-[#FDBA74]',
        bad: 'bg-red-100 text-red-700 dark:bg-[rgba(252,165,165,.16)] dark:text-[#FCA5A5]',
    };

    // Aggregated by tank type; the dashboard should not present one physical
    // Tank ID as if it were the whole stock line.
    const tankSummary = (() => {
        const byType = new Map<string, number>();
        let available = 0;
        let rented = 0;
        let maintenance = 0;
        let total = 0;

        // Every cylinder has its own status now, so the bar is a plain sum
        // and covers the whole fleet. "Rented" includes reserved: promised to
        // an approved rental and so off the shelf, even before it leaves.
        // Retired cylinders are out of service and left out of the fleet.
        for (const line of tanks) {
            const out = (line.reserved || 0) + (line.rented || 0);

            available += line.available || 0;
            rented += out;
            maintenance += line.maintenance || 0;

            byType.set(line.tank_type, (line.available || 0) + out + (line.maintenance || 0));
        }

        total = available + rented + maintenance;

        return {
            total,
            available,
            rented,
            maintenance,
            byType: [...byType.entries()]
                .map(([type, quantity]) => ({ type, quantity }))
                .sort((a, b) => a.type.localeCompare(b.type)),
        };
    })();

    const formatShortDate = (value?: string | null) =>
        value ? new Date(value).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' }) : '—';

    // Whole days between submission and today, compared at local midnight so the
    // clock time never tips the answer by one.
    const waitingDays = (value?: string | null) => {
        if (!value) return 0;
        const then = new Date(value);
        const a = new Date(then.getFullYear(), then.getMonth(), then.getDate());
        const now = new Date();
        const b = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        return Math.max(0, Math.round((b.getTime() - a.getTime()) / 86_400_000));
    };

    const describeWaiting = (value?: string | null) => {
        const d = waitingDays(value);
        return d === 0 ? 'Today' : `${d} day${d === 1 ? '' : 's'}`;
    };

    // One place decides how the selected period is named, so every title and
    // caption on the dashboard agrees.
    const scopeLabel =
        statsPeriod === 'daily' ? 'Today' : statsPeriod === 'weekly' ? 'This Week' : 'This Month';
    const scopeCaption =
        statsPeriod === 'daily' ? 'today' : statsPeriod === 'weekly' ? 'this week' : 'this month';

    const chartTabs: ChartTab[] = [
        {
            key: 'rental',
            label: 'Rental Requests',
            description: `Rental requests by status for ${scopeCaption}`,
        },
        {
            key: 'sales',
            label: 'Rental Sales',
            description: `Rental sales for ${scopeCaption}`,
        },
        {
            key: 'transactions',
            label: 'Payment Transactions',
            description: `Recorded payment transactions for ${scopeCaption}`,
        },
    ];

    const currentTabIndex = chartTabs.findIndex((tab) => tab.key === chartView);
    const currentTab = chartTabs[currentTabIndex] ?? chartTabs[0];

    const chartTitle =
        chartView === 'rental'
            ? `Rental Requests – ${scopeLabel}`
            : chartView === 'sales'
            ? `Rental Sales – ${scopeLabel}`
            : `Payment Transactions – ${scopeLabel}`;

    // With nothing recorded there is no best or peak day to name; saying so beats
    // presenting a ₱0 day as the high point of the period.
    const chartSummary =
        chartView === 'sales'
            ? totalSalesInChart > 0
                ? `${formatCurrency(bestSalesDay.amount)} best day (${bestSalesDay.label})`
                : 'No sales recorded for this period.'
            : chartView === 'transactions'
            ? totalTransactionsInChart > 0
                ? `${formatNumber(busiestTransactionsDay.count)} peak transactions (${busiestTransactionsDay.label})`
                : 'No completed transactions for this period.'
            : `${formatNumber(rentalRequestsChartData.reduce((sum, day) => sum + day.count, 0))} total requests`;

    // Show all activities (no date filtering)
    const filteredActivities = activities.filter(activity => {
        return true; // Show all activities
    });

    // Calculate pagination
    const totalPages = Math.ceil(filteredActivities.length / itemsPerPage);
    const startIndex = (activityPage - 1) * itemsPerPage;
    const paginatedActivities = filteredActivities.slice(startIndex, startIndex + itemsPerPage);

    // The table adds up the same days as the bars above it, so the two always agree.
    const chartData = REQUEST_STATUSES.map((status) => ({
        name: status.name,
        color: status.color,
        value: rentalRequestsChartData.reduce((sum, day) => sum + (day[status.key] ?? 0), 0),
    }));

    const handleActivityPrevPage = () => {
        if (activityPage > 1) {
            setActivityPage(activityPage - 1);
        }
    };

    const handleActivityNextPage = () => {
        if (activityPage < totalPages) {
            setActivityPage(activityPage + 1);
        }
    };

    // Reset page when filter changes
    useEffect(() => {
        setActivityPage(1);
    }, [activityFilter]);

    // Fetch statistics based on selected period. Only the props the period
    // changes are asked for, the scroll stays put and no progress bar shows:
    // this used to reload the whole dashboard (every KPI, table and the
    // 12-month revenue) and jump to the top on every click, and once more on
    // first load, where the server has already answered for this period.
    const periodLoaded = useRef(false);
    useEffect(() => {
        if (!periodLoaded.current) {
            periodLoaded.current = true;
            return;
        }
        const url = new URL(window.location.href);
        url.searchParams.set('period', statsPeriod);
        if (statsPeriod === 'monthly') {
            url.searchParams.set('month', selectedMonth);
        } else {
            url.searchParams.delete('month');
        }
        router.get(url.pathname + url.search, {}, {
            only: ['rentalStats', 'statsPeriod', 'salesChartData', 'transactionsChartData', 'rentalRequestsChartData'],
            preserveState: true,
            preserveScroll: true,
            replace: true,
            showProgress: false,
            onSuccess: (page) => {
                const stats = (page.props as { rentalStats?: typeof rentalStats }).rentalStats;
                if (stats) {
                    setRentalStats(stats);
                }
            }
        });
    }, [statsPeriod, selectedMonth]);
    // Approve and decline were removed from the dashboard: those decisions are
    // made on the request itself, reached through Review Request.

    const handlePrevPage = () => {
        const url = new URL(window.location.href);
        url.searchParams.set('rental_page', (rentalPagination.currentPage - 1).toString());
        router.visit(url.pathname + url.search);
    };

    const handleNextPage = () => {
        const url = new URL(window.location.href);
        url.searchParams.set('rental_page', (rentalPagination.currentPage + 1).toString());
        router.visit(url.pathname + url.search);
    };

    return (
        <AppLayout>
            <Head title="Admin Dashboard" />
            {/* report-print-area: Print shows only this, without the sidebar, top bar or buttons (app.css). */}
            <div id="report-print-area" className="min-h-screen w-full max-w-none bg-gray-50 dark:bg-gray-900 p-4 sm:p-6">
                {/* Breadcrumbs */}
                <div className="no-print flex items-center space-x-2 text-sm text-muted-foreground mb-6">
                    <Breadcrumbs breadcrumbs={breadcrumbs} />
                </div>
                {/* Header */}
                <div
                    ref={headerRef}
                    className={`mb-6 flex flex-wrap items-start justify-between gap-4 ${headerVisible ? 'animate-in fade-in slide-in-from-bottom-4 duration-1000' : 'opacity-0'}`}
                >
                    <div>
                        <h1 className="text-2xl font-extrabold tracking-tight text-gray-900 dark:text-gray-100">Admin Dashboard</h1>
                        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">Overview of current rental and tank operations</p>
                    </div>
                    <div className="flex flex-col items-start gap-1 sm:items-end">
                        <span className="flex items-center gap-1.5 text-[13px] text-gray-600 dark:text-gray-400">
                            <Calendar className="h-3.5 w-3.5" />
                            {today}
                        </span>
                        {/* Panel revision #11: the dashboard prints, not only exports. */}
                        <button
                            type="button"
                            onClick={() => window.print()}
                            className="no-print inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 transition-colors hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700"
                        >
                            <Printer className="h-4 w-4" />
                            Print Dashboard
                        </button>
                    </div>
                </div>

                {/* Everything that is actually waiting on someone, gathered in one
                    place so an urgent item is not buried in the KPI row. */}
                {(operationsKpis.pendingRequests > 0 || operationsKpis.overdue > 0 || operationsKpis.maintenanceTanks > 0) && (
                    <div className="mb-8 rounded-[14px] border border-[#F8DADA] bg-[#FFF8F8] p-5 sm:p-[22px] dark:border-[#24357C] dark:bg-[#0C1A4C]">
                        <div className="flex flex-wrap items-start gap-3">
                            <span className={`flex h-10 w-10 flex-none items-center justify-center rounded-[10px] ${TONES.bad}`}>
                                <AlertCircle className="h-5 w-5" />
                            </span>
                            <div className="min-w-[220px] flex-1">
                                <h2 className="text-[17px] font-bold text-gray-900 dark:text-gray-100">Needs Attention</h2>
                                <p className="mt-0.5 text-sm text-gray-600 dark:text-gray-400">Items that require your action</p>
                            </div>
                            <button
                                type="button"
                                onClick={() => router.visit('/rentals?status=pending')}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                            >
                                Review Pending Requests
                                <ArrowRight className="h-3.5 w-3.5" />
                            </button>
                        </div>

                        <div className="mt-[18px] grid gap-3.5 sm:grid-cols-3">
                            {[
                                {
                                    label: 'Pending Rental Requests',
                                    value: operationsKpis.pendingRequests,
                                    // How long the oldest one has waited. A count
                                    // alone does not say whether this is today's
                                    // work or a week of neglect.
                                    detail:
                                        operationsKpis.pendingRequests > 0 && oldestPendingDays > 0
                                            ? `oldest waiting ${oldestPendingDays} ${oldestPendingDays === 1 ? 'day' : 'days'}`
                                            : operationsKpis.pendingRequests > 0
                                              ? 'all submitted today'
                                              : null,
                                    href: '/rentals?status=pending',
                                    go: 'Review requests',
                                    icon: Clock,
                                    tone: 'warn',
                                },
                                {
                                    label: 'Overdue Rentals',
                                    value: operationsKpis.overdue,
                                    detail: null,
                                    href: '/rentals?view=overdue',
                                    go: 'View overdue',
                                    icon: AlertCircle,
                                    tone: 'bad',
                                },
                                {
                                    label: 'Tanks Under Maintenance',
                                    value: operationsKpis.maintenanceTanks,
                                    detail: null,
                                    href: '/inventory?status=maintenance',
                                    go: operationsKpis.maintenanceTanks > 0 ? 'View tanks' : null,
                                    icon: operationsKpis.maintenanceTanks > 0 ? Package : CheckCircle,
                                    // Nothing in maintenance is good news: green, as in the redesign.
                                    tone: operationsKpis.maintenanceTanks > 0 ? 'warn' : 'ok',
                                },
                            ].map((chip) => {
                                const card = {
                                    warn: 'border-[#FCDDB4] bg-[#FFF4E5] dark:border-[rgba(253,186,116,.25)] dark:bg-[rgba(253,186,116,.07)]',
                                    bad: 'border-[#F7CACA] bg-[#FDECEC] dark:border-[rgba(252,165,165,.25)] dark:bg-[rgba(252,165,165,.07)]',
                                    ok: 'border-[#C7EED3] bg-[#EEFBF2] dark:border-[rgba(110,231,160,.25)] dark:bg-[rgba(110,231,160,.07)]',
                                }[chip.tone];
                                const ink = { warn: 'text-[#C2410C] dark:text-[#FDBA74]', bad: 'text-[#B91C1C] dark:text-[#FCA5A5]', ok: 'text-[#15803D] dark:text-[#6EE7A0]' }[chip.tone];

                                return (
                                    <button
                                        key={chip.label}
                                        type="button"
                                        onClick={() => router.visit(chip.href)}
                                        className={`flex items-start gap-3.5 rounded-xl border p-[18px] text-left text-gray-900 transition hover:brightness-[1.04] focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-gray-100 ${card}`}
                                    >
                                        <span className={`flex h-10 w-10 flex-none items-center justify-center rounded-[10px] ${TONES[chip.tone]}`}>
                                            <chip.icon className="h-[18px] w-[18px]" />
                                        </span>
                                        <span className="min-w-0">
                                            <span className="block font-medium">{chip.label}</span>
                                            <span className={`block text-[28px] font-extrabold leading-tight tabular-nums ${ink}`}>
                                                {formatNumber(chip.value)}
                                            </span>
                                            {chip.detail && <span className="block truncate text-xs text-gray-700 dark:text-gray-300">{chip.detail}</span>}
                                            {chip.go && <span className={`mt-1.5 block text-[13px] font-bold ${ink}`}>{chip.go} →</span>}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                )}

                {/* Operational KPIs. Every card is a link: the number answers
                    "how many", the click answers "which ones". */}
                <div className="mb-8">
                    <h2 className="text-[15px] font-bold text-gray-900 dark:text-gray-100">Rental Operations</h2>
                    <p className="mt-0.5 text-[12.5px] text-gray-600 dark:text-gray-400">Key figures for your rental business</p>

                    <div className="mt-3.5 grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
                        {operationsCards.map((card) => (
                            <button
                                key={card.label}
                                type="button"
                                onClick={() => router.visit(card.href)}
                                title={card.hint}
                                className="flex items-start justify-between gap-3 rounded-xl border border-gray-200 bg-white p-[18px] text-left shadow-[0_1px_2px_rgba(17,24,39,.04)] transition-all hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-gray-700 dark:bg-gray-800"
                            >
                                <span className="min-w-0">
                                <span className="block text-[13px] text-gray-500 dark:text-gray-400">{card.label}</span>
                                <span className="my-1.5 block text-[28px] font-bold leading-none tabular-nums text-gray-900 dark:text-gray-100">
                                    {card.value}
                                </span>
                                <span className="block text-xs text-gray-500 dark:text-gray-400">{card.sub}</span>
                                {card.delta !== null && card.delta !== undefined && (
                                    <span
                                        className={`inline-flex items-center gap-1 text-xs font-bold ${card.delta >= 0 ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}
                                    >
                                        {card.delta >= 0 ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />}
                                        {Math.abs(card.delta)}% vs last week
                                    </span>
                                )}
                                </span>
                                <span className={`flex h-9 w-9 flex-none items-center justify-center rounded-[10px] ${TONES[card.tone]}`}>
                                    <card.icon className="h-[18px] w-[18px]" />
                                </span>
                            </button>
                        ))}
                    </div>
                </div>

                {/* Fleet split and what is due back, side by side. */}
                <div className="mb-8 grid grid-cols-1 gap-4 lg:grid-cols-2">
                    <div className="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-gray-800">
                        <div className="mb-3.5 flex items-start justify-between gap-2.5">
                            <div>
                                <h3 className="text-[15px] font-bold text-gray-900 dark:text-gray-100">Tank Availability</h3>
                                <p className="mt-0.5 text-[12.5px] text-gray-600 dark:text-gray-400">Current status of all tanks</p>
                            </div>
                            <span className="whitespace-nowrap rounded-full border border-gray-200 bg-gray-50 px-2.5 py-1 text-xs text-gray-600 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-400">
                                Total: {tankSummary.total}
                            </span>
                        </div>

                        {tankSummary.total === 0 ? (
                            <p className="py-8 text-center text-sm text-gray-500 dark:text-gray-400">No tanks in inventory yet.</p>
                        ) : (
                            <>
                                <div
                                    className="flex h-[26px] gap-0.5 overflow-hidden rounded-lg"
                                    role="img"
                                    aria-label={`${tankSummary.available} available, ${tankSummary.rented} rented out, ${tankSummary.maintenance} under maintenance, of ${tankSummary.total} total`}
                                >
                                    {[
                                        { key: 'Available', value: tankSummary.available, bg: 'bg-emerald-500' },
                                        { key: 'Rented', value: tankSummary.rented, bg: 'bg-orange-500' },
                                        { key: 'Maintenance', value: tankSummary.maintenance, bg: 'bg-red-500' },
                                    ]
                                        .filter((segment) => segment.value > 0)
                                        .map((segment) => (
                                            <span
                                                key={segment.key}
                                                className={segment.bg}
                                                style={{ width: `${(segment.value / tankSummary.total) * 100}%` }}
                                            />
                                        ))}
                                </div>

                                <div className="mt-4 grid grid-cols-1 gap-x-4 gap-y-2.5 sm:grid-cols-2">
                                    {[
                                        { key: 'Available', value: tankSummary.available, dot: 'bg-emerald-500' },
                                        { key: 'Rented', value: tankSummary.rented, dot: 'bg-orange-500' },
                                        { key: 'Maintenance', value: tankSummary.maintenance, dot: 'bg-red-500' },
                                    ].map((item) => (
                                        <div key={item.key} className="flex items-center gap-2 text-[13px]">
                                            <span className={`h-2.5 w-2.5 flex-none rounded-full ${item.dot}`} />
                                            <span className="flex-1 text-gray-600 dark:text-gray-400">{item.key}</span>
                                            <span className="font-bold tabular-nums text-gray-900 dark:text-gray-100">{item.value}</span>
                                        </div>
                                    ))}
                                </div>

                                {/* Counts belong to a tank type, not to one physical Tank ID. */}
                                {tankSummary.byType.length > 0 && (
                                    <div className="mt-4 border-t border-gray-200 pt-3 dark:border-gray-700">
                                        <p className="mb-2 text-[11.5px] font-bold uppercase tracking-wide text-gray-400 dark:text-gray-500">
                                            By tank type
                                        </p>
                                        <div className="space-y-1.5">
                                            {tankSummary.byType.map((row) => (
                                                <div key={row.type} className="flex items-center justify-between text-[13px]">
                                                    <span className="text-gray-700 dark:text-gray-300">{row.type}</span>
                                                    <span className="tabular-nums text-gray-600 dark:text-gray-400">
                                                        {row.quantity} {row.quantity === 1 ? 'cylinder' : 'cylinders'}
                                                    </span>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </>
                        )}
                    </div>

                    <div className="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-gray-800">
                        <h3 className="text-[15px] font-bold text-gray-900 dark:text-gray-100">Rental Activity — Last 7 Days</h3>
                        <p className="mt-0.5 text-[12.5px] text-gray-600 dark:text-gray-400">New rental requests per day</p>

                        <div className="mt-3 h-[200px]">
                            {rentalActivityLast7Days.every((entry) => entry.count === 0) ? (
                                <div className="flex h-full items-center justify-center text-sm text-gray-500 dark:text-gray-400">
                                    No rental requests in the last 7 days.
                                </div>
                            ) : (
                                <ResponsiveContainer width="100%" height="100%">
                                    <BarChart data={rentalActivityLast7Days} margin={{ top: 18, right: 4, left: 4, bottom: 0 }}>
                                        <XAxis
                                            dataKey="label"
                                            axisLine={{ stroke: '#d1d5db' }}
                                            tickLine={false}
                                            tick={{ fontSize: 10.5, fill: '#9ca3af' }}
                                        />
                                        <YAxis hide />
                                        <Tooltip
                                            cursor={{ fill: 'rgba(37,99,235,0.06)' }}
                                            formatter={(value) => `${Number(value)} ${Number(value) === 1 ? 'request' : 'requests'}`}
                                        />
                                        <Bar dataKey="count" fill="#2563eb" radius={[4, 4, 0, 0]} maxBarSize={28}>
                                            <LabelList
                                                dataKey="count"
                                                position="top"
                                                style={{ fontSize: 11, fontWeight: 700, fill: '#6b7280' }}
                                            />
                                        </Bar>
                                    </BarChart>
                                </ResponsiveContainer>
                            )}
                        </div>
                    </div>

                    <div className="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-gray-800">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                            <h3 className="text-[15px] font-bold text-gray-900 dark:text-gray-100">Rental Revenue — {revenueView.title}</h3>
                            <div className="flex gap-1" role="group" aria-label="Rental revenue period">
                                {(['daily', 'weekly', 'monthly'] as const).map((period) => (
                                    <button
                                        key={period}
                                        type="button"
                                        onClick={() => setRevenuePeriod(period)}
                                        aria-pressed={revenuePeriod === period}
                                        className={`rounded-lg px-2.5 py-1 text-xs font-medium capitalize transition ${
                                            revenuePeriod === period
                                                ? 'bg-blue-600 text-white'
                                                : 'border border-gray-200 bg-white text-gray-600 hover:text-gray-900 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-400 dark:hover:text-gray-100'
                                        }`}
                                    >
                                        {period}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="mt-3 flex flex-wrap gap-7">
                            <div>
                                <span className="block text-xs text-gray-600 dark:text-gray-400">Total Revenue</span>
                                <span className="mt-0.5 block text-xl font-extrabold text-gray-900 dark:text-gray-100">
                                    {formatCurrency(revenueTotal)}
                                </span>
                            </div>
                            <div>
                                <span className="block text-xs text-gray-600 dark:text-gray-400">Average {revenueView.unitLabel} Revenue</span>
                                <span className="mt-0.5 block text-xl font-extrabold text-gray-900 dark:text-gray-100">
                                    {formatCurrency(revenue.length ? revenueTotal / revenue.length : 0)}
                                    <span className="text-sm font-semibold text-gray-500 dark:text-gray-400">/{revenueView.per}</span>
                                </span>
                            </div>
                        </div>

                        <div className="mt-3 h-[200px]">
                            {revenueTotal === 0 ? (
                                <div className="flex h-full items-center justify-center text-sm text-gray-500 dark:text-gray-400">
                                    No rental sales recorded in the {revenueView.title.toLowerCase()}.
                                </div>
                            ) : (
                                <ResponsiveContainer width="100%" height="100%">
                                    <AreaChart data={revenue} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                                        <CartesianGrid vertical={false} stroke="#e5e7eb" />
                                        <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fontSize: 10.5, fill: '#9ca3af' }} />
                                        <YAxis
                                            axisLine={false}
                                            tickLine={false}
                                            width={58}
                                            tick={{ fontSize: 10.5, fill: '#9ca3af' }}
                                            tickFormatter={(value) => `₱${Number(value).toLocaleString('en-PH', { maximumFractionDigits: 0 })}`}
                                        />
                                        <Tooltip formatter={(value) => formatCurrency(Number(value))} />
                                        <Area
                                            type="monotone"
                                            dataKey="amount"
                                            stroke="#2563eb"
                                            strokeWidth={2}
                                            fill="#2563eb"
                                            fillOpacity={0.1}
                                            dot={false}
                                            activeDot={{ r: 5 }}
                                        />
                                    </AreaChart>
                                </ResponsiveContainer>
                            )}
                        </div>
                    </div>

                    {/* Upcoming Returns — which cylinders are due back, and from whom. */}
                    <div className="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-gray-800">
                        <div className="mb-3.5 flex items-start justify-between gap-2.5">
                            <div>
                                <h3 className="text-[15px] font-bold text-gray-900 dark:text-gray-100">Upcoming Returns</h3>
                                <p className="mt-0.5 text-[12.5px] text-gray-600 dark:text-gray-400">Overdue and due in the next 7 days, grouped by customer</p>
                            </div>
                            <button
                                type="button"
                                onClick={() => router.visit('/rentals?view=active')}
                                className="text-[13px] font-semibold text-blue-600 hover:underline dark:text-blue-400"
                            >
                                View All
                            </button>
                        </div>

                        {upcomingReturns.length === 0 ? (
                            <div className="py-8 text-center text-gray-500 dark:text-gray-400">
                                <CheckCircle className="mx-auto mb-3 h-10 w-10 text-gray-300 dark:text-gray-600" />
                                <p className="text-sm">Nothing due back in the next 7 days.</p>
                            </div>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-[13.5px]">
                                    <thead>
                                        <tr className="border-b border-gray-200 dark:border-gray-700">
                                            {['Customer', 'Rentals', 'Due Date', 'Status'].map((heading) => (
                                                <th
                                                    key={heading}
                                                    className="whitespace-nowrap px-2 pb-2.5 text-left text-[11.5px] font-bold uppercase tracking-wide text-gray-400 dark:text-gray-500"
                                                >
                                                    {heading}
                                                </th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {upcomingReturns.map((item) => {
                                            const overdue = item.daysUntilDue < 0;
                                            const dueToday = item.daysUntilDue === 0;
                                            const dueTomorrow = item.daysUntilDue === 1;

                                            const label = overdue
                                                ? `Overdue ${Math.abs(item.daysUntilDue)}d`
                                                : dueToday
                                                  ? 'Due Today'
                                                  : dueTomorrow
                                                    ? 'Due Tomorrow'
                                                    : `In ${item.daysUntilDue} days`;

                                            const chipTone = overdue || dueToday
                                                ? 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300'
                                                : dueTomorrow
                                                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                                                  : 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300';

                                            return (
                                                <tr
                                                    key={item.id}
                                                    onClick={() => router.visit(`/rentals/${item.id}`)}
                                                    className="cursor-pointer border-b border-gray-200 last:border-0 hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-700/50"
                                                >
                                                    <td className="px-2 py-3 font-semibold text-gray-800 dark:text-gray-100">{item.customer}</td>
                                                    <td className="px-2 py-3 text-gray-700 dark:text-gray-300">
                                                        {item.rentals} {item.rentals === 1 ? 'rental' : 'rentals'}
                                                        {/* The cylinders, or the type when none is assigned yet. */}
                                                        <span className="font-mono text-[12px] text-gray-500 dark:text-gray-400">
                                                            {' · '}
                                                            {item.tankIds.length ? item.tankIds.join(', ') : item.tankType || 'Unassigned'}
                                                            {item.moreTanks > 0 && ` +${item.moreTanks}`}
                                                        </span>
                                                    </td>
                                                    <td className="px-2 py-3 text-gray-600 dark:text-gray-400">{item.dueDate}</td>
                                                    <td className="px-2 py-3">
                                                        <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold ${chipTone}`}>
                                                            {overdue ? `${Math.abs(item.daysUntilDue)} ${Math.abs(item.daysUntilDue) === 1 ? 'day' : 'days'} overdue` : label}
                                                        </span>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                </div>

                {/* Chart Section - Exact Design */}
                {/* Rental analytics, as tables. The same three views and the
                    Daily / Weekly / Monthly scope as before, but read as figures
                    rather than a chart that collapses to nothing when a period
                    happens to be empty. */}
                <div
                    ref={chartRef}
                    className={`mb-8 rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-gray-800 ${chartVisible ? 'animate-in fade-in slide-in-from-bottom-4 duration-1000' : 'opacity-0'}`}
                >
                    <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                        <div>
                            <h3 className="text-[15px] font-bold text-gray-900 dark:text-gray-100">{chartTitle}</h3>
                            <p className="mt-0.5 text-[12.5px] text-gray-600 dark:text-gray-400">{currentTab.description}</p>
                            <p className="mt-0.5 text-[12.5px] text-gray-500 dark:text-gray-500">{chartSummary}</p>
                        </div>
                        <div className="flex flex-wrap gap-2 md:justify-end">
                            {chartTabs.map((tab) => (
                                <button
                                    key={tab.key}
                                    type="button"
                                    onClick={() => setChartView(tab.key)}
                                    className={`rounded-full px-3.5 py-1.5 text-[13px] font-medium transition ${
                                        chartView === tab.key
                                            ? 'bg-gray-900 text-white dark:bg-gray-100 dark:text-gray-900'
                                            : 'border border-gray-200 bg-white text-gray-600 hover:text-gray-900 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-400 dark:hover:text-gray-100'
                                    }`}
                                >
                                    {tab.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Scope applies to every view, not just the rental one. */}
                    <div className="mb-4 flex flex-wrap items-center gap-2">
                        {(['daily', 'weekly', 'monthly'] as const).map((period) => (
                            <button
                                key={period}
                                type="button"
                                onClick={() => setStatsPeriod(period)}
                                className={`rounded-lg px-3 py-1.5 text-[13px] font-medium capitalize transition ${
                                    statsPeriod === period
                                        ? 'bg-blue-600 text-white'
                                        : 'border border-gray-200 bg-white text-gray-600 hover:text-gray-900 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-400 dark:hover:text-gray-100'
                                }`}
                            >
                                {period}
                            </button>
                        ))}
                        {statsPeriod === 'monthly' && (
                            <input
                                type="month"
                                value={selectedMonth}
                                onChange={(event) => setSelectedMonth(event.target.value)}
                                className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-[13px] text-gray-700 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
                            />
                        )}
                    </div>

                    {chartView === 'sales' && salesChartHasData && (
                        <div className="mb-4 flex flex-wrap gap-7">
                            <div>
                                <span className="block text-xs text-gray-600 dark:text-gray-400">Total Revenue</span>
                                <span className="mt-0.5 block text-xl font-extrabold text-gray-900 dark:text-gray-100">
                                    {formatCurrency(totalSalesInChart)}
                                </span>
                            </div>
                            <div>
                                <span className="block text-xs text-gray-600 dark:text-gray-400">Average Daily Revenue</span>
                                <span className="mt-0.5 block text-xl font-extrabold text-gray-900 dark:text-gray-100">
                                    {formatCurrency(salesChart.length ? totalSalesInChart / salesChart.length : 0)}
                                    <span className="text-sm font-semibold text-gray-500 dark:text-gray-400">/day</span>
                                </span>
                            </div>
                        </div>
                    )}

                    {/* Graph first, then the same figures as a table underneath. */}
                    <div className="mb-5 h-[240px]">
                        {chartView === 'rental' ? (
                            rentalRequestsChartData.every((entry) => entry.count === 0) ? (
                                <div className="flex h-full items-center justify-center text-sm text-gray-500 dark:text-gray-400">
                                    No rental requests {scopeCaption}.
                                </div>
                            ) : (
                                <ResponsiveContainer width="100%" height="100%">
                                    <BarChart data={rentalRequestsChartData} margin={{ top: 18, right: 4, left: 4, bottom: 0 }}>
                                        <XAxis
                                            dataKey="label"
                                            axisLine={{ stroke: '#d1d5db' }}
                                            tickLine={false}
                                            tick={{ fontSize: 10.5, fill: '#9ca3af' }}
                                        />
                                        <YAxis hide />
                                        <Tooltip cursor={{ fill: 'rgba(37,99,235,0.06)' }} content={<RequestsTooltip />} />
                                        {REQUEST_STATUSES.map((status) => (
                                            <Bar key={status.key} dataKey={status.key} name={status.name} stackId="requests" fill={status.color} maxBarSize={44} />
                                        ))}
                                        {/* Empty, on top of the stack: it only carries the day's total. */}
                                        <Bar dataKey={() => 0} stackId="requests" maxBarSize={44} tooltipType="none" legendType="none">
                                            <LabelList
                                                dataKey="count"
                                                position="top"
                                                style={{ fontSize: 11, fontWeight: 700, fill: '#6b7280' }}
                                            />
                                        </Bar>
                                    </BarChart>
                                </ResponsiveContainer>
                            )
                        ) : chartView === 'sales' ? (
                            !salesChartHasData ? (
                                <div className="flex h-full items-center justify-center text-sm text-gray-500 dark:text-gray-400">
                                    No rental sales {scopeCaption}.
                                </div>
                            ) : (
                                <ResponsiveContainer width="100%" height="100%">
                                    <AreaChart data={salesChart} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                                        <CartesianGrid vertical={false} stroke="#e5e7eb" />
                                        <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fontSize: 10.5, fill: '#9ca3af' }} />
                                        <YAxis
                                            axisLine={false}
                                            tickLine={false}
                                            width={64}
                                            tick={{ fontSize: 10.5, fill: '#9ca3af' }}
                                            tickFormatter={(value) => `₱${Number(value).toLocaleString('en-PH', { maximumFractionDigits: 0 })}`}
                                        />
                                        <Tooltip formatter={(value) => formatCurrency(Number(value))} />
                                        <Area
                                            type="monotone"
                                            dataKey="amount"
                                            stroke="#2563eb"
                                            strokeWidth={2}
                                            fill="#2563eb"
                                            fillOpacity={0.1}
                                            dot={false}
                                            activeDot={{ r: 5 }}
                                        />
                                    </AreaChart>
                                </ResponsiveContainer>
                            )
                        ) : !transactionsChartHasData ? (
                            <div className="flex h-full items-center justify-center text-sm text-gray-500 dark:text-gray-400">
                                No payment transactions {scopeCaption}.
                            </div>
                        ) : (
                            <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={transactionsChart} margin={{ top: 18, right: 4, left: 4, bottom: 0 }}>
                                    <XAxis
                                        dataKey="label"
                                        axisLine={{ stroke: '#d1d5db' }}
                                        tickLine={false}
                                        tick={{ fontSize: 10.5, fill: '#9ca3af' }}
                                    />
                                    <YAxis hide />
                                    <Tooltip
                                        cursor={{ fill: 'rgba(16,185,129,0.06)' }}
                                        formatter={(value) => `${Number(value)} ${Number(value) === 1 ? 'transaction' : 'transactions'}`}
                                    />
                                    <Bar dataKey="count" fill="#059669" radius={[4, 4, 0, 0]} maxBarSize={44}>
                                        <LabelList
                                            dataKey="count"
                                            position="top"
                                            style={{ fontSize: 11, fontWeight: 700, fill: '#6b7280' }}
                                        />
                                    </Bar>
                                </BarChart>
                            </ResponsiveContainer>
                        )}
                    </div>

                    <div className="overflow-x-auto">
                        {chartView === 'rental' ? (
                            (() => {
                                const total = chartData.reduce((sum, entry) => sum + entry.value, 0);

                                return (
                                    <table className="w-full text-[13.5px]">
                                        <thead>
                                            <tr className="border-b border-gray-200 dark:border-gray-700">
                                                {['Status', 'Requests', 'Share'].map((heading, index) => (
                                                    <th
                                                        key={heading}
                                                        className={`px-2 pb-2.5 text-[11.5px] font-bold uppercase tracking-wide text-gray-400 dark:text-gray-500 ${index === 0 ? 'text-left' : 'text-right'}`}
                                                    >
                                                        {heading}
                                                    </th>
                                                ))}
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {chartData.map((entry) => (
                                                <tr key={entry.name} className="border-b border-gray-200 last:border-0 dark:border-gray-700">
                                                    <td className="px-2 py-3">
                                                        <span className="flex items-center gap-2 font-medium text-gray-800 dark:text-gray-100">
                                                            <span
                                                                className="h-2.5 w-2.5 flex-none rounded-full"
                                                                style={{ backgroundColor: entry.color }}
                                                            />
                                                            {entry.name}
                                                        </span>
                                                    </td>
                                                    <td className="px-2 py-3 text-right font-bold tabular-nums text-gray-900 dark:text-gray-100">
                                                        {entry.value}
                                                    </td>
                                                    <td className="px-2 py-3 text-right tabular-nums text-gray-600 dark:text-gray-400">
                                                        {total > 0 ? `${Math.round((entry.value / total) * 100)}%` : '—'}
                                                    </td>
                                                </tr>
                                            ))}
                                            <tr className="border-t-2 border-gray-300 dark:border-gray-600">
                                                <td className="px-2 py-3 font-bold text-gray-900 dark:text-gray-100">Total</td>
                                                <td className="px-2 py-3 text-right font-bold tabular-nums text-gray-900 dark:text-gray-100">{total}</td>
                                                <td className="px-2 py-3 text-right text-gray-400 dark:text-gray-500">—</td>
                                            </tr>
                                        </tbody>
                                    </table>
                                );
                            })()
                        ) : chartView === 'sales' ? (
                            !salesChartHasData ? (
                                <p className="py-8 text-center text-sm text-gray-500 dark:text-gray-400">
                                    No rental sales were recorded {scopeCaption}.
                                </p>
                            ) : (
                                <table className="w-full text-[13.5px]">
                                    <thead>
                                        <tr className="border-b border-gray-200 dark:border-gray-700">
                                            <th className="px-2 pb-2.5 text-left text-[11.5px] font-bold uppercase tracking-wide text-gray-400 dark:text-gray-500">Day</th>
                                            <th className="px-2 pb-2.5 text-right text-[11.5px] font-bold uppercase tracking-wide text-gray-400 dark:text-gray-500">Revenue</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {salesChart.map((entry) => (
                                            <tr key={entry.label} className="border-b border-gray-200 last:border-0 dark:border-gray-700">
                                                <td className="px-2 py-3 text-gray-700 dark:text-gray-300">{entry.label}</td>
                                                <td className="px-2 py-3 text-right font-medium tabular-nums text-gray-900 dark:text-gray-100">
                                                    {formatCurrency(entry.amount)}
                                                </td>
                                            </tr>
                                        ))}
                                        <tr className="border-t-2 border-gray-300 dark:border-gray-600">
                                            <td className="px-2 py-3 font-bold text-gray-900 dark:text-gray-100">Total</td>
                                            <td className="px-2 py-3 text-right font-bold tabular-nums text-gray-900 dark:text-gray-100">
                                                {formatCurrency(totalSalesInChart)}
                                            </td>
                                        </tr>
                                    </tbody>
                                </table>
                            )
                        ) : !transactionsChartHasData ? (
                            <p className="py-8 text-center text-sm text-gray-500 dark:text-gray-400">
                                No payment transactions were recorded {scopeCaption}.
                            </p>
                        ) : (
                            <table className="w-full text-[13.5px]">
                                <thead>
                                    <tr className="border-b border-gray-200 dark:border-gray-700">
                                        <th className="px-2 pb-2.5 text-left text-[11.5px] font-bold uppercase tracking-wide text-gray-400 dark:text-gray-500">Day</th>
                                        <th className="px-2 pb-2.5 text-right text-[11.5px] font-bold uppercase tracking-wide text-gray-400 dark:text-gray-500">Transactions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {transactionsChart.map((entry) => (
                                        <tr key={entry.label} className="border-b border-gray-200 last:border-0 dark:border-gray-700">
                                            <td className="px-2 py-3 text-gray-700 dark:text-gray-300">{entry.label}</td>
                                            <td className="px-2 py-3 text-right font-medium tabular-nums text-gray-900 dark:text-gray-100">
                                                {entry.count}
                                            </td>
                                        </tr>
                                    ))}
                                    <tr className="border-t-2 border-gray-300 dark:border-gray-600">
                                        <td className="px-2 py-3 font-bold text-gray-900 dark:text-gray-100">Total</td>
                                        <td className="px-2 py-3 text-right font-bold tabular-nums text-gray-900 dark:text-gray-100">
                                            {totalTransactionsInChart}
                                        </td>
                                    </tr>
                                </tbody>
                            </table>
                        )}
                    </div>
                </div>

            </div>

            {/* Confirm Modal */}
            <ConfirmModal
                isOpen={showConfirmModal}
                onClose={() => setShowConfirmModal(false)}
                onConfirm={() => {
                    confirmConfig.onConfirm();
                    setShowConfirmModal(false);
                }}
                title={confirmConfig.title}
                message={confirmConfig.message}
                type={confirmConfig.type}
            />

            {/* Prompt Modal */}
            <PromptModal
                isOpen={showPromptModal}
                onClose={() => setShowPromptModal(false)}
                onConfirm={(value) => {
                    promptConfig.onConfirm(value);
                    setShowPromptModal(false);
                }}
                title={promptConfig.title}
                message={promptConfig.message}
                placeholder={promptConfig.placeholder}
                type={promptConfig.type}
            />
        </AppLayout>
    );
}
