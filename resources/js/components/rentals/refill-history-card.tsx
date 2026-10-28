import { peso, refillStatusLabel, refillStatusStyle, shortDate } from '@/components/refills/refill-status';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Link } from '@inertiajs/react';
import { RefreshCw } from 'lucide-react';

/** One refill on a rental, as RentalRequest::refillHistory() sends it. */
export interface RefillHistoryItem {
    id: number;
    tracking_number: string | null;
    tank_id: string | null;
    status: string;
    fulfillment_method: 'delivery' | 'pickup' | null;
    payment_method: 'cash' | 'gcash' | null;
    total: number;
    requested_at: string | null;
    /** When the refilled tank was delivered or picked up; null until then. */
    refilled_at: string | null;
}

interface Props {
    refills: RefillHistoryItem[];
    /** Staff open the admin refill page; customers their own request page. */
    audience: 'customer' | 'staff';
    /** Customers only: where to ask for another refill, once the tank is with them. */
    requestHref?: string | null;
}

/** The refills done on a rental's tanks, shown on the rental's detail page. */
export default function RefillHistoryCard({ refills, audience, requestHref = null }: Props) {
    const done = refills.filter((r) => r.refilled_at);
    const href = (r: RefillHistoryItem) => (audience === 'staff' ? `/refills/${r.id}` : `/user/rentals/${r.id}`);

    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-2">
                        <RefreshCw className="h-5 w-5" />
                        Refill History
                    </span>
                    {requestHref && (
                        <Link href={requestHref} className="text-sm font-medium text-blue-600 hover:underline dark:text-blue-400">
                            Request a refill
                        </Link>
                    )}
                </CardTitle>
                <p className="text-sm text-gray-500 dark:text-gray-400">
                    {done.length === 0
                        ? refills.length === 0
                            ? 'No refills on this rental yet.'
                            : 'No refill completed yet.'
                        : `Refilled ${done.length} ${done.length === 1 ? 'time' : 'times'} · last on ${shortDate(done[0].refilled_at)}`}
                </p>
            </CardHeader>
            {refills.length > 0 && (
                <CardContent>
                    <ul className="divide-y divide-gray-200 dark:divide-gray-700">
                        {refills.map((r) => (
                            <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
                                <div className="min-w-0">
                                    <Link href={href(r)} className="font-medium text-blue-600 hover:underline dark:text-blue-400">
                                        {r.tracking_number ?? `Refill #${r.id}`}
                                    </Link>
                                    <p className="text-sm text-gray-600 dark:text-gray-400">
                                        Tank {r.tank_id ?? '—'} · {r.fulfillment_method === 'pickup' ? 'Pickup' : 'Delivery'} ·{' '}
                                        {r.payment_method === 'gcash' ? 'GCash' : 'Cash'}
                                    </p>
                                    <p className="text-xs text-gray-500 dark:text-gray-400">
                                        Requested {shortDate(r.requested_at)}
                                        {r.refilled_at && ` · Refilled ${shortDate(r.refilled_at)}`}
                                    </p>
                                </div>
                                <div className="flex flex-col items-end gap-1">
                                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${refillStatusStyle(r.status)}`}>
                                        {refillStatusLabel(r.status)}
                                    </span>
                                    <span className="text-sm font-semibold">{peso(r.total)}</span>
                                </div>
                            </li>
                        ))}
                    </ul>
                </CardContent>
            )}
        </Card>
    );
}
