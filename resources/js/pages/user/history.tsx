import { Breadcrumbs } from '@/components/breadcrumbs';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import AppLayout from '@/layouts/app-layout';
import { type BreadcrumbItem } from '@/types';
import { Head, Link, router, usePage } from '@inertiajs/react';
import { CheckCircle, Clock, Package, PlusCircle } from 'lucide-react';
import React from 'react';

interface RentalRequest {
    id: number;
    tank_type: string;
    quantity: number;
    start_date: string | null;
    end_date: string | null;
    purpose: string;
    request_type?: string | null;
    status: 'delivered' | 'completed';
    created_at: string;
    updated_at: string;
    assigned_tank?: {
        tank_id: string;
        tank_type: string;
        status: string;
    } | null;
    maintenance?: {
        condition: string;
        valve: string;
    } | null;
}

interface Paginated<T> {
    data: T[];
    links: { url: string | null; label: string; active: boolean }[];
    from: number | null;
    to: number | null;
    total: number;
}

interface PageProps {
    history: Paginated<RentalRequest>;
    filters: { from: string | null; to: string | null };
    breadcrumbs: BreadcrumbItem[];
    [key: string]: unknown;
}

// Only delivered requests reach History: the tank arrived, or the rental has ended since.
const STATUS = {
    delivered: { label: 'Delivered', className: 'bg-teal-100 text-teal-800 dark:bg-teal-900/40 dark:text-teal-300' },
    completed: { label: 'Completed', className: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300' },
} as const;

const formatDate = (dateString: string) =>
    new Date(dateString).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
    });

const calculateDuration = (startDate: string | null, endDate: string | null) => {
    if (!startDate || !endDate) return '—';
    const days = Math.ceil((new Date(endDate).getTime() - new Date(startDate).getTime()) / (1000 * 60 * 60 * 24));
    return `${days} day${days === 1 ? '' : 's'}`;
};

export default function UserHistory() {
    const { history, filters, breadcrumbs } = usePage<PageProps>().props;
    const [from, setFrom] = React.useState(filters.from ?? '');
    const [to, setTo] = React.useState(filters.to ?? '');
    const filtered = Boolean(filters.from || filters.to);

    const applyFilter = (event: React.FormEvent) => {
        event.preventDefault();
        router.get('/user/history', { ...(from && { from }), ...(to && { to }) }, { preserveScroll: true });
    };

    const clearFilter = () => {
        setFrom('');
        setTo('');
        router.get('/user/history', {}, { preserveScroll: true });
    };

    return (
        <AppLayout>
            <Head title="Rental History" />

            <div className="w-full space-y-6 p-4 sm:p-6">
                <div className="text-muted-foreground flex items-center space-x-2 text-sm">
                    <Breadcrumbs breadcrumbs={breadcrumbs} />
                </div>
                {/* Header */}
                <div>
                    <h1 className="text-3xl font-bold text-gray-800 dark:text-gray-100">Rental History</h1>
                    <p className="text-gray-600 dark:text-gray-400">Your delivered and completed rentals</p>
                </div>

                <Card>
                    <CardHeader className="space-y-4">
                        <CardTitle className="flex items-center gap-2">
                            <Clock className="h-5 w-5" />
                            Complete History
                        </CardTitle>
                        {/* Date filter: by the day the request was made. */}
                        <form onSubmit={applyFilter} className="grid grid-cols-2 gap-3 sm:flex sm:items-end">
                            <label className="text-sm">
                                <span className="mb-1 block text-gray-600 dark:text-gray-400">From</span>
                                <Input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
                            </label>
                            <label className="text-sm">
                                <span className="mb-1 block text-gray-600 dark:text-gray-400">To</span>
                                <Input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
                            </label>
                            <Button type="submit" className="w-full sm:w-auto">
                                Filter
                            </Button>
                            <Button
                                type="button"
                                variant="outline"
                                className="w-full sm:w-auto"
                                onClick={clearFilter}
                                disabled={!filtered && !from && !to}
                            >
                                Clear
                            </Button>
                        </form>
                    </CardHeader>
                    <CardContent>
                        {history.data.length > 0 ? (
                            <div className="overflow-x-auto">
                                <table className="w-full min-w-max text-sm">
                                    <thead>
                                        <tr className="border-b border-gray-200 text-left text-xs tracking-wide text-gray-500 uppercase dark:border-gray-700 dark:text-gray-400">
                                            <th className="px-3 py-2 font-medium">Request #</th>
                                            <th className="px-3 py-2 font-medium">Tank Type</th>
                                            <th className="px-3 py-2 font-medium">Assigned Tank</th>
                                            <th className="px-3 py-2 font-medium">Duration</th>
                                            <th className="px-3 py-2 text-right font-medium">Qty</th>
                                            <th className="px-3 py-2 font-medium">Requested</th>
                                            <th className="px-3 py-2 font-medium">Status</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {history.data.map((request) => (
                                            <tr
                                                key={request.id}
                                                onClick={() => router.visit(`/user/rentals/${request.id}`)}
                                                className="cursor-pointer border-b border-gray-100 last:border-0 hover:bg-gray-50 dark:border-gray-700/60 dark:hover:bg-gray-700/40"
                                            >
                                                <td className="px-3 py-3">
                                                    <Link
                                                        href={`/user/rentals/${request.id}`}
                                                        className="font-medium text-blue-600 hover:underline dark:text-blue-400"
                                                    >
                                                        #{request.id}
                                                    </Link>
                                                </td>
                                                <td className="px-3 py-3 text-gray-800 dark:text-gray-100">
                                                    {request.tank_type}
                                                    {request.request_type === 'refill' && (
                                                        <span className="ml-1 text-xs text-gray-500 dark:text-gray-400">(Refill)</span>
                                                    )}
                                                </td>
                                                <td className="px-3 py-3 text-gray-600 dark:text-gray-300">
                                                    {request.assigned_tank?.tank_id ?? '—'}
                                                </td>
                                                <td className="px-3 py-3 text-gray-600 dark:text-gray-300">
                                                    {calculateDuration(request.start_date, request.end_date)}
                                                </td>
                                                <td className="px-3 py-3 text-right text-gray-600 tabular-nums dark:text-gray-300">
                                                    {request.quantity}
                                                </td>
                                                <td className="px-3 py-3 text-gray-600 dark:text-gray-300">{formatDate(request.created_at)}</td>
                                                <td className="px-3 py-3">
                                                    <Badge className={STATUS[request.status]?.className}>
                                                        <CheckCircle className="mr-1 h-3.5 w-3.5" />
                                                        {STATUS[request.status]?.label ?? request.status}
                                                    </Badge>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        ) : filtered ? (
                            <div className="py-12 text-center text-gray-500 dark:text-gray-400">
                                <Package className="mx-auto mb-4 h-16 w-16 text-gray-300 dark:text-gray-600" />
                                <p className="text-lg font-medium">No history for these dates</p>
                                <p className="text-sm">Try a different date range, or clear the filter.</p>
                            </div>
                        ) : (
                            <div className="py-12 text-center text-gray-500 dark:text-gray-400">
                                <Package className="mx-auto mb-4 h-16 w-16 text-gray-300 dark:text-gray-600" />
                                <p className="mb-2 text-lg font-medium">No history yet</p>
                                <p className="mb-4 text-sm">Your rentals show up here once the tank has been delivered.</p>
                                <Button onClick={() => router.visit('/user/rentals/create')}>
                                    <PlusCircle className="mr-2 h-4 w-4" />
                                    Request a Rental
                                </Button>
                            </div>
                        )}

                        {/* Ten to a page. */}
                        {history.links.length > 3 && (
                            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 pt-4 text-sm dark:border-gray-700">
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
                                            <span
                                                key={i}
                                                className="rounded-md px-3 py-1 text-gray-300 dark:text-gray-600"
                                                dangerouslySetInnerHTML={{ __html: l.label }}
                                            />
                                        ),
                                    )}
                                </div>
                            </div>
                        )}
                    </CardContent>
                </Card>
            </div>
        </AppLayout>
    );
}
