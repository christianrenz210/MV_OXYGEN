// Status wording and colours for a refill request, shared by the admin list and detail pages.
export const REFILL_STATUS_LABELS: Record<string, string> = {
    pending: 'Pending Review',
    approved: 'Approved',
    preparing: 'Preparing',
    in_transit: 'Out for Delivery',
    delivered: 'Refilled',
    completed: 'Completed',
    rejected: 'Declined',
    canceled: 'Cancelled',
};

export const REFILL_STATUS_STYLES: Record<string, string> = {
    pending: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300',
    approved: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300',
    preparing: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-300',
    in_transit: 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300',
    delivered: 'bg-teal-100 text-teal-800 dark:bg-teal-900/40 dark:text-teal-300',
    completed: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300',
    rejected: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
    canceled: 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300',
};

export const refillStatusLabel = (status: string) => REFILL_STATUS_LABELS[status] ?? status;
export const refillStatusStyle = (status: string) => REFILL_STATUS_STYLES[status] ?? REFILL_STATUS_STYLES.canceled;

export const peso = (n: number | string | null | undefined) =>
    `₱${Number(n ?? 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const shortDate = (iso: string | null | undefined) =>
    iso ? new Date(iso).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : '—';
