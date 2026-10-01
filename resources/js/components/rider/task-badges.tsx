import { PackageCheck, Truck } from 'lucide-react';
import type { RiderTask } from './types';

const STATUS: Record<RiderTask['status'], { label: string; className: string }> = {
    assigned: { label: 'Assigned', className: 'bg-blue-50 text-blue-700 ring-blue-200 dark:bg-blue-900/30 dark:text-blue-300 dark:ring-blue-800' },
    in_progress: { label: 'In Progress', className: 'bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:ring-amber-800' },
    completed: { label: 'Completed', className: 'bg-green-50 text-green-700 ring-green-200 dark:bg-green-900/30 dark:text-green-300 dark:ring-green-800' },
    failed: { label: 'Failed', className: 'bg-red-50 text-red-700 ring-red-200 dark:bg-red-900/30 dark:text-red-300 dark:ring-red-800' },
    cancelled: { label: 'Cancelled', className: 'bg-gray-100 text-gray-600 ring-gray-200 dark:bg-gray-700 dark:text-gray-300 dark:ring-gray-600' },
};

export function TaskStatusBadge({ status }: { status: RiderTask['status'] }) {
    const s = STATUS[status];
    return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ${s.className}`}>{s.label}</span>;
}

/** Service Type: Delivery or Return Pickup. */
export function TaskTypeBadge({ type }: { type: RiderTask['type'] }) {
    return type === 'delivery' ? (
        <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-medium text-sky-700 dark:bg-sky-900/30 dark:text-sky-300">
            <Truck className="h-3 w-3" /> Delivery
        </span>
    ) : (
        <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2.5 py-0.5 text-xs font-medium text-violet-700 dark:bg-violet-900/30 dark:text-violet-300">
            <PackageCheck className="h-3 w-3" /> Return Pickup
        </span>
    );
}
