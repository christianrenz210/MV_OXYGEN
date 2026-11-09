import AppLayout from '@/layouts/app-layout';
import { ApproveRequestModal, type Collection } from '@/components/rentals/approve-request-modal';
import { type BreadcrumbItem } from '@/types';
import { Head, router } from '@inertiajs/react';
import { Package, AlertCircle, CheckCircle, RotateCcw, XCircle, Eye, Info, Search } from 'lucide-react';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { showAlert } from '@/lib/toast';
import { paymentTypeLabel } from '@/lib/payment-type';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import ConfirmModal from '@/components/confirm-modal';
import PromptModal from '@/components/prompt-modal';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { DeliveryTaskCell, type AdminTask } from '@/components/rentals/delivery-task-cell';
import { useLiveRefresh } from '@/hooks/use-live-refresh';

type StatusFilter = 'all' | 'pending' | 'approved' | 'preparing' | 'in_transit' | 'delivered' | 'rejected' | 'completed' | 'canceled';

const STATUS_FILTERS: StatusFilter[] = ['all', 'pending', 'approved', 'preparing', 'in_transit', 'delivered', 'rejected', 'completed', 'canceled'];

// A rental that has been approved but not yet returned is still "out".
const ACTIVE_STATUSES = ['approved', 'preparing', 'in_transit', 'delivered'];

type LifecycleView = 'none' | 'active' | 'due_today' | 'overdue';

const LIFECYCLE_VIEW_LABELS: Record<Exclude<LifecycleView, 'none'>, string> = {
    active: 'Active rentals — tanks currently released',
    due_today: 'Due today — return date is today',
    overdue: 'Overdue — past the return date',
};

// Compare at local midnight so the clock time never tips the answer by a day.
const daysUntil = (value?: string | null) => {
    if (!value) return null;
    const due = new Date(value);
    const a = new Date(due.getFullYear(), due.getMonth(), due.getDate());
    const now = new Date();
    const b = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.round((a.getTime() - b.getTime()) / 86_400_000);
};

// How long a request has been sitting. The panelists asked for waiting time
// on the pending row: a submitted date alone makes the reader do the sum.
const daysWaiting = (submitted?: string | null) => {
    if (!submitted) return null;
    const then = new Date(submitted);
    const a = new Date(then.getFullYear(), then.getMonth(), then.getDate());
    const now = new Date();
    const b = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.max(Math.round((b.getTime() - a.getTime()) / 86_400_000), 0);
};

const STATUS_LABELS: Record<string, string> = {
    pending: 'Pending Review',
    approved: 'Approved',
    preparing: 'Preparing',
    in_transit: 'Out for Delivery',
    // The tank is with the customer: the rental is running, which is what the
    // row is really reporting. Delivery itself is recorded on the request.
    delivered: 'Active Rental',
    completed: 'Completed',
    rejected: 'Declined',
    canceled: 'Cancelled',
};

/**
 * A request ends at Approved / Declined / Cancelled; everything after that
 * belongs to the rental itself. The filter is grouped this way so the two
 * halves of the lifecycle stay visibly separate.
 */
const REQUEST_STAGE: StatusFilter[] = ['pending', 'approved', 'rejected', 'canceled'];
const RENTAL_STAGE: StatusFilter[] = ['preparing', 'in_transit', 'delivered', 'completed'];

/** Reference shown against a rental and its deposit, e.g. RNT-0012. */
const rentalRef = (id: number) => `RNT-${String(id).padStart(4, '0')}`;

const getStatusLabel = (status: string) => STATUS_LABELS[status] || status;

/** Previous / page numbers / Next under a list, shown once it is longer than one page. */
function Pager({ page, total, perPage, onPage }: { page: number; total: number; perPage: number; onPage: (page: number) => void }) {
    const pages = Math.ceil(total / perPage);
    if (total <= perPage) return null;
    const first = (page - 1) * perPage + 1;
    const button = 'px-3 py-1.5 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 disabled:opacity-50 disabled:cursor-not-allowed transition-colors dark:bg-gray-700 dark:text-gray-300 dark:hover:bg-gray-600';

    return (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mt-3 pt-3 border-t border-gray-200 dark:border-gray-700">
            <div className="text-sm text-gray-600 dark:text-gray-400">
                Showing {first} to {Math.min(first + perPage - 1, total)} of {total} results
            </div>
            <div className="flex flex-wrap items-center gap-2">
                <button onClick={() => onPage(Math.max(1, page - 1))} disabled={page === 1} className={button}>
                    Previous
                </button>
                <div className="flex flex-wrap items-center gap-1">
                    {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
                        <button
                            key={n}
                            onClick={() => onPage(n)}
                            aria-current={page === n ? 'page' : undefined}
                            className={`w-8 h-8 rounded-lg text-sm transition-colors ${
                                page === n
                                    ? 'bg-blue-600 text-white'
                                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-700 dark:text-gray-300 dark:hover:bg-gray-600'
                            }`}
                        >
                            {n}
                        </button>
                    ))}
                </div>
                <button onClick={() => onPage(Math.min(pages, page + 1))} disabled={page === pages} className={button}>
                    Next
                </button>
            </div>
        </div>
    );
}

/** Table cell padding: kept tight so more of each list fits on screen. */
const CELL = 'py-2 px-3';
const SELECT = 'px-3 py-1.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent dark:bg-gray-900 dark:border-gray-600 dark:text-gray-100';

/** Days waiting while pending; days left (or overdue) once the tank is out. */
function WaitingOrDue({ request }: { request: { status: string; created_at: string; end_date: string } }) {
    const pill = 'px-2 py-1 text-xs rounded-full font-medium whitespace-nowrap';
    if (request.status === 'pending') {
        const waited = daysWaiting(request.created_at);
        if (waited === null) return <span className="text-xs text-gray-400 dark:text-gray-500">—</span>;
        return (
            <span
                className={`${pill} ${
                    waited >= 3
                        ? 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300'
                        : waited >= 1
                          ? 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300'
                          : 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300'
                }`}
            >
                {waited === 0 ? 'Today' : `Waiting ${waited} ${waited === 1 ? 'day' : 'days'}`}
            </span>
        );
    }
    if (!ACTIVE_STATUSES.includes(request.status)) return <span className="text-xs text-gray-400 dark:text-gray-500">—</span>;
    const left = daysUntil(request.end_date);
    if (left === null) return <span className="text-xs text-gray-400 dark:text-gray-500">—</span>;
    if (left < 0) {
        return (
            <span className={`${pill} bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300`}>
                {-left} {left === -1 ? 'day' : 'days'} overdue
            </span>
        );
    }
    if (left === 0) return <span className={`${pill} bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300`}>Due today</span>;
    return <span className={`${pill} bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300`}>{left} {left === 1 ? 'day' : 'days'} left</span>;
}

const SECTION_TONES = {
    amber: { bar: 'border-l-amber-500', count: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300' },
    red: { bar: 'border-l-red-500', count: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300' },
    blue: { bar: 'border-l-blue-500', count: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300' },
} as const;

/** One of the separate rental tables (Pending, Overdue, Active), with its own pages. */
function RentalSection<T extends { id: number }>({
    id,
    title,
    subtitle,
    rows,
    empty,
    tone,
    head,
    renderRow,
}: {
    id: string;
    title: string;
    subtitle: string;
    rows: T[];
    empty: string;
    tone: keyof typeof SECTION_TONES;
    head: ReactNode;
    renderRow: (row: T) => ReactNode;
}) {
    const perPage = 10;
    const [page, setPage] = useState(1);
    const lastPage = Math.max(Math.ceil(rows.length / perPage), 1);
    const current = Math.min(page, lastPage);

    return (
        <section id={id} className={`mb-4 rounded-xl border-l-4 bg-white p-4 shadow dark:bg-gray-800 ${SECTION_TONES[tone].bar}`} aria-labelledby={`${id}-heading`}>
            <div className="mb-2 flex items-center gap-2">
                <h2 id={`${id}-heading`} className="text-base font-bold text-gray-800 dark:text-gray-100">
                    {title}
                </h2>
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${SECTION_TONES[tone].count}`}>{rows.length}</span>
            </div>
            <p className="mb-2 text-[13px] text-gray-500 dark:text-gray-400">{subtitle}</p>
            {rows.length === 0 ? (
                <p className="rounded-lg bg-gray-50 py-3 text-center text-sm text-gray-500 dark:bg-gray-900/40 dark:text-gray-400">{empty}</p>
            ) : (
                <div className="overflow-x-auto">
                    <table className="min-w-max w-full text-sm">
                        {head}
                        <tbody>{rows.slice((current - 1) * perPage, current * perPage).map(renderRow)}</tbody>
                    </table>
                    <Pager page={current} total={rows.length} perPage={perPage} onPage={setPage} />
                </div>
            )}
        </section>
    );
}

const formatCurrency = (value?: number) =>
    new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', minimumFractionDigits: 2 }).format(value ?? 0);

interface Rental {
    id: number;
    status: string;
    deposit_type?: string;
    deposit_amount?: number;
    deposit_payment_date?: string;
    deposit_status?: string;
    total_amount?: number;
    amount_paid?: number;
    outstanding_balance?: number;
    payment_status?: string;
}

interface RentalRequest {
    minimum_release_payment: number;
    id: number;
    customer: {
        id: number;
        name: string;
        email: string;
    };
    product?: {
        id: number;
        name: string;
    };
    tank_type: string;
    tank_size?: string;
    quantity: number;
    start_date: string;
    end_date: string;
    purpose: string;
    contact_number: string;
    address: string;
    status: 'pending' | 'approved' | 'preparing' | 'in_transit' | 'delivered' | 'rejected' | 'completed' | 'canceled';
    admin_notes?: string;
    rejected_reason?: string;
    created_at: string;
    request_type?: string;
    rental?: Rental;
    delivery_tasks?: AdminTask[];
    // Staff's check of the GCash receipt; 'awaiting' holds back approval.
    payment_review?: 'awaiting' | 'confirmed' | 'rejected' | null;
    tracking_number?: string | null;
    assigned_tank_id?: string | null;
    payment_type?: string | null;
    amount_paid?: number | string | null;
    reference_number?: string | null;
    rental_charge?: number | string | null;
    security_deposit?: number | string | null;
    delivery_fee?: number | string | null;
    estimated_total?: number | string | null;
    fulfillment_method?: 'delivery' | 'pickup' | null;
    /** What the customer pays on delivery or pickup (RentalRequest::collection()). */
    collection?: Collection | null;
    /** The tank deposit of an approved rental (RentalRequest::depositInfo). */
    deposit_info?: {
        payment_type: string | null;
        tank_deposit: number;
        deducted: number;
        refund_due: number;
        periods: number;
        paid: number;
        balance: number;
        returned: boolean;
        /** The price itself: content charge, delivery fee, VAT and the total. */
        content: number;
        delivery_fee: number;
        vat: number;
        total: number;
        delivered: boolean;
        /** The balance is paid once the tank is delivered. */
        balance_due: 'settled' | 'on_delivery' | 'due_now';
    } | null;
}

// The server answers a refused action with a flash error on a normal
// redirect, which Inertia reports as success.
const flashError = (page: { props: unknown }) => (page.props as { flash?: { error?: string | null } }).flash?.error;

interface Props {
    rentalRequests: RentalRequest[];
    riders: { id: number; name: string }[];
    /** Today in Manila: the earliest date a rider can be assigned for. */
    today: string;
    /** From config/tanks.php, so the dropdown and the server agree. */
    cancellationReasons?: string[];
}

/** The rental number shown everywhere else (Reports, rider tasks): RNT-0041. */
const rentalNo = (id: number) => `RNT-${String(id).padStart(4, '0')}`;

export default function RentalIndex({ rentalRequests, riders, today, cancellationReasons = [] }: Props) {
    // New requests, payments and riders' progress appear without a refresh.
    useLiveRefresh(['rentalRequests', 'navCounts']);
    // The dashboard KPI cards link here with a filter already chosen, so the
    // count on the card and the list that opens cannot disagree.
    const [activeFilter, setActiveFilter] = useState<StatusFilter>(() => {
        if (typeof window === 'undefined') return 'all';
        const status = new URLSearchParams(window.location.search).get('status');
        return status && STATUS_FILTERS.includes(status as StatusFilter) ? (status as StatusFilter) : 'all';
    });

    // Due Today and Overdue are not statuses; they are questions about the
    // return date asked of any rental that is still out.
    const [activeView, setActiveView] = useState<LifecycleView>(() => {
        if (typeof window === 'undefined') return 'none';
        const view = new URLSearchParams(window.location.search).get('view');
        return view === 'active' || view === 'due_today' || view === 'overdue' ? view : 'none';
    });
    const [currentPage, setCurrentPage] = useState(1);
    const itemsPerPage = 10;
    // Tank Deposits has pages of its own, ten rows each.
    const [depositPage, setDepositPage] = useState(1);
    // Balances lists only what is owed unless asked for the settled ones too.
    const [showSettled, setShowSettled] = useState(false);
    // The status cards and search drive the All Rentals list further down.
    const allRentalsRef = useRef<HTMLElement>(null);
    useEffect(() => {
        // Arriving from a dashboard KPI card with a filter: go straight to that list.
        const params = new URLSearchParams(window.location.search);
        if (params.get('status') || params.get('view')) allRentalsRef.current?.scrollIntoView({ block: 'start' });
    }, []);

    // New filter states
    const [customerNameSort, setCustomerNameSort] = useState<'asc' | 'desc' | null>(null);
    const [selectedTankType, setSelectedTankType] = useState<string>('all');
    // The redesign's "Search customer or tank ID".
    const [search, setSearch] = useState('');

    // Approve: the payment as the customer chose it, shown before approving.
    const [selectedRequest, setSelectedRequest] = useState<number | null>(null);
    const [approving, setApproving] = useState(false);
    const approvingRequest = rentalRequests.find((request) => request.id === selectedRequest) ?? null;

    // Alert modal state
    // Confirm modal state
    const [showConfirmModal, setShowConfirmModal] = useState(false);
    const [confirmConfig, setConfirmConfig] = useState({
        title: '',
        message: '',
        onConfirm: () => {},
        type: 'warning' as 'warning' | 'danger' | 'info'
    });

    // Prompt modal state
    const [showPromptModal, setShowPromptModal] = useState(false);
    const [promptConfig, setPromptConfig] = useState({
        title: '',
        message: '',
        placeholder: '',
        onConfirm: (value: string) => {},
        type: 'info' as 'info' | 'warning' | 'danger',
        // Left undefined for free-text prompts such as rejection reasons.
        options: undefined as string[] | undefined
    });

    const showConfirm = (title: string, message: string, onConfirm: () => void, type: 'warning' | 'danger' | 'info' = 'warning') => {
        setConfirmConfig({ title, message, onConfirm, type });
        setShowConfirmModal(true);
    };

    const showPrompt = (title: string, message: string, placeholder: string, onConfirm: (value: string) => void, type: 'info' | 'warning' | 'danger' = 'info', options?: string[]) => {
        setPromptConfig({ title, message, placeholder, onConfirm, type, options });
        setShowPromptModal(true);
    };

    // Reset page when filter changes
    const handleFilterChange = (filter: StatusFilter) => {
        setActiveFilter(filter);
        allRentalsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        // Picking a status card is a fresh question; drop the due/overdue lens
        // so the user is never filtered by two things they can only see one of.
        setActiveView('none');
        setCurrentPage(1);
    };

    const clearLifecycleView = () => {
        setActiveView('none');
        setCurrentPage(1);
        window.history.replaceState({}, '', window.location.pathname);
    };

    // Get unique tank types
    const uniqueTankTypes = Array.from(new Set(rentalRequests.map(r => r.tank_type))).sort();

    // Get filtered and sorted requests
    const filteredRequests = rentalRequests.filter(request => {
        const statusMatch = activeFilter === 'all' || request.status === activeFilter;
        const tankTypeMatch = selectedTankType === 'all' || request.tank_type === selectedTankType;

        let viewMatch = true;
        if (activeView !== 'none') {
            const isOut = ACTIVE_STATUSES.includes(request.status);
            const remaining = daysUntil(request.end_date);
            if (activeView === 'active') viewMatch = isOut;
            else if (activeView === 'due_today') viewMatch = isOut && remaining === 0;
            else if (activeView === 'overdue') viewMatch = isOut && remaining !== null && remaining < 0;
        }

        const q = search.trim().toLowerCase();
        const searchMatch = !q || [request.customer?.name, request.customer?.email, request.tank_type, request.assigned_tank_id, request.tracking_number, rentalNo(request.id)]
            .some((value) => (value ?? '').toLowerCase().includes(q));

        return statusMatch && tankTypeMatch && viewMatch && searchMatch;
    }).sort((a, b) => {
        if (customerNameSort) {
            const comparison = a.customer.name.localeCompare(b.customer.name);
            return customerNameSort === 'asc' ? comparison : -comparison;
        }
        return 0;
    });

    // Who owes what: every approved rental with its price, what was paid and
    // the balance, in one place at the top. Due-now (tank delivered) first.
    const depositRows = rentalRequests.filter((r) => r.deposit_info);
    const balanceRows = depositRows
        .filter((r) => (r.deposit_info?.balance ?? 0) > 0)
        .sort((a, b) => Number(b.deposit_info!.delivered) - Number(a.deposit_info!.delivered) || b.id - a.id);
    const balanceTableRows = showSettled ? [...balanceRows, ...depositRows.filter((r) => (r.deposit_info?.balance ?? 0) <= 0)] : balanceRows;
    const sumOf = (rows: RentalRequest[], pick: (info: NonNullable<RentalRequest['deposit_info']>) => number) =>
        rows.reduce((total, r) => total + (r.deposit_info ? pick(r.deposit_info) : 0), 0);
    const balanceTotal = sumOf(balanceRows, (i) => i.balance);
    const balanceDueNow = sumOf(balanceRows.filter((r) => r.deposit_info!.delivered), (i) => i.balance);
    const balanceOnDelivery = balanceTotal - balanceDueNow;
    const depositsHeld = sumOf(depositRows.filter((r) => !r.deposit_info!.returned), (i) => i.refund_due);

    // Pending first, then overdue, then the rest still out: each its own table.
    const isOverdue = (r: RentalRequest) => ACTIVE_STATUSES.includes(r.status) && (daysUntil(r.end_date) ?? 0) < 0;
    const pendingRows = rentalRequests.filter((r) => r.status === 'pending');
    const overdueRows = rentalRequests.filter(isOverdue).sort((a, b) => (daysUntil(a.end_date) ?? 0) - (daysUntil(b.end_date) ?? 0));
    const activeRows = rentalRequests.filter((r) => ACTIVE_STATUSES.includes(r.status) && !isOverdue(r));

    const startIndex = (currentPage - 1) * itemsPerPage;
    const paginatedRequests = filteredRequests.slice(startIndex, startIndex + itemsPerPage);
    const handleApprove = (id: number) => {
        setSelectedRequest(id);
    };

    const handleConfirmApproval = () => {
        setApproving(true);
        // No overrides: the server records the request's own payment type, method, amount and cash.
        router.post(`/rentals/${selectedRequest}/approve`, {}, {
            preserveScroll: true,
            onSuccess: (page) => {
                const error = flashError(page);
                if (error) {
                    showAlert('Not approved', error, 'error');
                } else {
                    showAlert('Success', 'Rental request approved successfully!', 'success');
                }
                setSelectedRequest(null);
            },
            onError: () => showAlert('Not approved', 'Failed to approve request. Please try again.', 'error'),
            onFinish: () => setApproving(false),
        });
    };

    const handleReject = (id: number) => {
        showPrompt(
            'Reject Rental Request',
            'Please provide a reason for rejection:',
            'Enter rejection reason...',
            (reason) => {
                router.post(`/rentals/${id}/reject`, { rejected_reason: reason }, {
                    onSuccess: (page) => {
                        const error = flashError(page);
                        if (error) {
                            showAlert('Not rejected', error, 'error');
                        } else {
                            showAlert('Success', 'Rental request rejected successfully!', 'success');
                        }
                    }
                });
            },
            'danger'
        );
    };

    // Only a pending request can be cancelled, so this always happens before
    // the tank leaves the premises. The reason is recorded because cancelling
    // is otherwise the one lifecycle step that left no trace of who or why.
    const handleCancel = (id: number) => {
        showPrompt(
            'Cancel Rental Request',
            'This request has not been approved, so no tank has been released. Why is it being cancelled?',
            'Select a reason…',
            (reason) => {
                router.post(`/rentals/${id}/cancel`, { reason }, {
                    onSuccess: () => {
                        showAlert('Success', 'Rental request cancelled before release.', 'success');
                    }
                });
            },
            'danger',
            cancellationReasons
        );
    };

    const handleReturn = (id: number) => {
        showConfirm(
            'Mark as Returned',
            'Confirm the tanks are back? They go back on the shelf as available.',
            () => {
                router.post(`/rentals/${id}/return`, {}, {
                    onSuccess: () => {
                        showAlert('Success', 'Rental marked as returned successfully!', 'success');
                    }
                });
            },
            'warning'
        );
    };

    const handleStartPreparing = (id: number) => {
        showConfirm(
            'Start Preparing',
            'Mark this confirmed order as being prepared for delivery?',
            () => {
                router.post(`/rentals/${id}/preparing`, {}, {
                    onSuccess: () => {
                        showAlert('Success', 'Order marked as preparing!', 'success');
                    }
                });
            },
            'info'
        );
    };

    const getStatusBadge = (status: string) => {
        const badges = {
            pending: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300',
            approved: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300',
            preparing: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-300',
            in_transit: 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300',
            delivered: 'bg-teal-100 text-teal-800 dark:bg-teal-900/40 dark:text-teal-300',
            rejected: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
            completed: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300',
            canceled: 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300'
        };
        return badges[status as keyof typeof badges] || 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300';
    };

    // One row of any of the rental tables. The Waiting / Due column reads the
    // clock that matters: days waiting while pending, days left once out.
    const renderRow = (request: RentalRequest, showReturn: boolean) => {
        const overdue = isOverdue(request);
        return (
            <tr
                key={request.id}
                className={`border-b border-gray-100 dark:border-gray-700 ${
                    overdue ? 'bg-red-50/60 hover:bg-red-50 dark:bg-red-900/10 dark:hover:bg-red-900/20' : 'hover:bg-gray-50 dark:hover:bg-gray-700'
                }`}
            >
                <td className={`${CELL} font-mono text-[12.5px] text-gray-600 dark:text-gray-300`}>
                    {rentalNo(request.id)}
                    {request.assigned_tank_id && <span className="block text-[11.5px] text-gray-400 dark:text-gray-500">{request.assigned_tank_id}</span>}
                </td>
                <td className={CELL}>
                    <div className="flex items-start gap-1.5">
                        <div>
                            <div className="font-medium text-gray-800 dark:text-gray-100">{request.customer.name}</div>
                            <div className="text-xs text-gray-500 dark:text-gray-400">{request.customer.email}</div>
                        </div>
                        <Popover>
                            <PopoverTrigger asChild>
                                <button
                                    type="button"
                                    className="mt-0.5 text-gray-400 hover:text-blue-600 transition-colors dark:text-gray-500 dark:hover:text-blue-400"
                                    title="Quick preview"
                                >
                                    <Info className="w-3.5 h-3.5" />
                                </button>
                            </PopoverTrigger>
                            <PopoverContent align="start" className="dark:bg-gray-800 dark:border-gray-700">
                                <div className="space-y-2 text-sm">
                                    <p className="font-semibold text-gray-800 dark:text-gray-100">{request.tank_type} &times; {request.quantity}</p>
                                    {request.tank_size && <p className="text-xs text-gray-500 dark:text-gray-400">Size: {request.tank_size}</p>}
                                    <div className="flex justify-between text-gray-600 dark:text-gray-400">
                                        <span>Rental period</span>
                                        <span>{new Date(request.start_date).toLocaleDateString()} – {new Date(request.end_date).toLocaleDateString()}</span>
                                    </div>
                                    {request.rental ? (
                                        <>
                                            <div className="flex justify-between text-gray-600 dark:text-gray-400">
                                                <span>Total price</span>
                                                <span>{formatCurrency(request.rental.total_amount)}</span>
                                            </div>
                                            <div className="flex justify-between text-gray-600 dark:text-gray-400">
                                                <span>Amount paid</span>
                                                <span>{formatCurrency(request.rental.amount_paid)}</span>
                                            </div>
                                            <div className="flex justify-between font-medium">
                                                <span>Balance to pay</span>
                                                <span className={(request.rental.outstanding_balance ?? 0) > 0 ? 'text-red-600 dark:text-red-400' : 'text-green-600 dark:text-green-400'}>
                                                    {formatCurrency(request.rental.outstanding_balance)}
                                                </span>
                                            </div>
                                        </>
                                    ) : (
                                        <p className="text-gray-500 dark:text-gray-400">No payment recorded yet.</p>
                                    )}
                                </div>
                            </PopoverContent>
                        </Popover>
                    </div>
                </td>
                <td className={`${CELL} text-gray-800 dark:text-gray-100`}>
                    <div>{request.tank_type}</div>
                    {request.tank_size && <div className="text-xs text-gray-500 dark:text-gray-400">{request.tank_size}</div>}
                </td>
                <td className={`${CELL} text-gray-800 dark:text-gray-100`}>{request.quantity}</td>
                <td className={CELL}>
                    <div className="text-gray-800 dark:text-gray-100">
                        <div>{new Date(request.start_date).toLocaleDateString()}</div>
                        <div className="text-xs text-gray-500 dark:text-gray-400">to {new Date(request.end_date).toLocaleDateString()}</div>
                    </div>
                </td>
                <td className={`${CELL} text-gray-800 dark:text-gray-100`}>
                    {request.created_at ? new Date(request.created_at).toLocaleDateString() : '—'}
                </td>
                <td className={CELL}>
                    <WaitingOrDue request={request} />
                </td>
                <td className={CELL}>
                    <span className={`px-2 py-1 text-xs rounded-full ${getStatusBadge(request.status)}`}>{getStatusLabel(request.status)}</span>
                    {request.status === 'pending' && request.payment_review === 'awaiting' && (
                        <a
                            href={`/rentals/${request.id}`}
                            className="mt-1 block w-fit rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 hover:underline dark:bg-amber-900/40 dark:text-amber-300"
                            title="Open the request to compare the GCash receipt with the order"
                        >
                            Check payment
                        </a>
                    )}
                    {request.payment_review === 'rejected' && (
                        <span className="mt-1 block w-fit rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-800 dark:bg-red-900/40 dark:text-red-300">
                            Payment rejected
                        </span>
                    )}
                </td>
                <td className={CELL}>
                    <div className="flex flex-wrap gap-2">
                        <a href={`/rentals/${request.id}`} className="text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300" title="View Rental">
                            <Eye className="w-4 h-4" />
                        </a>
                        {request.status === 'pending' && (
                            <>
                                {request.payment_review === 'awaiting' ? (
                                    // Approval waits for the receipt check, which is done on the request page.
                                    <a
                                        href={`/rentals/${request.id}`}
                                        className="text-amber-600 hover:text-amber-800 dark:text-amber-400 dark:hover:text-amber-300"
                                        title="Check the GCash payment first"
                                    >
                                        <CheckCircle className="w-4 h-4" />
                                    </a>
                                ) : (
                                    <button
                                        onClick={() => handleApprove(request.id)}
                                        className="text-green-600 hover:text-green-800 dark:text-green-400 dark:hover:text-green-300"
                                        title="Approve"
                                    >
                                        <CheckCircle className="w-4 h-4" />
                                    </button>
                                )}
                                <button onClick={() => handleReject(request.id)} className="text-red-600 hover:text-red-800 dark:text-red-400 dark:hover:text-red-300" title="Reject">
                                    <AlertCircle className="w-4 h-4" />
                                </button>
                                <button onClick={() => handleCancel(request.id)} className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200" title="Cancel Request">
                                    <XCircle className="w-4 h-4" />
                                </button>
                            </>
                        )}
                        {request.status === 'approved' && (
                            <button
                                onClick={() => handleStartPreparing(request.id)}
                                className="px-3 py-1 bg-indigo-600 text-white text-xs rounded hover:bg-indigo-700 transition-colors flex items-center gap-1"
                                title="Start Preparing"
                            >
                                <Package className="w-3 h-3" />
                                Start Preparing
                            </button>
                        )}
                        {/* Section K: rider assignment, the trip's status, pickups. */}
                        <DeliveryTaskCell request={request} riders={riders} today={today} onConfirmReceived={handleReturn} />
                    </div>
                </td>
                {showReturn && (
                    <td className={CELL}>
                        {request.status === 'approved' && (
                            <button
                                onClick={() => handleReturn(request.id)}
                                className="px-3 py-1 bg-purple-600 text-white text-xs rounded hover:bg-purple-700 transition-colors flex items-center gap-1"
                                title="Mark as Returned"
                            >
                                <RotateCcw className="w-3 h-3" />
                                Return
                            </button>
                        )}
                        {request.status === 'completed' && <span className="text-xs text-gray-500 dark:text-gray-400">Returned</span>}
                    </td>
                )}
            </tr>
        );
    };

    const rentalTableHead = (showReturn: boolean) => (
        <thead>
            <tr className="border-b border-gray-200 dark:border-gray-700">
                {['Rental ID', 'Customer', 'Tank Type', 'Qty', 'Rental Period', 'Submitted', 'Waiting / Due', 'Status', 'Actions', ...(showReturn ? ['Return'] : [])].map((label) => (
                    <th key={label} className={`${CELL} text-left font-semibold text-gray-700 dark:text-gray-300`}>
                        {label}
                    </th>
                ))}
            </tr>
        </thead>
    );

    const breadcrumbs: BreadcrumbItem[] = [
        { title: 'Dashboard', href: '/dashboard' },
        { title: 'Rentals', href: '/rentals' },
    ];

    return (
        <AppLayout>
            <Head title="Rentals - Admin" />
            <div className="min-h-screen bg-gray-50 dark:bg-gray-900 p-3 sm:p-4">
                {/* Breadcrumbs */}
                <div className="flex items-center space-x-2 text-sm text-muted-foreground mb-3">
                    <Breadcrumbs breadcrumbs={breadcrumbs} />
                </div>

                {/* Header */}
                <div className="mb-4">
                    <h1 className="text-2xl font-bold text-gray-800 dark:text-gray-100">Rentals</h1>
                    <p className="text-sm text-gray-600 dark:text-gray-400">Balances, pending requests, overdue and active rentals, returns and history.</p>
                </div>

                {/* Balances: every balance in one place, on top. The price itself is shown
                    beside what was paid, so a Deposit rental's balance (the content charge)
                    is plain. The balance is due once the tank is delivered. */}
                <section className="mb-4 rounded-xl bg-white p-4 shadow dark:bg-gray-800" aria-labelledby="balances-heading">
                    <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                        <div>
                            <h2 id="balances-heading" className="text-base font-bold text-gray-800 dark:text-gray-100">Balances to Collect</h2>
                            <p className="text-[13px] text-gray-500 dark:text-gray-400">
                                Price, payment and balance of every rental. The balance is paid once the tank is delivered.
                            </p>
                        </div>
                        <label className="flex items-center gap-2 text-[13px] text-gray-600 dark:text-gray-300">
                            <input
                                type="checkbox"
                                checked={showSettled}
                                onChange={(e) => {
                                    setShowSettled(e.target.checked);
                                    setDepositPage(1);
                                }}
                                className="h-4 w-4 rounded border-gray-300"
                            />
                            Show settled rentals and deposits
                        </label>
                    </div>

                    <div className="mb-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
                        {([
                            ['Total balance', balanceTotal, `${balanceRows.length} ${balanceRows.length === 1 ? 'rental' : 'rentals'}`, 'text-amber-600 dark:text-amber-400'],
                            ['Due now (delivered)', balanceDueNow, 'Collect from the customer', 'text-red-600 dark:text-red-400'],
                            ['Due on delivery', balanceOnDelivery, 'Not yet delivered', 'text-gray-900 dark:text-gray-100'],
                            ['Deposits held', depositsHeld, 'Refundable on return', 'text-blue-600 dark:text-blue-400'],
                        ] as const).map(([label, amount, note, tone]) => (
                            <div key={label} className="rounded-lg border border-gray-200 p-3 dark:border-gray-700">
                                <p className="text-[12px] text-gray-500 dark:text-gray-400">{label}</p>
                                <p className={`text-lg font-bold tabular-nums leading-tight ${tone}`}>{formatCurrency(amount)}</p>
                                <p className="text-[11.5px] text-gray-400 dark:text-gray-500">{note}</p>
                            </div>
                        ))}
                    </div>

                    {balanceTableRows.length > 0 ? (
                        <div className="overflow-x-auto">
                            <table className="min-w-max w-full text-sm">
                                <thead>
                                    <tr className="border-b border-gray-200 dark:border-gray-700">
                                        <th className={`${CELL} text-left font-semibold text-gray-700 dark:text-gray-300`}>Rental</th>
                                        <th className={`${CELL} text-left font-semibold text-gray-700 dark:text-gray-300`}>Customer</th>
                                        <th className={`${CELL} text-left font-semibold text-gray-700 dark:text-gray-300`}>Payment</th>
                                        <th className={`${CELL} text-right font-semibold text-gray-700 dark:text-gray-300`}>Price (Content)</th>
                                        <th className={`${CELL} text-right font-semibold text-gray-700 dark:text-gray-300`}>Tank Deposit</th>
                                        <th className={`${CELL} text-right font-semibold text-gray-700 dark:text-gray-300`}>Total Price</th>
                                        <th className={`${CELL} text-right font-semibold text-gray-700 dark:text-gray-300`}>Paid</th>
                                        <th className={`${CELL} text-right font-semibold text-gray-700 dark:text-gray-300`}>Balance to Pay</th>
                                        <th className={`${CELL} text-right font-semibold text-gray-700 dark:text-gray-300`}>Refund on Return</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {balanceTableRows.slice((depositPage - 1) * itemsPerPage, depositPage * itemsPerPage).map((request) => {
                                        const info = request.deposit_info!;
                                        const short = info.paid < request.minimum_release_payment;
                                        const extras = [
                                            info.delivery_fee > 0 ? `Delivery ${formatCurrency(info.delivery_fee)}` : null,
                                            info.vat > 0 ? `VAT ${formatCurrency(info.vat)}` : null,
                                        ].filter(Boolean);

                                        return (
                                            <tr key={request.id} className="border-b border-gray-100 hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-700">
                                                <td className={`${CELL} font-mono text-xs`}>
                                                    <a href={`/rentals/${request.id}`} className="text-blue-600 hover:underline dark:text-blue-400">
                                                        {rentalRef(request.id)}
                                                    </a>
                                                    <span className="block font-sans text-[11.5px] text-gray-500 dark:text-gray-400">{request.tank_type} × {request.quantity}</span>
                                                </td>
                                                <td className={`${CELL} text-gray-800 dark:text-gray-100`}>{request.customer.name}</td>
                                                <td className={`${CELL} text-gray-800 dark:text-gray-100`}>{paymentTypeLabel(info.payment_type ?? 'full', info.balance)}</td>
                                                <td className={`${CELL} text-right text-gray-800 dark:text-gray-100`}>
                                                    {info.content > 0 ? formatCurrency(info.content) : <span className="text-gray-400">—</span>}
                                                </td>
                                                <td className={`${CELL} text-right text-gray-800 dark:text-gray-100`}>
                                                    {info.tank_deposit > 0 ? formatCurrency(info.tank_deposit) : <span className="text-gray-400">—</span>}
                                                </td>
                                                <td className={`${CELL} text-right text-gray-800 dark:text-gray-100`}>
                                                    <span className="font-semibold">{formatCurrency(info.total)}</span>
                                                    {extras.map((x) => (
                                                        <div key={x} className="text-[11px] leading-tight text-gray-500 dark:text-gray-400">incl. {x}</div>
                                                    ))}
                                                </td>
                                                <td className={`${CELL} text-right text-gray-800 dark:text-gray-100`}>
                                                    <span className={short ? 'font-semibold text-red-600 dark:text-red-400' : ''}>{formatCurrency(info.paid)}</span>
                                                    {short && <div className="text-[11.5px] text-red-500 dark:text-red-400">Below required {formatCurrency(request.minimum_release_payment)}</div>}
                                                </td>
                                                <td className={`${CELL} text-right`}>
                                                    <span className={`block font-bold ${info.balance > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                                                        {info.balance > 0 ? formatCurrency(info.balance) : 'Settled'}
                                                    </span>
                                                    <span
                                                        className={`mt-0.5 inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ${
                                                            info.balance_due === 'due_now'
                                                                ? 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300'
                                                                : info.balance_due === 'on_delivery'
                                                                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                                                                  : 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300'
                                                        }`}
                                                    >
                                                        {info.balance_due === 'due_now' ? 'Due now — delivered' : info.balance_due === 'on_delivery' ? 'Due on delivery' : 'Paid'}
                                                    </span>
                                                </td>
                                                <td className={`${CELL} text-right text-gray-800 dark:text-gray-100`}>
                                                    {info.tank_deposit > 0 ? (
                                                        <>
                                                            <span className="font-semibold">{formatCurrency(info.refund_due)}</span>
                                                            {info.deducted > 0 && (
                                                                <div className="text-[11.5px] text-amber-600 dark:text-amber-400">
                                                                    −{formatCurrency(info.deducted)} ({info.periods} × 30 days)
                                                                </div>
                                                            )}
                                                            <div className="text-[11.5px] text-gray-500 dark:text-gray-400">{info.returned ? 'Returned' : 'Held'}</div>
                                                        </>
                                                    ) : (
                                                        <span className="text-gray-400">—</span>
                                                    )}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                                {balanceRows.length > 0 && !showSettled && (
                                    <tfoot>
                                        <tr className="font-semibold">
                                            <td className={CELL} colSpan={7}>
                                                Total balance to collect
                                            </td>
                                            <td className={`${CELL} text-right text-amber-600 dark:text-amber-400`}>{formatCurrency(balanceTotal)}</td>
                                            <td className={CELL} />
                                        </tr>
                                    </tfoot>
                                )}
                            </table>
                            <Pager page={depositPage} total={balanceTableRows.length} perPage={itemsPerPage} onPage={setDepositPage} />
                        </div>
                    ) : (
                        <p className="rounded-lg bg-gray-50 py-4 text-center text-sm text-gray-500 dark:bg-gray-900/40 dark:text-gray-400">
                            No balances to collect. Every rental is paid in full.
                        </p>
                    )}
                </section>

                {/* Pending requests on their own, so the admin sees them first. */}
                <RentalSection
                    id="pending"
                    title="Pending Review"
                    subtitle="New requests waiting for approval."
                    rows={pendingRows}
                    empty="Nothing is awaiting review."
                    tone="amber"
                    head={rentalTableHead(false)}
                    renderRow={(r) => renderRow(r, false)}
                />

                {/* Overdue: past the return date and still out, in a table of its own. */}
                {overdueRows.length > 0 && (
                    <RentalSection
                        id="overdue"
                        title="Overdue Rentals"
                        subtitle="Past the return date and the tank is still out. Contact the customer or schedule a pickup."
                        rows={overdueRows}
                        empty=""
                        tone="red"
                        head={rentalTableHead(true)}
                        renderRow={(r) => renderRow(r, true)}
                    />
                )}

                {/* Active rentals, apart from the pending ones. */}
                <RentalSection
                    id="active"
                    title="Active Rentals"
                    subtitle="Approved and not yet returned: preparing, out for delivery, or with the customer."
                    rows={activeRows}
                    empty="No active rentals."
                    tone="blue"
                    head={rentalTableHead(true)}
                    renderRow={(r) => renderRow(r, true)}
                />

                {/* Every rental, to search and filter: the status cards pick what it shows. */}
                <section ref={allRentalsRef} className="rounded-xl bg-white p-4 shadow dark:bg-gray-800" aria-labelledby="all-rentals-heading">
                    <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                            <h2 id="all-rentals-heading" className="text-base font-bold text-gray-800 dark:text-gray-100">
                                {activeFilter === 'all' ? 'All Rentals' :
                                 activeFilter === 'pending' ? 'Pending Review' :
                                 activeFilter === 'approved' ? 'Approved Requests' :
                                 activeFilter === 'preparing' ? 'Preparing' :
                                 activeFilter === 'in_transit' ? 'Out for Delivery' :
                                 activeFilter === 'delivered' ? 'Active Rentals' :
                                 activeFilter === 'rejected' ? 'Declined Requests' :
                                 activeFilter === 'completed' ? 'Completed Rentals' :
                                 'Cancelled'}
                            </h2>
                            <p className="text-[13px] text-gray-500 dark:text-gray-400">Search and history · {filteredRequests.length} shown</p>
                        </div>
                        <label className="flex h-9 w-full min-w-0 items-center gap-2 rounded-[10px] border border-gray-200 bg-white px-3 text-gray-500 sm:max-w-[340px] dark:border-gray-700 dark:bg-gray-800 dark:text-gray-400">
                            <Search className="h-4 w-4 flex-none" />
                            <input
                                type="search"
                                value={search}
                                onChange={(e) => {
                                    setSearch(e.target.value);
                                    setCurrentPage(1);
                                }}
                                placeholder="Search customer or tank ID"
                                aria-label="Search rentals"
                                className="w-full border-0 bg-transparent text-sm text-gray-900 outline-none placeholder:text-gray-400 dark:text-gray-100"
                            />
                        </label>
                    </div>

                    {/* Status filters: each card is a tab with its count. */}
                    <div className="mb-3 grid grid-cols-3 gap-2 sm:grid-cols-6" role="group" aria-label="Filter by status">
                        {([
                            ['all', 'All', rentalRequests.length],
                            ['pending', 'Pending', pendingRows.length],
                            ['approved', 'Confirmed', rentalRequests.filter((r) => r.status === 'approved').length],
                            ['completed', 'Completed', rentalRequests.filter((r) => r.status === 'completed').length],
                            ['rejected', 'Declined', rentalRequests.filter((r) => r.status === 'rejected').length],
                            ['canceled', 'Cancelled', rentalRequests.filter((r) => r.status === 'canceled').length],
                        ] as const).map(([value, label, count]) => (
                            <button
                                key={value}
                                type="button"
                                onClick={() => handleFilterChange(value)}
                                aria-pressed={activeFilter === value}
                                className={`rounded-lg border bg-white px-3 py-2 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:bg-gray-800 ${
                                    activeFilter === value
                                        ? 'border-blue-600 ring-1 ring-inset ring-blue-600 dark:border-blue-400 dark:ring-blue-400'
                                        : 'border-gray-200 hover:border-gray-300 dark:border-gray-700 dark:hover:border-gray-600'
                                }`}
                            >
                                <span className="block text-[12px] text-gray-500 dark:text-gray-400">{label}</span>
                                <span className="block text-xl font-bold leading-tight tabular-nums text-gray-900 dark:text-gray-100">{count}</span>
                            </button>
                        ))}
                    </div>

                    {/* Says why the list is narrowed when the user arrived from a
                        dashboard KPI card, and offers the way back out. */}
                    {activeView !== 'none' && (
                        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 dark:border-blue-800 dark:bg-blue-900/20">
                            <p className="text-sm font-medium text-blue-800 dark:text-blue-300">
                                Filtered: {LIFECYCLE_VIEW_LABELS[activeView]} · {filteredRequests.length} {filteredRequests.length === 1 ? 'rental' : 'rentals'}
                            </p>
                            <button
                                type="button"
                                onClick={clearLifecycleView}
                                className="rounded-lg border border-blue-300 px-3 py-1 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100 dark:border-blue-700 dark:text-blue-300 dark:hover:bg-blue-900/40"
                            >
                                Show all rentals
                            </button>
                        </div>
                    )}

                    {/* Filter Controls */}
                    <div className="mb-3 flex flex-col gap-3 rounded-lg bg-gray-50 p-3 sm:flex-row sm:flex-wrap dark:bg-gray-900">
                        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-2">
                            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Customer Name:</label>
                            <select
                                value={customerNameSort || ''}
                                onChange={(e) => {
                                    setCustomerNameSort((e.target.value || null) as 'asc' | 'desc' | null);
                                    setCurrentPage(1);
                                }}
                                className={SELECT}
                            >
                                <option value="">All Customers</option>
                                <option value="asc">Name A-Z</option>
                                <option value="desc">Name Z-A</option>
                            </select>
                        </div>
                        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-2">
                            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Tank Type:</label>
                            <select
                                value={selectedTankType}
                                onChange={(e) => {
                                    setSelectedTankType(e.target.value);
                                    setCurrentPage(1);
                                }}
                                className={SELECT}
                            >
                                <option value="all">All Tank Types</option>
                                {uniqueTankTypes.map((tankType) => (
                                    <option key={tankType} value={tankType}>{tankType}</option>
                                ))}
                            </select>
                        </div>
                        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-2">
                            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Status:</label>
                            <select value={activeFilter} onChange={(e) => handleFilterChange(e.target.value as StatusFilter)} className={SELECT}>
                                <option value="all">All Statuses</option>
                                <optgroup label="Request">
                                    {REQUEST_STAGE.map((value) => (
                                        <option key={value} value={value}>{getStatusLabel(value)}</option>
                                    ))}
                                </optgroup>
                                <optgroup label="Rental">
                                    {RENTAL_STAGE.map((value) => (
                                        <option key={value} value={value}>{getStatusLabel(value)}</option>
                                    ))}
                                </optgroup>
                            </select>
                        </div>
                    </div>

                    <div className="overflow-x-auto">
                        <table className="min-w-max w-full text-sm">
                            {rentalTableHead(activeFilter !== 'canceled' && activeFilter !== 'rejected')}
                            <tbody>{paginatedRequests.map((request) => renderRow(request, activeFilter !== 'canceled' && activeFilter !== 'rejected'))}</tbody>
                        </table>

                        {filteredRequests.length === 0 && (
                            <div className="py-6 text-center text-gray-500 dark:text-gray-400">
                                <Package className="mx-auto mb-2 h-10 w-10 text-gray-300 dark:text-gray-600" />
                                <p>
                                    {activeFilter === 'all' ? 'No rentals found.' :
                                     activeFilter === 'pending' ? 'Nothing is awaiting review.' :
                                     activeFilter === 'approved' ? 'No approved requests found.' :
                                     activeFilter === 'preparing' ? 'Nothing is being prepared.' :
                                     activeFilter === 'in_transit' ? 'Nothing is out for delivery.' :
                                     activeFilter === 'delivered' ? 'No active rentals.' :
                                     activeFilter === 'rejected' ? 'No declined requests found.' :
                                     'No completed rentals found.'}
                                </p>
                            </div>
                        )}

                        <Pager page={currentPage} total={filteredRequests.length} perPage={itemsPerPage} onPage={setCurrentPage} />
                    </div>
                </section>

                {/* Approve: the payment as the customer chose it, to check before approving */}
                {approvingRequest && (
                    <ApproveRequestModal
                        request={approvingRequest}
                        collection={approvingRequest.collection}
                        approving={approving}
                        onConfirm={handleConfirmApproval}
                        onClose={() => setSelectedRequest(null)}
                    />
                )}
            </div>

            {/* Alert Modal */}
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
                options={promptConfig.options}
                confirmText={promptConfig.options ? 'Cancel Request' : 'Submit'}
                cancelText={promptConfig.options ? 'Keep Request' : 'Cancel'}
            />
        </AppLayout>
    );
}
