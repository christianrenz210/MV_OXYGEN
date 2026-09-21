import AppLayout from '@/layouts/app-layout';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { type BreadcrumbItem } from '@/types';
import { Head, Link, router } from '@inertiajs/react';
import { ArrowLeft, Mail, Phone, MapPin, Package, AlertCircle, Clock } from 'lucide-react';

interface RentalRequest {
    id: number;
    tank_type: string;
    assigned_tank_id: string | null;
    quantity: number;
    status: string;
    start_date: string | null;
    end_date: string | null;
    created_at: string;
}

interface Transaction {
    id: number;
    tank_id: string;
    physical_tank_id: string | null;
    transaction_type: string;
    transaction_date: string;
}

interface StatusChange {
    id: number;
    description: string;
    created_at: string;
    user_name?: string;
}

interface Customer {
    id: number;
    name: string;
    contact_number: string;
    address: string;
    status: string;
    total_rentals: number;
    created_at: string;
    user?: { id: number; email: string; phone: string | null; role: string; status: string } | null;
    rental_requests?: RentalRequest[];
    transactions?: Transaction[];
}

interface Props {
    customer: Customer;
    statusHistory?: StatusChange[];
    breadcrumbs?: BreadcrumbItem[];
}

const ACTIVE_STATUSES = ['approved', 'preparing', 'in_transit', 'delivered'];

const STATUS_TONE: Record<string, string> = {
    active: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300',
    inactive: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
    archived: 'bg-gray-200 text-gray-700 dark:bg-gray-700 dark:text-gray-300',
};

const formatDate = (value: string | null) =>
    value ? new Date(value).toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric' }) : '—';

export default function CustomerShow({ customer, statusHistory = [], breadcrumbs = [] }: Props) {
    const rentals = customer.rental_requests ?? [];
    const transactions = customer.transactions ?? [];

    const activeCount = rentals.filter((r) => ACTIVE_STATUSES.includes(r.status)).length;
    const overdueCount = rentals.filter(
        (r) => ACTIVE_STATUSES.includes(r.status) && r.end_date && new Date(r.end_date) < new Date(),
    ).length;

    return (
        <AppLayout>
            <Head title={`${customer.name} — Customer`} />

            <div className="min-h-screen w-full bg-gray-50 p-4 dark:bg-gray-900 sm:p-6">
                <div className="mb-6 flex items-center gap-2 text-sm text-muted-foreground">
                    <Breadcrumbs breadcrumbs={breadcrumbs} />
                </div>

                <button
                    type="button"
                    onClick={() => router.visit('/customer')}
                    className="mb-5 inline-flex items-center gap-2 text-sm font-medium text-blue-600 hover:underline dark:text-blue-400"
                >
                    <ArrowLeft className="h-4 w-4" />
                    Back to Customers
                </button>

                {/* Identity */}
                <div className="mb-5 rounded-2xl border border-gray-200 bg-white p-6 dark:border-gray-700 dark:bg-gray-800">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                        <div>
                            <div className="flex items-center gap-3">
                                <h1 className="text-2xl font-extrabold tracking-tight text-gray-900 dark:text-gray-100">
                                    {customer.name}
                                </h1>
                                <span
                                    className={`rounded-full px-2.5 py-1 text-xs font-bold capitalize ${
                                        STATUS_TONE[customer.status] ?? STATUS_TONE.archived
                                    }`}
                                >
                                    {customer.status}
                                </span>
                                {overdueCount > 0 && (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-1 text-xs font-bold text-red-700 dark:bg-red-900/40 dark:text-red-300">
                                        <AlertCircle className="h-3 w-3" />
                                        {overdueCount} overdue
                                    </span>
                                )}
                            </div>
                            <p className="mt-1 text-sm tabular-nums text-gray-500 dark:text-gray-400">
                                Customer ID #{String(customer.id).padStart(4, '0')} · Joined {formatDate(customer.created_at)}
                            </p>
                        </div>
                    </div>

                    <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
                        <div className="flex items-start gap-2.5 text-sm">
                            <Mail className="mt-0.5 h-4 w-4 flex-none text-gray-400" />
                            <span className="text-gray-700 dark:text-gray-300">
                                {customer.user?.email ?? <span className="italic text-gray-400">No account</span>}
                            </span>
                        </div>
                        <div className="flex items-start gap-2.5 text-sm">
                            <Phone className="mt-0.5 h-4 w-4 flex-none text-gray-400" />
                            <span className="text-gray-700 dark:text-gray-300">{customer.contact_number || '—'}</span>
                        </div>
                        <div className="flex items-start gap-2.5 text-sm">
                            <MapPin className="mt-0.5 h-4 w-4 flex-none text-gray-400" />
                            <span className="text-gray-700 dark:text-gray-300">{customer.address || '—'}</span>
                        </div>
                    </div>
                </div>

                {/* Counts */}
                <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
                    {[
                        { label: 'Total Rentals', value: customer.total_rentals, tone: 'text-gray-900 dark:text-gray-100' },
                        { label: 'Active Rentals', value: activeCount, tone: 'text-blue-600 dark:text-blue-400' },
                        { label: 'Overdue', value: overdueCount, tone: overdueCount > 0 ? 'text-red-600 dark:text-red-400' : 'text-gray-400' },
                    ].map((kpi) => (
                        <div key={kpi.label} className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
                            <p className="text-[13px] text-gray-600 dark:text-gray-400">{kpi.label}</p>
                            <p className={`mt-1 text-[28px] font-extrabold leading-none ${kpi.tone}`}>{kpi.value}</p>
                        </div>
                    ))}
                </div>

                {/* Rental history */}
                <div className="mb-5 rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-gray-800">
                    <h2 className="text-[15px] font-bold text-gray-900 dark:text-gray-100">Rental History</h2>
                    <p className="mt-0.5 text-[12.5px] text-gray-600 dark:text-gray-400">
                        Every rental request this customer has submitted.
                    </p>

                    {rentals.length === 0 ? (
                        <div className="py-8 text-center text-sm text-gray-500 dark:text-gray-400">
                            <Package className="mx-auto mb-2 h-8 w-8 text-gray-300 dark:text-gray-600" />
                            This customer has no rental records yet.
                        </div>
                    ) : (
                        <div className="mt-3 overflow-x-auto">
                            <table className="w-full text-[13.5px]">
                                <thead>
                                    <tr className="border-b border-gray-200 dark:border-gray-700">
                                        {['Tank Type', 'Tank ID', 'Rental Period', 'Submitted', 'Status'].map((h) => (
                                            <th key={h} className="px-2 pb-2.5 text-left text-[11.5px] font-bold uppercase tracking-wide text-gray-400 dark:text-gray-500">
                                                {h}
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {rentals.map((rental) => (
                                        <tr
                                            key={rental.id}
                                            onClick={() => router.visit(`/rentals/${rental.id}`)}
                                            className="cursor-pointer border-b border-gray-200 last:border-0 hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-700/50"
                                        >
                                            <td className="px-2 py-3 font-medium text-gray-800 dark:text-gray-100">
                                                {rental.tank_type} {rental.quantity > 1 && `(${rental.quantity})`}
                                            </td>
                                            <td className="px-2 py-3 tabular-nums text-gray-600 dark:text-gray-400">
                                                {rental.assigned_tank_id ?? <span className="italic">Unassigned</span>}
                                            </td>
                                            <td className="px-2 py-3 text-gray-600 dark:text-gray-400">
                                                {formatDate(rental.start_date)} – {formatDate(rental.end_date)}
                                            </td>
                                            <td className="px-2 py-3 text-gray-600 dark:text-gray-400">{formatDate(rental.created_at)}</td>
                                            <td className="px-2 py-3">
                                                <span className="inline-block rounded-full bg-gray-100 px-2.5 py-1 text-xs font-bold capitalize text-gray-700 dark:bg-gray-700 dark:text-gray-300">
                                                    {rental.status.replace('_', ' ')}
                                                </span>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>

                <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                    {/* Recent rental activity */}
                    <div className="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-gray-800">
                        <h2 className="text-[15px] font-bold text-gray-900 dark:text-gray-100">Recent Rental Activity</h2>
                        <p className="mt-0.5 text-[12.5px] text-gray-600 dark:text-gray-400">Tanks released to and returned by this customer.</p>

                        {transactions.length === 0 ? (
                            <p className="py-8 text-center text-sm text-gray-500 dark:text-gray-400">No activity recorded yet.</p>
                        ) : (
                            <div className="mt-3 overflow-x-auto">
                                <table className="w-full text-[13.5px]">
                                    <thead>
                                        <tr className="border-b border-gray-200 dark:border-gray-700">
                                            {['Tank ID', 'Tank Type', 'Rental Status', 'Date'].map((h) => (
                                                <th key={h} className="px-2 pb-2.5 text-left text-[11.5px] font-bold uppercase tracking-wide text-gray-400 dark:text-gray-500">
                                                    {h}
                                                </th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {transactions.map((t) => (
                                            <tr key={t.id} className="border-b border-gray-200 last:border-0 dark:border-gray-700">
                                                <td className="px-2 py-3 tabular-nums text-gray-600 dark:text-gray-400">
                                                    {t.physical_tank_id ?? <span className="italic text-gray-400">Not recorded</span>}
                                                </td>
                                                <td className="px-2 py-3 text-gray-800 dark:text-gray-100">{t.tank_id}</td>
                                                <td className="px-2 py-3">
                                                    <span className="inline-block rounded-full bg-blue-100 px-2.5 py-1 text-xs font-bold text-blue-700 dark:bg-blue-900/40 dark:text-blue-300">
                                                        {t.transaction_type}
                                                    </span>
                                                </td>
                                                <td className="px-2 py-3 text-gray-600 dark:text-gray-400">{formatDate(t.transaction_date)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>

                    {/* Status change audit trail */}
                    <div className="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-gray-800">
                        <h2 className="text-[15px] font-bold text-gray-900 dark:text-gray-100">Account Status History</h2>
                        <p className="mt-0.5 text-[12.5px] text-gray-600 dark:text-gray-400">Who changed this account&rsquo;s status, when, and why.</p>

                        {statusHistory.length === 0 ? (
                            <p className="py-8 text-center text-sm text-gray-500 dark:text-gray-400">
                                No status changes recorded.
                            </p>
                        ) : (
                            <ul className="mt-3 space-y-3">
                                {statusHistory.map((entry) => (
                                    <li key={entry.id} className="flex gap-2.5 border-b border-gray-200 pb-3 last:border-0 dark:border-gray-700">
                                        <Clock className="mt-0.5 h-4 w-4 flex-none text-gray-400" />
                                        <div className="min-w-0">
                                            <p className="text-[13.5px] text-gray-800 dark:text-gray-100">{entry.description}</p>
                                            <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                                                {entry.user_name ? `${entry.user_name} · ` : ''}
                                                {new Date(entry.created_at).toLocaleString('en-PH')}
                                            </p>
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                </div>
            </div>
        </AppLayout>
    );
}
