import AppLayout from '@/layouts/app-layout';
import { type BreadcrumbItem } from '@/types';
import { Head, router } from '@inertiajs/react';
import { useState, useEffect, useRef } from 'react';
import { Users, Package, DollarSign, TrendingUp, ShoppingCart, AlertCircle, CheckCircle, Clock, User, Calendar, Phone, ArrowLeft, ArrowRight, ArrowUp, ArrowDown, Activity, Sparkles, BarChart3, PieChart as PieChartIcon } from 'lucide-react';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, LineChart, Line } from 'recharts';
import ConfirmModal from '@/components/confirm-modal';
import PromptModal from '@/components/prompt-modal';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';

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

interface Tank {
    id: number;
    tank_id: string;
    tank_type: string;
    quantity: number;
    status: string;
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

function NoChartData({ message, hint }: { message: string; hint: string }) {
    return (
        <div className="flex h-[320px] flex-col items-center justify-center rounded-lg border border-dashed border-gray-300 dark:border-gray-600 text-center">
            <BarChart3 className="mb-3 h-10 w-10 text-gray-300 dark:text-gray-600" />
            <p className="font-medium text-gray-600 dark:text-gray-300">{message}</p>
            <p className="mt-1 max-w-xs text-sm text-gray-500 dark:text-gray-400">{hint}</p>
        </div>
    );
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
}

interface OperationsKpis {
    pendingRequests: number;
    activeRentals: number;
    dueToday: number;
    overdue: number;
    availableTanks: number;
    maintenanceTanks: number;
}

const EMPTY_OPERATIONS_KPIS: OperationsKpis = {
    pendingRequests: 0,
    activeRentals: 0,
    dueToday: 0,
    overdue: 0,
    availableTanks: 0,
    maintenanceTanks: 0,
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
    operationsKpis = EMPTY_OPERATIONS_KPIS
}: Props) {
    const [activeTab, setActiveTab] = useState('inventory');
    const [activityFilter, setActivityFilter] = useState<'latest' | 'recent'>('latest');
    const [statsPeriod, setStatsPeriod] = useState<'daily' | 'weekly' | 'monthly'>('daily');
    const [selectedMonth, setSelectedMonth] = useState<string>(new Date().toISOString().slice(0, 7)); // YYYY-MM format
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
    const [tankRef, tankVisible] = useScrollAnimation();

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

    const salesTooltipFormatter = (
        value: unknown,
        _name?: string | number,
        _item?: unknown,
        _index?: number,
    ): [string, string] => [formatCurrency(normalizeTooltipValue(value)), 'Sales'];

    const transactionsTooltipFormatter = (
        value: unknown,
        _name?: string | number,
        _item?: unknown,
        _index?: number,
    ): [string, string] => [`${formatNumber(normalizeTooltipValue(value))} transactions`, 'Transactions'];

    const totalSalesInChart = salesChart.reduce((sum, entry) => sum + entry.amount, 0);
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
    const operationsCards = [
        {
            label: 'Pending Requests',
            value: operationsKpis.pendingRequests,
            icon: Clock,
            tone: 'text-amber-600 dark:text-amber-400',
            border: 'border-amber-500',
            href: '/rentals?status=pending',
            hint: 'Waiting for review',
        },
        {
            label: 'Active Rentals',
            value: operationsKpis.activeRentals,
            icon: Package,
            tone: 'text-blue-600 dark:text-blue-400',
            border: 'border-blue-500',
            href: '/rentals?view=active',
            hint: 'Tanks currently released',
        },
        {
            label: 'Due Today',
            value: operationsKpis.dueToday,
            icon: Calendar,
            tone: 'text-indigo-600 dark:text-indigo-400',
            border: 'border-indigo-500',
            href: '/rentals?view=due_today',
            hint: 'Return date is today',
        },
        {
            label: 'Overdue',
            value: operationsKpis.overdue,
            icon: AlertCircle,
            tone: 'text-red-600 dark:text-red-400',
            border: 'border-red-500',
            href: '/rentals?view=overdue',
            hint: 'Past the return date',
        },
        {
            label: 'Available Tanks',
            value: operationsKpis.availableTanks,
            icon: CheckCircle,
            tone: 'text-green-600 dark:text-green-400',
            border: 'border-green-500',
            href: '/inventory?status=available',
            hint: 'Ready to rent out',
        },
        {
            label: 'Maintenance',
            value: operationsKpis.maintenanceTanks,
            icon: Activity,
            tone: 'text-orange-600 dark:text-orange-400',
            border: 'border-orange-500',
            href: '/inventory?status=maintenance',
            hint: 'Not currently rentable',
        },
    ];

    // Aggregated by tank type; the dashboard should not present one physical
    // Tank ID as if it were the whole stock line.
    const tankSummary = (() => {
        const byType = new Map<string, number>();
        let available = 0;
        let rented = 0;
        let maintenance = 0;
        let total = 0;

        for (const tank of tanks) {
            const qty = Number(tank.quantity) || 0;
            total += qty;
            byType.set(tank.tank_type, (byType.get(tank.tank_type) ?? 0) + qty);
            if (tank.status === 'available') available += qty;
            else if (tank.status === 'rented_out') rented += qty;
            else if (tank.status === 'maintenance') maintenance += qty;
        }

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

    const accentClass =
        chartView === 'rental' ? 'text-blue-600 dark:text-blue-400' : chartView === 'sales' ? 'text-blue-600 dark:text-blue-400' : 'text-emerald-600 dark:text-emerald-400';

    const chartAccent =
        chartView === 'rental'
            ? scopeLabel
            : chartView === 'sales'
            ? `${formatCurrency(totalSalesInChart)} total`
            : `${formatNumber(totalTransactionsInChart)} transactions`;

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
            : `${formatNumber(
                  rentalStats.pending + rentalStats.approved + rentalStats.rejected,
              )} total requests`;

    // Show all activities (no date filtering)
    const filteredActivities = activities.filter(activity => {
        return true; // Show all activities
    });

    // Calculate pagination
    const totalPages = Math.ceil(filteredActivities.length / itemsPerPage);
    const startIndex = (activityPage - 1) * itemsPerPage;
    const paginatedActivities = filteredActivities.slice(startIndex, startIndex + itemsPerPage);

    // Prepare chart data using real rental stats only
    // A request ends at Approved, Declined or Cancelled. "Completed" belongs to
    // the rental lifecycle, so it is no longer shown as a request status.
    const chartData = [
        { name: 'Pending', value: rentalStats.pending || 0, color: '#38bdf8' },
        { name: 'Approved', value: rentalStats.approved || 0, color: '#22c55e' },
        { name: 'Declined', value: rentalStats.rejected || 0, color: '#f97316' },
    ];

    // Debug: Log chart data to console
    console.log('Chart Data:', chartData);
    console.log('Rental Stats:', rentalStats);
    console.log('Stats Period:', statsPeriod);
    console.log('Pending Count:', rentalStats?.pending);
    console.log('Approved Count:', rentalStats?.approved);
    console.log('Rejected Count:', rentalStats?.rejected);
    console.log('Completed Count:', rentalStats?.completed);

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

    // Fetch statistics based on selected period
    useEffect(() => {
        const url = new URL(window.location.href);
        url.searchParams.set('period', statsPeriod);
        if (statsPeriod === 'monthly') {
            url.searchParams.set('month', selectedMonth);
        }
        router.get(url.pathname + url.search, {}, {
            preserveState: true,
            onSuccess: (page: any) => {
                if (page.props.rentalStats) {
                    setRentalStats(page.props.rentalStats);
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
            <div className="min-h-screen w-full max-w-none bg-gray-50 dark:bg-gray-900 p-4 sm:p-6">
                {/* Breadcrumbs */}
                <div className="flex items-center space-x-2 text-sm text-muted-foreground mb-6">
                    <Breadcrumbs breadcrumbs={breadcrumbs} />
                </div>
                {/* Header */}
                <div ref={headerRef} className={`mb-8 ${headerVisible ? 'animate-in fade-in slide-in-from-bottom-4 duration-1000' : 'opacity-0'}`}>
                    <h1 className="text-3xl font-bold text-gray-800 dark:text-gray-100 mb-2">Admin Dashboard</h1>
                    <p className="text-gray-600 dark:text-gray-400">Welcome to MV Oxygen Trading Management System</p>
                </div>

                {/* Operational KPIs. Every card is a link: the number answers
                    "how many", the click answers "which ones". */}
                <div className="mb-8 grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
                    {operationsCards.map((card) => (
                        <button
                            key={card.label}
                            type="button"
                            onClick={() => router.visit(card.href)}
                            title={card.hint}
                            className={`group flex flex-col items-start rounded-xl border-l-4 bg-white dark:bg-gray-800 p-4 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${card.border}`}
                        >
                            <div className="flex w-full items-start justify-between gap-2">
                                <p className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
                                    {card.label}
                                </p>
                                <card.icon className={`h-4 w-4 flex-none ${card.tone}`} />
                            </div>
                            <p className={`mt-2 text-3xl font-bold ${card.value > 0 ? card.tone : 'text-gray-400 dark:text-gray-500'}`}>
                                {formatNumber(card.value)}
                            </p>
                            <span className="mt-1 text-xs text-gray-500 dark:text-gray-400 group-hover:text-blue-600 dark:group-hover:text-blue-400">
                                {card.hint}
                            </span>
                        </button>
                    ))}
                </div>

                {/* Pending Requests Alert */}
                {pendingRentalRequests.length > 0 && (
                    <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-xl p-6 mb-8 animate-in fade-in slide-in-from-top-4 duration-700">
                        <div className="flex items-center justify-between mb-4">
                            <div className="flex items-center gap-3">
                                <div className="w-12 h-12 bg-blue-100 dark:bg-blue-900/40 rounded-full flex items-center justify-center">
                                    <AlertCircle className="w-6 h-6 text-blue-600 dark:text-blue-400" />
                                </div>
                                <div>
                                    <h3 className="text-lg font-semibold text-blue-800 dark:text-blue-300">
                                        Pending Rental Requests: {pendingRentalRequests.length}
                                    </h3>
                                    <p className="text-blue-700 dark:text-blue-400 text-sm">
                                        {pendingRentalRequests.length} request{pendingRentalRequests.length === 1 ? '' : 's'}
                                        {oldestPendingDays > 0
                                            ? ` • oldest waiting ${oldestPendingDays} day${oldestPendingDays === 1 ? '' : 's'}`
                                            : ' • oldest submitted today'}
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => router.visit(route('rentals.index', { status: 'pending' }))}
                                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors flex items-center gap-2"
                            >
                                <Clock className="w-4 h-4" />
                                Review Pending Requests
                            </button>
                        </div>
                        
                        {/* Quick Preview of Pending Requests */}
                        <div className="space-y-3">
                            {pendingRentalRequests.slice(0, 3).map((request) => (
                                <div key={request.id} className="bg-white dark:bg-gray-800 rounded-lg p-3 border border-blue-200 dark:border-blue-800 hover:shadow-sm transition-shadow">
                                    <div className="flex flex-wrap items-start justify-between gap-3">
                                        <div className="min-w-0 flex-1">
                                            <div className="flex items-center gap-2 mb-2">
                                                <User className="w-4 h-4 text-gray-500 dark:text-gray-400" />
                                                <span className="font-medium text-gray-800 dark:text-gray-100 text-sm">{request.customer.name}</span>
                                                <span className="px-2 py-0.5 text-xs rounded-full bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-300">Pending</span>
                                            </div>
                                            <div className="grid grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-1.5 text-xs text-gray-600 dark:text-gray-400">
                                                <div>
                                                    <span className="block text-[10px] uppercase tracking-wide text-gray-400 dark:text-gray-500">Tank Type</span>
                                                    {request.tank_type} ({request.quantity})
                                                </div>
                                                <div>
                                                    <span className="block text-[10px] uppercase tracking-wide text-gray-400 dark:text-gray-500">Rental Period</span>
                                                    {formatShortDate(request.start_date)} – {formatShortDate(request.end_date)}
                                                </div>
                                                <div>
                                                    <span className="block text-[10px] uppercase tracking-wide text-gray-400 dark:text-gray-500">Submitted</span>
                                                    {formatShortDate(request.created_at)}
                                                </div>
                                                <div>
                                                    <span className="block text-[10px] uppercase tracking-wide text-gray-400 dark:text-gray-500">Waiting Time</span>
                                                    <span className={waitingDays(request.created_at) >= 3 ? 'font-semibold text-red-600 dark:text-red-400' : ''}>
                                                        {describeWaiting(request.created_at)}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>
                                        {/* Approving or declining is a decision made on the request itself,
                                            not a one-click action from a summary row. */}
                                        <button
                                            type="button"
                                            onClick={() => router.visit(route('rentals.show', request.id))}
                                            className="flex-none rounded-lg border border-blue-300 dark:border-blue-700 px-3 py-2 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-900/30 transition-colors"
                                        >
                                            Review Request
                                        </button>
                                    </div>
                                </div>
                            ))}
                            {pendingRentalRequests.length > 3 && (
                                <div className="text-center">
                                    <button
                                        onClick={() => setActiveTab('pending')}
                                        className="text-blue-700 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 text-sm font-medium"
                                    >
                                        View all {pendingRentalRequests.length} pending requests →
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {/* Chart Section - Exact Design */}
                <div ref={chartRef} className={`bg-[#f5f5f5] rounded-xl shadow-lg overflow-hidden mb-8 p-4 sm:p-8 ${chartVisible ? 'animate-in fade-in slide-in-from-bottom-4 duration-1000' : 'opacity-0'}`}>
                    {/* Header */}
                    <div className="mb-8 flex flex-col gap-6 md:flex-row md:items-start md:justify-between">
                        <div>
                            <div className="text-[28px] font-bold text-black uppercase tracking-wide">{chartTitle}</div>
                            {chartView !== 'rental' && (
                                <div className={`text-[24px] font-bold ${accentClass}`}>{chartAccent}</div>
                            )}
                            <p className="mt-3 text-sm text-gray-600 dark:text-gray-400">{currentTab.description}</p>
                            <p className="mt-1 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">{chartSummary}</p>
                        </div>
                        <div className="flex flex-col items-start gap-3 md:items-end">
                            <div className="flex flex-wrap justify-end gap-2">
                                {chartTabs.map((tab) => (
                                    <button
                                        key={tab.key}
                                        type="button"
                                        onClick={() => setChartView(tab.key)}
                                        className={`rounded-full px-4 py-1.5 text-sm font-medium transition ${
                                            chartView === tab.key
                                                ? 'bg-black text-white shadow'
                                                : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:text-black border border-gray-200 dark:border-gray-700'
                                        }`}
                                    >
                                        {tab.label}
                                    </button>
                                ))}
                            </div>
                        </div>
                    </div>

                    {/* Period Selector (Rental only) */}
                    {chartView === 'rental' && (
                        <div className="mb-6 flex flex-wrap items-center gap-3">
                            {statsPeriod === 'monthly' && (
                                <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                        <button className="flex items-center justify-between w-44 text-sm border border-gray-400 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-blue-400 cursor-pointer">
                                            <span>
                                                {new Date(selectedMonth + '-01').toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
                                            </span>
                                            <Calendar className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                                        </button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent className="w-44 max-h-[300px] overflow-y-auto bg-white dark:bg-gray-800" align="start">
                                        {Array.from({ length: 12 }, (_, i) => {
                                            const d = new Date();
                                            d.setDate(1); // Fix month calculation edge cases
                                            d.setMonth(new Date().getMonth() - i);
                                            const year = d.getFullYear();
                                            const month = String(d.getMonth() + 1).padStart(2, '0');
                                            const value = `${year}-${month}`;
                                            const label = d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
                                            
                                            return (
                                                <DropdownMenuItem
                                                    key={value}
                                                    onClick={() => setSelectedMonth(value)}
                                                    className={`cursor-pointer ${selectedMonth === value ? "bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 font-medium" : ""}`}
                                                >
                                                    {label}
                                                </DropdownMenuItem>
                                            );
                                        })}
                                    </DropdownMenuContent>
                                </DropdownMenu>
                            )}
                            <div className="flex flex-wrap space-x-1 bg-white dark:bg-gray-800 rounded-lg p-1 border border-gray-300 dark:border-gray-700">
                                <button
                                    onClick={() => setStatsPeriod('daily')}
                                        className={`px-3 py-2 text-sm rounded-md transition-colors sm:px-4 ${
                                        statsPeriod === 'daily'
                                            ? 'bg-black text-white font-semibold'
                                            : 'text-gray-600 dark:text-gray-400 hover:text-black'
                                    }`}
                                >
                                    Daily
                                </button>
                                <button
                                    onClick={() => setStatsPeriod('weekly')}
                                        className={`px-3 py-2 text-sm rounded-md transition-colors sm:px-4 ${
                                        statsPeriod === 'weekly'
                                            ? 'bg-black text-white font-semibold'
                                            : 'text-gray-600 dark:text-gray-400 hover:text-black'
                                    }`}
                                >
                                    Weekly
                                </button>
                                <button
                                    onClick={() => setStatsPeriod('monthly')}
                                        className={`px-3 py-2 text-sm rounded-md transition-colors sm:px-4 ${
                                        statsPeriod === 'monthly'
                                            ? 'bg-black text-white font-semibold'
                                            : 'text-gray-600 dark:text-gray-400 hover:text-black'
                                    }`}
                                >
                                    Monthly
                                </button>
                            </div>
                        </div>
                    )}

                    {/* Chart Area */}
                    <div className="overflow-x-auto pb-2">
                    {chartView === 'rental' ? (
                        <div className="flex min-w-[620px] flex-col gap-8 lg:flex-row lg:items-start lg:gap-10">
                            <div className="flex flex-1 items-end gap-8">
                                {/* Y-Axis */}
                                <div className="flex h-[360px] flex-col justify-between pr-4">
                                    <div className="w-[20px] border-l-2 border-b-2 border-black"></div>
                                    <div className="w-[20px] border-l-2 border-b-2 border-black"></div>
                                    <div className="w-[20px] border-l-2 border-b-2 border-black"></div>
                                    <div className="w-[20px] border-l-2 border-b-2 border-black"></div>
                                    <div className="w-[20px] border-l-2 border-b-2 border-black"></div>
                                </div>

                                {/* Bars */}
                                <div className="flex h-[360px] flex-1 items-end justify-around gap-8">
                                    {(() => {
                                        const maxValue = Math.max(...chartData.map(d => d.value), 1);
                                        const totalValue = chartData.reduce((sum, d) => sum + d.value, 0);

                                        const gradientMap: Record<string, { top: string; bottom: string }> = {
                                            Pending: { top: '#e0f2fe', bottom: '#38bdf8' },
                                            Approved: { top: '#dcfce7', bottom: '#16a34a' },
                                            Declined: { top: '#fee2e2', bottom: '#f97316' },
                                        };

                                        return chartData.map((entry, index) => {
                                            const percentage = totalValue > 0 ? Math.round((entry.value / totalValue) * 100) : 0;
                                            const barHeight = (entry.value / maxValue) * 280;

                                            const gradient = gradientMap[entry.name] ?? gradientMap.Pending;

                                            return (
                                                <div
                                                    key={index}
                                                    className="flex flex-col items-center"
                                                    style={{ animation: chartVisible ? `slideUp 0.8s ease-out ${index * 0.15}s both` : 'none' }}
                                                >
                                                    {/* Count leads; the share is secondary */}
                                                    <div className="text-[40px] font-bold leading-none text-black">
                                                        {entry.value}
                                                    </div>
                                                    <div className="mb-2 text-[14px] font-medium text-gray-600">
                                                        {percentage}% of requests
                                                    </div>

                                                    {/* Quarter Label */}
                                                    <div className="mb-3 text-[18px] font-bold text-black">
                                                        {entry.name}
                                                    </div>

                                                    {/* Bar - Flat, no border radius */}
                                                    <div
                                                        className="relative flex w-[120px] flex-col justify-end"
                                                        style={{
                                                            height: `${barHeight}px`,
                                                            background: `linear-gradient(to top, ${gradient.bottom}, ${gradient.top})`,
                                                            borderRadius: '0',
                                                        }}
                                                    >
                                                        {/* Icon at bottom center */}
                                                        <div className="absolute bottom-4 left-1/2 w-full -translate-x-1/2 transform text-center">
                                                            {index === 0 && <TrendingUp className="mx-auto h-10 w-10 text-white opacity-80" />}
                                                            {index === 1 && <BarChart3 className="mx-auto h-10 w-10 text-white opacity-80" />}
                                                            {index === 2 && <Sparkles className="mx-auto h-10 w-10 text-white opacity-80" />}
                                                            {index === 3 && <Activity className="mx-auto h-10 w-10 text-white opacity-80" />}
                                                        </div>
                                                    </div>
                                                </div>
                                            );
                                        });
                                    })()}
                                </div>
                            </div>

                            {/* Indicators */}
                            <div className="flex min-w-[220px] flex-col gap-4">
                                {chartData.map((entry, index) => {
                                    const previousValue = index > 0 ? chartData[index - 1].value : 0;
                                    const isUp = entry.value >= previousValue;

                                    return (
                                        <div
                                            key={index}
                                            className="flex items-center justify-between gap-4 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-4 py-3 shadow-sm"
                                            style={{ borderLeft: `6px solid ${entry.color}` }}
                                        >
                                            <div>
                                                <div className="text-base font-semibold text-gray-800 dark:text-gray-100">{entry.name}</div>
                                                <div className="text-sm text-gray-500 dark:text-gray-400">
                                                    {entry.value} {entry.value === 1 ? 'request' : 'requests'}
                                                </div>
                                            </div>
                                            <div
                                                className="flex h-8 w-8 items-center justify-center rounded-full"
                                                style={{ backgroundColor: isUp ? '#059669' : '#dc2626' }}
                                            >
                                                {isUp ? (
                                                    <ArrowUp className="h-4 w-4 text-white" />
                                                ) : (
                                                    <ArrowDown className="h-4 w-4 text-white" />
                                                )}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    ) : chartView === 'sales' ? (
                        <div className="space-y-6">
                            <div className="rounded-xl border border-blue-100 dark:border-blue-900/50 bg-white dark:bg-gray-800 p-6 shadow-sm">
                                <div className="h-[320px]">
                                    {!salesChartHasData ? (
                                        <NoChartData
                                            message="No data for the selected period"
                                            hint={`No rental sales were recorded ${scopeCaption}. Pick a different period, or record a payment to see it here.`}
                                        />
                                    ) : (
                                    <ResponsiveContainer width="100%" height="100%">
                                        <LineChart data={salesChart}>
                                            <CartesianGrid strokeDasharray="4 4" stroke="#e5e7eb" />
                                            <XAxis dataKey="label" stroke="#4b5563" tickLine={false} />
                                            <YAxis
                                            stroke="#4b5563"
                                            tickLine={false}
                                            tickFormatter={(value) =>
                                                `₱${Number(value).toLocaleString('en-PH', { maximumFractionDigits: 0 })}`
                                            }
                                        />
                                            <Tooltip formatter={salesTooltipFormatter} labelFormatter={(label) => `Day: ${label}`} />
                                            <Line
                                                type="monotone"
                                                dataKey="amount"
                                                stroke="#2563eb"
                                                strokeWidth={3}
                                                dot={{ stroke: '#1d4ed8', strokeWidth: 2, r: 4 }}
                                                activeDot={{ r: 6 }}
                                            />
                                        </LineChart>
                                    </ResponsiveContainer>
                                    )}
                                </div>
                            </div>

                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                                <div className="rounded-lg border border-blue-100 dark:border-blue-900/50 bg-blue-50/60 dark:bg-blue-900/20 p-4">
                                    <p className="text-xs font-medium uppercase tracking-wide text-blue-700 dark:text-blue-400">
                                        Total 7-Day Revenue
                                    </p>
                                    <p className="mt-2 text-2xl font-bold text-blue-900 dark:text-blue-100">{formatCurrency(totalSalesInChart)}</p>
                                    <p className="text-xs text-blue-600 dark:text-blue-400">All recorded sales across the selected window.</p>
                                </div>
                                <div className="rounded-lg border border-blue-100 dark:border-blue-900/50 bg-blue-50/40 dark:bg-blue-900/10 p-4">
                                    <p className="text-xs font-medium uppercase tracking-wide text-blue-700 dark:text-blue-400">Best Day</p>
                                    <p className="mt-2 text-2xl font-bold text-blue-900 dark:text-blue-100">{bestSalesDay.label}</p>
                                    <p className="text-xs text-blue-600 dark:text-blue-400">{formatCurrency(bestSalesDay.amount)} in revenue.</p>
                                </div>
                                <div className="rounded-lg border border-blue-100 dark:border-blue-900/50 bg-blue-50/40 dark:bg-blue-900/10 p-4">
                                    <p className="text-xs font-medium uppercase tracking-wide text-blue-700 dark:text-blue-400">
                                        Average Daily Sales
                                    </p>
                                    <p className="mt-2 text-2xl font-bold text-blue-900 dark:text-blue-100">
                                        {formatCurrency(salesChart.length ? Math.round(totalSalesInChart / salesChart.length) : 0)}
                                    </p>
                                    <p className="text-xs text-blue-600 dark:text-blue-400">Based on the most recent seven days.</p>
                                </div>
                            </div>
                        </div>
                    ) : (
                        <div className="space-y-6">
                            <div className="rounded-xl border border-emerald-100 dark:border-emerald-900/50 bg-white dark:bg-gray-800 p-6 shadow-sm">
                                <div className="h-[320px]">
                                    {!transactionsChartHasData ? (
                                        <NoChartData
                                            message="No data for the selected period"
                                            hint={`No payment transactions were completed ${scopeCaption}. Pick a different period to look further back.`}
                                        />
                                    ) : (
                                    <ResponsiveContainer width="100%" height="100%">
                                        <BarChart data={transactionsChart}>
                                            <CartesianGrid strokeDasharray="4 4" stroke="#e5e7eb" />
                                            <XAxis dataKey="label" stroke="#047857" tickLine={false} />
                                            <YAxis stroke="#047857" allowDecimals={false} tickLine={false} />
                                            <Tooltip formatter={transactionsTooltipFormatter} labelFormatter={(label) => `Day: ${label}`} />
                                            <Bar dataKey="count" radius={[6, 6, 0, 0]} fill="#10b981" />
                                        </BarChart>
                                    </ResponsiveContainer>
                                    )}
                                </div>
                            </div>

                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                                <div className="rounded-lg border border-emerald-100 dark:border-emerald-900/50 bg-emerald-50/60 dark:bg-emerald-900/20 p-4">
                                    <p className="text-xs font-medium uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                                        Total Transactions
                                    </p>
                                    <p className="mt-2 text-2xl font-bold text-emerald-900 dark:text-emerald-100">{formatNumber(totalTransactionsInChart)}</p>
                                    <p className="text-xs text-emerald-600 dark:text-emerald-400">Combined activity across the last seven days.</p>
                                </div>
                                <div className="rounded-lg border border-emerald-100 dark:border-emerald-900/50 bg-emerald-50/40 dark:bg-emerald-900/10 p-4">
                                    <p className="text-xs font-medium uppercase tracking-wide text-emerald-700 dark:text-emerald-400">Peak Day</p>
                                    <p className="mt-2 text-2xl font-bold text-emerald-900 dark:text-emerald-100">{busiestTransactionsDay.label}</p>
                                    <p className="text-xs text-emerald-600 dark:text-emerald-400">
                                        {formatNumber(busiestTransactionsDay.count)} transactions recorded.
                                    </p>
                                </div>
                                <div className="rounded-lg border border-emerald-100 dark:border-emerald-900/50 bg-emerald-50/40 dark:bg-emerald-900/10 p-4">
                                    <p className="text-xs font-medium uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                                        Average Daily Volume
                                    </p>
                                    <p className="mt-2 text-2xl font-bold text-emerald-900 dark:text-emerald-100">{formatNumber(averageTransactions)}</p>
                                    <p className="text-xs text-emerald-600 dark:text-emerald-400">Per-day average based on the selected range.</p>
                                </div>
                                <div className="rounded-lg border border-emerald-100 dark:border-emerald-900/50 bg-emerald-50/40 dark:bg-emerald-900/10 p-4">
                                    <p className="text-xs font-medium uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                                        Most Recent Day
                                    </p>
                                    <p className="mt-2 text-2xl font-bold text-emerald-900 dark:text-emerald-100">{formatNumber(latestTransactionsCount)}</p>
                                    <p className="text-xs text-emerald-600 dark:text-emerald-400">The latest day measured in this range.</p>
                                </div>
                            </div>
                        </div>
                    )}
                    </div>

                    {/* Bottom Line */}
                    {chartView === 'rental' && <div className="mt-8 border-t-2 border-black"></div>}

                    <style>{`
                        @keyframes slideUp {
                            from {
                                opacity: 0;
                                transform: translateY(40px);
                            }
                            to {
                                opacity: 1;
                                transform: translateY(0);
                            }
                        }
                    `}</style>
                </div>

                {/* Daily Sales */}
                {/* <div className={`bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6 ${chartVisible ? 'animate-in fade-in slide-in-from-bottom-4 duration-1000' : 'opacity-0'}`}>
                    <div className="mb-6">
                        <h2 className="text-xl font-bold text-gray-800 dark:text-gray-100">Daily Sales</h2>
                        <p className="text-sm text-gray-500 dark:text-gray-400">Today's sales performance</p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div className="bg-gradient-to-br from-green-50 to-emerald-50 rounded-xl p-6 border border-green-100">
                            <div className="flex items-center justify-between">
                                <div>
                                    <p className="text-sm font-medium text-green-600">Total Sales</p>
                                    <p className="text-2xl font-bold text-green-700">
                                        ₱{dailySales.total.toLocaleString()}
                                    </p>
                                </div>
                                <div className="w-12 h-12 bg-green-100 rounded-full flex items-center justify-center">
                                    <span className="text-green-600 font-bold text-xl">₱</span>
                                </div>
                            </div>
                        </div>

                        <div className="bg-gradient-to-br from-blue-50 to-indigo-50 rounded-xl p-6 border border-blue-100">
                            <div className="flex items-center justify-between">
                                <div>
                                    <p className="text-sm font-medium text-blue-600 dark:text-blue-400">Total Transactions</p>
                                    <p className="text-2xl font-bold text-blue-700 dark:text-blue-400">
                                        {dailySales.count}
                                    </p>
                                </div>
                                <div className="w-12 h-12 bg-blue-100 rounded-full flex items-center justify-center">
                                    <svg className="w-6 h-6 text-blue-600 dark:text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" />
                                    </svg>
                                </div>
                            </div>
                        </div>
                    </div>
                </div> */}

                
                {/* Tank Inventory */}
                <div ref={tankRef} className={`bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6 ${tankVisible ? 'animate-in fade-in slide-in-from-bottom-4 duration-1000' : 'opacity-0'}`}>
                    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <h2 className="text-xl font-bold text-gray-800 dark:text-gray-100">Tank Availability</h2>
                            <p className="text-sm text-gray-500 dark:text-gray-400">
                                Summary by tank type. The full asset list lives in Inventory.
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={() => router.visit('/inventory')}
                            className="rounded-lg border border-gray-300 dark:border-gray-600 px-4 py-2 text-sm font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
                        >
                            Open Inventory
                        </button>
                    </div>

                    {tanks.length === 0 ? (
                        <div className="py-10 text-center text-gray-500 dark:text-gray-400">
                            <Package className="w-12 h-12 mx-auto mb-3 text-gray-300" />
                            <p>No tanks found in inventory.</p>
                        </div>
                    ) : (
                        <>
                            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
                                {[
                                    { label: 'Total Tanks', value: tankSummary.total, tone: 'text-gray-900 dark:text-gray-100' },
                                    { label: 'Available', value: tankSummary.available, tone: 'text-green-600 dark:text-green-400' },
                                    { label: 'Rented Out', value: tankSummary.rented, tone: 'text-blue-600 dark:text-blue-400' },
                                    { label: 'Maintenance', value: tankSummary.maintenance, tone: 'text-red-600 dark:text-red-400' },
                                ].map((kpi) => (
                                    <div
                                        key={kpi.label}
                                        className="rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 p-4"
                                    >
                                        <p className="text-xs uppercase tracking-wide text-gray-500 dark:text-gray-400">{kpi.label}</p>
                                        <p className={`mt-1 text-3xl font-bold ${kpi.tone}`}>{kpi.value}</p>
                                    </div>
                                ))}
                            </div>

                            {/* Counts belong to a tank type, not to one physical Tank ID. */}
                            <div className="space-y-2">
                                {tankSummary.byType.map((row) => (
                                    <div
                                        key={row.type}
                                        className="flex items-center justify-between rounded-lg border border-gray-200 dark:border-gray-700 px-4 py-3"
                                    >
                                        <span className="font-medium text-gray-800 dark:text-gray-100">{row.type}</span>
                                        <span className="text-sm text-gray-600 dark:text-gray-400">
                                            {row.quantity} {row.quantity === 1 ? 'cylinder' : 'cylinders'}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </>
                    )}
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
