import AppLayout from '@/layouts/app-layout';
import { type BreadcrumbItem } from '@/types';
import { Head, Link } from '@inertiajs/react';
import { AlarmClock, CheckCircle, Clock, History, Package, PlusCircle } from 'lucide-react';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { useLiveRefresh } from '@/hooks/use-live-refresh';

interface RecentRental {
    id: number;
    rental_no: string;
    tank_type: string;
    quantity: number;
    requested_at: string | null;
    due_date: string | null;
    status: string;
    due_soon: boolean;
    overdue: boolean;
}

interface Stats {
    pending_requests: number;
    active_rentals: number;
    due_soon: number;
    overdue: number;
    due_soon_overdue: number;
    completed_rentals: number;
}

interface Props {
    breadcrumbs?: BreadcrumbItem[];
    firstName: string;
    recentRentals: RecentRental[];
    stats: Stats;
}

const STATUS: Record<string, { label: string; tone: string }> = {
    pending: { label: 'Pending', tone: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-200' },
    approved: { label: 'Confirmed', tone: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200' },
    preparing: { label: 'Preparing', tone: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-200' },
    in_transit: { label: 'Out for Delivery', tone: 'bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-200' },
    delivered: { label: 'Active', tone: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200' },
    completed: { label: 'Completed', tone: 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200' },
    rejected: { label: 'Declined', tone: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200' },
    canceled: { label: 'Cancelled', tone: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300' },
};

const formatDate = (value: string | null) =>
    value ? new Date(value.length === 10 ? `${value}T00:00:00` : value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—';

export default function UserDashboard({ breadcrumbs = [{ title: 'Dashboard', href: '/user/dashboard' }], firstName, recentRentals, stats }: Props) {
    useLiveRefresh(['recentRentals', 'stats'], 20_000);
    const dueDetail = [stats.due_soon ? `${stats.due_soon} due soon` : '', stats.overdue ? `${stats.overdue} overdue` : '']
        .filter(Boolean)
        .join(' · ');

    const kpis = [
        { label: 'Pending Requests', value: stats.pending_requests, icon: Clock, tone: 'border-yellow-500 bg-yellow-100 text-yellow-600 dark:bg-yellow-900/30 dark:text-yellow-400' },
        { label: 'Active Rentals', value: stats.active_rentals, icon: Package, tone: 'border-green-500 bg-green-100 text-green-600 dark:bg-green-900/30 dark:text-green-400' },
        { label: 'Due Soon / Overdue', value: stats.due_soon_overdue, icon: AlarmClock, tone: 'border-red-500 bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400', detail: dueDetail || 'Nothing due in the next 3 days' },
        { label: 'Completed Rentals', value: stats.completed_rentals, icon: CheckCircle, tone: 'border-blue-500 bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400' },
    ];

    return (
        <AppLayout>
            <Head title="Dashboard" />
            <div className="min-h-screen bg-background p-4 sm:p-6">
                <div className="flex items-center space-x-2 text-sm text-muted-foreground mb-6">
                    <Breadcrumbs breadcrumbs={breadcrumbs} />
                </div>

                <div className="mb-8">
                    <h1 className="text-3xl font-bold text-foreground mb-2">Welcome back, {firstName}!</h1>
                    <p className="text-muted-foreground">Manage your rental requests, active rentals, payments, and returns.</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
                    {kpis.map(({ label, value, icon: Icon, tone, detail }) => (
                        <div key={label} className={`bg-card rounded-xl shadow-lg p-6 border-l-4 dark:shadow-xl ${tone.split(' ')[0]}`}>
                            <div className="flex items-center justify-between gap-3">
                                <div>
                                    <p className="text-muted-foreground text-sm font-medium">{label}</p>
                                    <p className="text-2xl font-bold text-foreground">{value}</p>
                                    {detail && <p className="mt-0.5 text-xs text-muted-foreground">{detail}</p>}
                                </div>
                                <div className={`w-12 h-12 rounded-full flex flex-none items-center justify-center ${tone.split(' ').slice(1).join(' ')}`}>
                                    <Icon className="w-6 h-6" />
                                </div>
                            </div>
                        </div>
                    ))}
                </div>

                <div className="bg-card rounded-xl shadow-lg p-6 mb-8 dark:shadow-xl">
                    <h2 className="text-xl font-bold text-foreground mb-4">Quick Actions</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <Link
                            href="/user/rentals/create"
                            className="flex items-center justify-center p-4 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                        >
                            <PlusCircle className="w-5 h-5 mr-2" />
                            Request a Rental
                        </Link>
                        <Link
                            href="/user/rentals"
                            className="flex items-center justify-center p-4 border border-blue-600 text-blue-700 rounded-lg hover:bg-blue-50 transition-colors dark:text-blue-300 dark:border-blue-400 dark:hover:bg-blue-900/20"
                        >
                            <History className="w-5 h-5 mr-2" />
                            View My Rentals
                        </Link>
                    </div>
                </div>

                <div className="bg-card rounded-xl shadow-lg p-6 dark:shadow-xl">
                    <div className="flex items-center justify-between gap-3 mb-4">
                        <h2 className="text-xl font-bold text-foreground">Recent Rental Activity</h2>
                        <Link href="/user/rentals" className="text-blue-600 hover:text-blue-800 text-sm font-medium dark:text-blue-400">
                            View All
                        </Link>
                    </div>

                    {recentRentals.length > 0 ? (
                        <div className="relative overflow-x-auto">
                            <table className="w-full text-sm">
                                <thead>
                                    <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                                        <th className="py-2 pr-3 font-medium">Rental No.</th>
                                        <th className="py-2 pr-3 font-medium">Tank Type</th>
                                        <th className="py-2 pr-3 font-medium">Request Date</th>
                                        <th className="py-2 pr-3 font-medium">Due Date</th>
                                        <th className="py-2 pr-3 font-medium">Status</th>
                                        <th className="py-2 font-medium sr-only">Action</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {recentRentals.map((r) => {
                                        const status = STATUS[r.status] ?? { label: r.status, tone: 'bg-gray-100 text-gray-800' };
                                        return (
                                            <tr key={r.id} className="border-b border-border last:border-0">
                                                <td className="py-3 pr-3 font-medium text-foreground whitespace-nowrap">{r.rental_no}</td>
                                                <td className="py-3 pr-3 text-foreground">
                                                    {r.tank_type}
                                                    {r.quantity > 1 && <span className="text-muted-foreground"> × {r.quantity}</span>}
                                                </td>
                                                <td className="py-3 pr-3 text-muted-foreground whitespace-nowrap">{formatDate(r.requested_at)}</td>
                                                <td className="py-3 pr-3 whitespace-nowrap">
                                                    <span className={r.overdue ? 'font-medium text-red-600 dark:text-red-400' : r.due_soon ? 'font-medium text-amber-600 dark:text-amber-400' : 'text-muted-foreground'}>
                                                        {formatDate(r.due_date)}
                                                    </span>
                                                    {r.overdue && <span className="ml-1 text-xs text-red-600 dark:text-red-400">Overdue</span>}
                                                    {!r.overdue && r.due_soon && <span className="ml-1 text-xs text-amber-600 dark:text-amber-400">Due soon</span>}
                                                </td>
                                                <td className="py-3 pr-3">
                                                    <span className={`px-2 py-1 text-xs rounded-full whitespace-nowrap ${status.tone}`}>{status.label}</span>
                                                </td>
                                                <td className="py-3 text-right">
                                                    <Link href={`/user/rentals/${r.id}`} className="text-blue-600 hover:text-blue-800 font-medium dark:text-blue-400">
                                                        View
                                                    </Link>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    ) : (
                        <div className="text-center py-8 text-muted-foreground">
                            <Package className="w-12 h-12 mx-auto mb-3 text-muted-foreground/30" />
                            <p>No rental requests yet.</p>
                            <Link
                                href="/user/rentals/create"
                                className="mt-4 inline-block px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                            >
                                Request a Rental
                            </Link>
                        </div>
                    )}
                </div>
            </div>
        </AppLayout>
    );
}
