import AppLayout from '@/layouts/app-layout';
import { type BreadcrumbItem } from '@/types';
import { Head, router } from '@inertiajs/react';
import { GcashPaymentField } from '@/components/gcash-payment-field';
import { TrendingUp, DollarSign, Calendar, Package, RefreshCw, Clock, Users, AlertCircle, CheckCircle, RotateCcw, ChevronLeft, ChevronRight, XCircle, Eye, Truck, Info } from 'lucide-react';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { showAlert } from '@/lib/toast';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import ConfirmModal from '@/components/confirm-modal';
import PromptModal from '@/components/prompt-modal';
import { useState } from 'react';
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

/** Deposit states, spelled the way the panelists asked for. */
const DEPOSIT_LABELS: Record<string, string> = {
    pending: 'Pending Payment',
    partial_paid: 'Partially Paid',
    partially_paid: 'Partially Paid',
    paid: 'Paid',
};

const depositLabel = (status?: string | null) => DEPOSIT_LABELS[status ?? 'pending'] ?? 'Pending Payment';

/** Reference shown against a rental and its deposit, e.g. RNT-0012. */
const rentalRef = (id: number) => `RNT-${String(id).padStart(4, '0')}`;

const getStatusLabel = (status: string) => STATUS_LABELS[status] || status;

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

    // New filter states
    const [customerNameSort, setCustomerNameSort] = useState<'asc' | 'desc' | null>(null);
    const [selectedTankType, setSelectedTankType] = useState<string>('all');

    // Deposit modal state
    const [showDepositModal, setShowDepositModal] = useState(false);
    const [selectedRequest, setSelectedRequest] = useState<number | null>(null);
    const minimumReleasePayment = rentalRequests.find((request) => request.id === selectedRequest)?.minimum_release_payment ?? 0;
    const [depositAmount, setDepositAmount] = useState('');
    const [depositError, setDepositError] = useState('');
    const [depositPaymentMethod, setDepositPaymentMethod] = useState('cash');
    const [depositReferenceNumber, setDepositReferenceNumber] = useState('');
    const [depositPaymentType, setDepositPaymentType] = useState<'partial' | 'full'>('full');
    const [depositCashAmount, setDepositCashAmount] = useState('');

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

        return statusMatch && tankTypeMatch && viewMatch;
    }).sort((a, b) => {
        if (customerNameSort) {
            const comparison = a.customer.name.localeCompare(b.customer.name);
            return customerNameSort === 'asc' ? comparison : -comparison;
        }
        return 0;
    });

    // Pagination calculations
    const totalPages = Math.ceil(filteredRequests.length / itemsPerPage);
    const startIndex = (currentPage - 1) * itemsPerPage;
    const paginatedRequests = filteredRequests.slice(startIndex, startIndex + itemsPerPage);
    const handleApprove = (id: number) => {
        setSelectedRequest(id);
        setDepositAmount('');
        setDepositError('');
        setDepositPaymentMethod('cash');
        setDepositReferenceNumber('');
        setDepositPaymentType('full');
        setDepositCashAmount('');
        setShowDepositModal(true);
    };

    const validateDepositAmount = (amount: string) => {
        const numAmount = parseFloat(amount);
        if (isNaN(numAmount) || numAmount < minimumReleasePayment) {
            setDepositError('Minimum payment is ' + formatCurrency(minimumReleasePayment));
            return false;
        }
        setDepositError('');
        return true;
    };

    const handleDepositAmountChange = (value: string) => {
        setDepositAmount(value);
        if (value) {
            validateDepositAmount(value);
        } else {
            setDepositError('');
        }
    };

    const handleConfirmApproval = () => {
        if (!validateDepositAmount(depositAmount)) {
            return;
        }

        if (depositPaymentMethod === 'gcash' && !depositReferenceNumber.trim()) {
            setDepositError('Upload the GCash receipt so the reference number can be verified.');
            return;
        }

        router.post(`/rentals/${selectedRequest}/approve`, {
            deposit_amount: depositAmount,
            payment_method: depositPaymentMethod,
            deposit_payment_method: depositPaymentMethod,
            reference_number: depositReferenceNumber,
            deposit_reference_number: depositReferenceNumber,
            payment_type: depositPaymentType,
            cash_amount: depositPaymentMethod === 'cash' ? depositCashAmount : undefined,
        }, {
            onSuccess: (page) => {
                const error = flashError(page);
                if (error) {
                    showAlert('Not approved', error, 'error');
                } else {
                    showAlert('Success', 'Rental request approved successfully!', 'success');
                }
                handleCloseModal();
            },
            onError: (errors) => {
                setDepositError(errors.deposit_amount || 'Failed to approve request. Please try again.');
            }
        });
    };

    const handleCloseModal = () => {
        const numAmount = parseFloat(depositAmount);

        // Always validate if there's any deposit amount entered
        if (depositAmount !== '') {
            if (isNaN(numAmount) || numAmount < minimumReleasePayment) {
                // Don't close modal if deposit amount is below minimum
                setDepositError('Please enter a payment of at least ' + formatCurrency(minimumReleasePayment) + ' before closing.');
                return;
            }
        }

        setShowDepositModal(false);
        setSelectedRequest(null);
        setDepositAmount('');
        setDepositError('');
        setDepositReferenceNumber('');
        setDepositPaymentType('full');
        setDepositCashAmount('');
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

    const breadcrumbs: BreadcrumbItem[] = [
        { title: 'Dashboard', href: '/dashboard' },
        { title: 'Rentals', href: '/rentals' }
    ];

    // Deposit modal computed payment values
    const depositAmountNum = parseFloat(depositAmount) || 0;
    const depositCashAmountNum = parseFloat(depositCashAmount) || 0;
    const depositChange = depositPaymentMethod === 'cash' ? Math.max(depositCashAmountNum - depositAmountNum, 0) : 0;
    const depositGcashMissingReference = depositPaymentMethod === 'gcash' && !depositReferenceNumber.trim();

    return (
        <AppLayout>
            <Head title="Rentals - Admin" />
            <div className="min-h-screen bg-gray-50 dark:bg-gray-900 p-4 sm:p-6">
                {/* Breadcrumbs */}
                <div className="flex items-center space-x-2 text-sm text-muted-foreground mb-6">
                    <Breadcrumbs breadcrumbs={breadcrumbs} />
                </div>

                {/* Header */}
                <div className="mb-8 animate-fadeInUp">
                    <h1 className="text-3xl font-bold text-gray-800 dark:text-gray-100 mb-2">Rentals</h1>
                    <p className="text-gray-600 dark:text-gray-400">Manage rental requests, active rentals, returns, and completed transactions.</p>
                </div>

                {/* Stats Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4 mb-8">
                    {/* All Requests Card */}
                    <div
                        onClick={() => handleFilterChange('all')}
                        className={`bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6 border-l-4 cursor-pointer transition-all hover:shadow-xl animate-fadeInUp ${
                            activeFilter === 'all' ? 'border-blue-600 ring-2 ring-blue-200 dark:ring-blue-900/40' : 'border-blue-500'
                        }`}
                        style={{ animationDelay: '0.1s' }}
                    >
                        <div className="flex items-center justify-between">
                            <div>
                                <p className="text-gray-500 dark:text-gray-400 text-sm">Total Requests</p>
                                <p className="text-2xl font-bold text-gray-800 dark:text-gray-100">{rentalRequests.length}</p>
                            </div>
                            <div className="w-12 h-12 bg-blue-100 dark:bg-blue-900/40 rounded-full flex items-center justify-center">
                                <span className="font-bold text-muted-foreground">₱</span>
                            </div>
                        </div>
                    </div>

                    {/* Pending Card */}
                    <div
                        onClick={() => handleFilterChange('pending')}
                        className={`bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6 border-l-4 cursor-pointer transition-all hover:shadow-xl animate-fadeInUp ${
                            activeFilter === 'pending' ? 'border-yellow-600 ring-2 ring-yellow-200 dark:ring-yellow-900/40' : 'border-yellow-500'
                        }`}
                        style={{ animationDelay: '0.2s' }}
                    >
                        <div className="flex items-center justify-between">
                            <div>
                                {/* Was "Order Placed" while the badge two columns over already said Pending Review. */}
                                <p className="text-gray-500 dark:text-gray-400 text-sm">Pending Review</p>
                                <p className="text-2xl font-bold text-gray-800 dark:text-gray-100">
                                    {rentalRequests.filter(r => r.status === 'pending').length}
                                </p>
                            </div>
                            <div className="w-12 h-12 bg-yellow-100 dark:bg-yellow-900/40 rounded-full flex items-center justify-center">
                                <Calendar className="w-6 h-6 text-yellow-600 dark:text-yellow-300" />
                            </div>
                        </div>
                    </div>

                    {/* Approved Card */}
                    <div
                        onClick={() => handleFilterChange('approved')}
                        className={`bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6 border-l-4 cursor-pointer transition-all hover:shadow-xl animate-fadeInUp ${
                            activeFilter === 'approved' ? 'border-green-600 ring-2 ring-green-200 dark:ring-green-900/40' : 'border-green-500'
                        }`}
                        style={{ animationDelay: '0.3s' }}
                    >
                        <div className="flex items-center justify-between">
                            <div>
                                <p className="text-gray-500 dark:text-gray-400 text-sm">Confirmed</p>
                                <p className="text-2xl font-bold text-gray-800 dark:text-gray-100">
                                    {rentalRequests.filter(r => r.status === 'approved').length}
                                </p>
                            </div>
                            <div className="w-12 h-12 bg-green-100 dark:bg-green-900/40 rounded-full flex items-center justify-center">
                                <CheckCircle className="w-6 h-6 text-green-600 dark:text-green-300" />
                            </div>
                        </div>
                    </div>

                    {/* Declined Card */}
                    <div
                        onClick={() => handleFilterChange('rejected')}
                        className={`bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6 border-l-4 cursor-pointer transition-all hover:shadow-xl animate-fadeInUp ${
                            activeFilter === 'rejected' ? 'border-red-600 ring-2 ring-red-200 dark:ring-red-900/40' : 'border-red-500'
                        }`}
                        style={{ animationDelay: '0.4s' }}
                    >
                        <div className="flex items-center justify-between">
                            <div>
                                <p className="text-gray-500 dark:text-gray-400 text-sm">Declined</p>
                                <p className="text-2xl font-bold text-gray-800 dark:text-gray-100">
                                    {rentalRequests.filter(r => r.status === 'rejected').length}
                                </p>
                            </div>
                            <div className="w-12 h-12 bg-red-100 dark:bg-red-900/40 rounded-full flex items-center justify-center">
                                <AlertCircle className="w-6 h-6 text-red-600 dark:text-red-300" />
                            </div>
                        </div>
                    </div>

                    {/* Completed Card */}
                    <div
                        onClick={() => handleFilterChange('completed')}
                        className={`bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6 border-l-4 cursor-pointer transition-all hover:shadow-xl animate-fadeInUp ${
                            activeFilter === 'completed' ? 'border-purple-600 ring-2 ring-purple-200 dark:ring-purple-900/40' : 'border-purple-500'
                        }`}
                        style={{ animationDelay: '0.5s' }}
                    >
                        <div className="flex items-center justify-between">
                            <div>
                                <p className="text-gray-500 dark:text-gray-400 text-sm">Completed</p>
                                <p className="text-2xl font-bold text-gray-800 dark:text-gray-100">
                                    {rentalRequests.filter(r => r.status === 'completed').length}
                                </p>
                            </div>
                            <div className="w-12 h-12 bg-purple-100 dark:bg-purple-900/40 rounded-full flex items-center justify-center">
                                <CheckCircle className="w-6 h-6 text-purple-600 dark:text-purple-300" />
                            </div>
                        </div>
                    </div>

                    {/* Canceled Card */}
                    <div
                        onClick={() => handleFilterChange('canceled')}
                        className={`bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6 border-l-4 cursor-pointer transition-all hover:shadow-xl animate-fadeInUp ${
                            activeFilter === 'canceled' ? 'border-gray-600 ring-2 ring-gray-200 dark:ring-gray-700' : 'border-gray-500'
                        }`}
                        style={{ animationDelay: '0.6s' }}
                    >
                        <div className="flex items-center justify-between">
                            <div>
                                <p className="text-gray-500 dark:text-gray-400 text-sm">Cancelled</p>
                                <p className="text-2xl font-bold text-gray-800 dark:text-gray-100">
                                    {rentalRequests.filter(r => r.status === 'canceled').length}
                                </p>
                            </div>
                            <div className="w-12 h-12 bg-gray-100 dark:bg-gray-700 rounded-full flex items-center justify-center">
                                <XCircle className="w-6 h-6 text-gray-600 dark:text-gray-300" />
                            </div>
                        </div>
                    </div>
                </div>

                {/* Says why the list is narrowed when the user arrived from a
                    dashboard KPI card, and offers the way back out. */}
                {activeView !== 'none' && (
                    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-900/20 px-4 py-3">
                        <p className="text-sm font-medium text-blue-800 dark:text-blue-300">
                            Filtered: {LIFECYCLE_VIEW_LABELS[activeView]} · {filteredRequests.length}{' '}
                            {filteredRequests.length === 1 ? 'rental' : 'rentals'}
                        </p>
                        <button
                            type="button"
                            onClick={clearLifecycleView}
                            className="rounded-lg border border-blue-300 dark:border-blue-700 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300 transition-colors hover:bg-blue-100 dark:hover:bg-blue-900/40"
                        >
                            Show all rentals
                        </button>
                    </div>
                )}

                {/* Rental Requests Table */}
                <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6 animate-fadeInUp" style={{ animationDelay: '0.7s' }}>
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
                        <h2 className="text-xl font-bold text-gray-800 dark:text-gray-100">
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
                    </div>

                    {/* Filter Controls */}
                    <div className="bg-gray-50 dark:bg-gray-900 rounded-lg p-4 mb-4">
                        <div className="flex flex-col sm:flex-row sm:flex-wrap gap-4">
                            {/* Customer Name Sort */}
                            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                                <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Customer Name:</label>
                                <select
                                    value={customerNameSort || ''}
                                    onChange={(e) => {
                                        setCustomerNameSort(e.target.value as 'asc' | 'desc' | null);
                                        setCurrentPage(1);
                                    }}
                                    className="px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent dark:bg-gray-900 dark:border-gray-600 dark:text-gray-100"
                                >
                                    <option value="">All Customers</option>
                                    <option value="asc">Name A-Z</option>
                                    <option value="desc">Name Z-A</option>
                                </select>
                            </div>

                            {/* Tank Type Filter */}
                            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                                <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Tank Type:</label>
                                <select
                                    value={selectedTankType}
                                    onChange={(e) => {
                                        setSelectedTankType(e.target.value);
                                        setCurrentPage(1);
                                    }}
                                    className="px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent dark:bg-gray-900 dark:border-gray-600 dark:text-gray-100"
                                >
                                    <option value="all">All Tank Types</option>
                                    {uniqueTankTypes.map(tankType => (
                                        <option key={tankType} value={tankType}>{tankType}</option>
                                    ))}
                                </select>
                            </div>

                            {/* Status Filter */}
                            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                                <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Status:</label>
                                <select
                                    value={activeFilter}
                                    onChange={(e) => {
                                        handleFilterChange(e.target.value as StatusFilter);
                                    }}
                                    className="px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent dark:bg-gray-900 dark:border-gray-600 dark:text-gray-100"
                                >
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
                    </div>

                    <div className="overflow-x-auto">
                        <table className="min-w-max w-full text-sm">
                            <thead>
                                <tr className="border-b border-gray-200 dark:border-gray-700">
                                    <th className="text-left py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Customer</th>
                                    <th className="text-left py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Tank Type</th>
                                    <th className="text-left py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Quantity</th>
                                    <th className="text-left py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Rental Period</th>
                                    <th className="text-left py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Submitted</th>
                                    <th className="text-left py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Waiting</th>
                                    <th className="text-left py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Status</th>
                                    <th className="text-left py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Actions</th>
                                    {activeFilter !== 'canceled' && activeFilter !== 'rejected' && <th className="text-left py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Return</th>}
                                </tr>
                            </thead>
                            <tbody>
                                {paginatedRequests.map((request) => (
                                    <tr key={request.id} className="border-b border-gray-100 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700">
                                        <td className="py-3 px-4">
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
                                                            {request.tank_size && (
                                                                <p className="text-xs text-gray-500 dark:text-gray-400">Size: {request.tank_size}</p>
                                                            )}
                                                            <div className="flex justify-between text-gray-600 dark:text-gray-400">
                                                                <span>Rental period</span>
                                                                <span>{new Date(request.start_date).toLocaleDateString()} – {new Date(request.end_date).toLocaleDateString()}</span>
                                                            </div>
                                                            {request.rental ? (
                                                                <>
                                                                    <div className="flex justify-between text-gray-600 dark:text-gray-400">
                                                                        <span>Total amount</span>
                                                                        <span>{formatCurrency(request.rental.total_amount)}</span>
                                                                    </div>
                                                                    <div className="flex justify-between text-gray-600 dark:text-gray-400">
                                                                        <span>Amount paid</span>
                                                                        <span>{formatCurrency(request.rental.amount_paid)}</span>
                                                                    </div>
                                                                    <div className="flex justify-between font-medium">
                                                                        <span>Outstanding</span>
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
                                        <td className="py-3 px-4 text-gray-800 dark:text-gray-100">
                                            <div>{request.tank_type}</div>
                                            {request.tank_size && (
                                                <div className="text-xs text-gray-500 dark:text-gray-400">{request.tank_size}</div>
                                            )}
                                        </td>
                                        <td className="py-3 px-4 text-gray-800 dark:text-gray-100">{request.quantity}</td>
                                        <td className="py-3 px-4">
                                            <div className="text-gray-800 dark:text-gray-100">
                                                <div>{new Date(request.start_date).toLocaleDateString()}</div>
                                                <div className="text-xs text-gray-500 dark:text-gray-400">to {new Date(request.end_date).toLocaleDateString()}</div>
                                            </div>
                                        </td>
                                        <td className="py-3 px-4 text-gray-800 dark:text-gray-100">
                                            {request.created_at ? new Date(request.created_at).toLocaleDateString() : '—'}
                                        </td>
                                        <td className="py-3 px-4">
                                            {(() => {
                                                // Only a request still awaiting a decision is "waiting";
                                                // once it is approved or declined the clock has stopped.
                                                if (request.status !== 'pending') {
                                                    return <span className="text-xs text-gray-400 dark:text-gray-500">—</span>;
                                                }
                                                const waited = daysWaiting(request.created_at);
                                                if (waited === null) {
                                                    return <span className="text-xs text-gray-400 dark:text-gray-500">—</span>;
                                                }
                                                return (
                                                    <span className={`px-2 py-1 text-xs rounded-full font-medium ${
                                                        waited >= 3
                                                            ? 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300'
                                                            : waited >= 1
                                                              ? 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300'
                                                              : 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300'
                                                    }`}>
                                                        {waited === 0 ? 'Today' : `${waited} ${waited === 1 ? 'day' : 'days'}`}
                                                    </span>
                                                );
                                            })()}
                                        </td>
                                        <td className="py-3 px-4">
                                            <span className={`px-2 py-1 text-xs rounded-full ${getStatusBadge(request.status)}`}>
                                                {getStatusLabel(request.status)}
                                            </span>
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
                                        <td className="py-3 px-4">
                                            <div className="flex flex-wrap gap-2">
                                                <a
                                                    href={`/rentals/${request.id}`}
                                                    className="text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300"
                                                    title="View Rental"
                                                >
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
                                                        <button
                                                            onClick={() => handleReject(request.id)}
                                                            className="text-red-600 hover:text-red-800 dark:text-red-400 dark:hover:text-red-300"
                                                            title="Reject"
                                                        >
                                                            <AlertCircle className="w-4 h-4" />
                                                        </button>
                                                        <button
                                                            onClick={() => handleCancel(request.id)}
                                                            className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
                                                            title="Cancel Request"
                                                        >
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
                                        {activeFilter !== 'canceled' && activeFilter !== 'rejected' && (
                                        <td className="py-3 px-4">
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
                                            {request.status === 'completed' && (
                                                <span className="text-xs text-gray-500 dark:text-gray-400">Returned</span>
                                            )}
                                        </td>
                                        )}
                                    </tr>
                                ))}
                            </tbody>
                        </table>

                        {filteredRequests.length === 0 && (
                            <div className="text-center py-8 text-gray-500 dark:text-gray-400">
                                <Package className="w-12 h-12 mx-auto mb-3 text-gray-300 dark:text-gray-600" />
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

                        {/* Pagination Controls */}
                        {filteredRequests.length > itemsPerPage && (
                            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mt-6 pt-4 border-t border-gray-200 dark:border-gray-700">
                                <div className="text-sm text-gray-600 dark:text-gray-400">
                                    Showing {startIndex + 1} to {Math.min(startIndex + itemsPerPage, filteredRequests.length)} of {filteredRequests.length} results
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                    <button
                                        onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                                        disabled={currentPage === 1}
                                        className="px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 disabled:opacity-50 disabled:cursor-not-allowed transition-colors dark:bg-gray-700 dark:text-gray-300 dark:hover:bg-gray-600"
                                    >
                                        Previous
                                    </button>
                                    <div className="flex flex-wrap items-center gap-1">
                                        {Array.from({ length: totalPages }, (_, i) => i + 1).map(page => (
                                            <button
                                                key={page}
                                                onClick={() => setCurrentPage(page)}
                                                className={`w-10 h-10 rounded-lg transition-colors ${
                                                    currentPage === page
                                                        ? 'bg-blue-600 text-white'
                                                        : 'bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-700 dark:text-gray-300 dark:hover:bg-gray-600'
                                                }`}
                                            >
                                                {page}
                                            </button>
                                        ))}
                                    </div>
                                    <button
                                        onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                                        disabled={currentPage === totalPages}
                                        className="px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 disabled:opacity-50 disabled:cursor-not-allowed transition-colors dark:bg-gray-700 dark:text-gray-300 dark:hover:bg-gray-600"
                                    >
                                        Next
                                    </button>
                                </div>
                            </div>
                        )}


                    </div>
                </div>

                {/* Deposit Information Table */}
                {rentalRequests.some(r => r.rental) && (
                    <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6 mt-6 animate-fadeInUp" style={{ animationDelay: '0.8s' }}>
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
                            <h2 className="text-xl font-bold text-gray-800 dark:text-gray-100">Deposit Information</h2>
                            <div className="bg-yellow-50 border border-yellow-200 rounded-lg px-3 py-2 dark:bg-yellow-900/20 dark:border-yellow-800">
                                <p className="text-xs text-yellow-800 font-medium dark:text-yellow-300">
                                    Minimum payment follows the rental terms.
                                </p>
                            </div>
                        </div>

                        <div className="overflow-x-auto">
                            <table className="min-w-max w-full text-sm">
                                <thead>
                                    <tr className="border-b border-gray-200 dark:border-gray-700">
                                        <th className="text-left py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Rental Ref.</th>
                                        <th className="text-left py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Type</th>
                                        <th className="text-left py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Deposit Amount</th>
                                        <th className="text-left py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Date</th>
                                        <th className="text-left py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Status</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {rentalRequests.filter(r => r.rental).map((request) => (
                                        <tr key={request.id} className="border-b border-gray-100 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700">
                                            <td className="py-3 px-4 font-mono text-xs text-gray-800 dark:text-gray-100">
                                                {rentalRef(request.id)}
                                            </td>
                                            <td className="py-3 px-4 text-gray-800 dark:text-gray-100">
                                                {request.rental?.deposit_type || 'Security Deposit'}
                                            </td>
                                            <td className="py-3 px-4 text-gray-800 dark:text-gray-100">
                                                {request.rental?.deposit_amount !== null && request.rental?.deposit_amount !== undefined ? (
                                                    <div>
                                                        <span className={Number(request.rental.deposit_amount) < request.minimum_release_payment ? "text-red-600 font-semibold dark:text-red-400" : ""}>
                                                            ₱{Number(request.rental.deposit_amount).toFixed(2)}
                                                        </span>
                                                        {Number(request.rental.deposit_amount) < request.minimum_release_payment && (
                                                            <div className="text-xs text-red-500 mt-1 dark:text-red-400">
                                                                Below minimum ({formatCurrency(request.minimum_release_payment)})
                                                            </div>
                                                        )}
                                                    </div>
                                                ) : (
                                                    <span className="text-red-600 font-semibold dark:text-red-400">₱0.00</span>
                                                )}
                                            </td>
                                            <td className="py-3 px-4 text-gray-800 dark:text-gray-100">
                                                {request.rental?.deposit_payment_date ?
                                                    new Date(request.rental.deposit_payment_date).toLocaleDateString('en-US', {
                                                        month: '2-digit',
                                                        day: '2-digit',
                                                        year: 'numeric'
                                                    }) :
                                                    new Date().toLocaleDateString('en-US', {
                                                        month: '2-digit',
                                                        day: '2-digit',
                                                        year: 'numeric'
                                                    })
                                                }
                                            </td>
                                            <td className="py-3 px-4">
                                                <span className={`px-2 py-1 text-xs rounded-full ${
                                                    request.rental?.deposit_status === 'paid' ? 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300' :
                                                    request.rental?.deposit_status === 'pending' ? 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300' :
                                                    'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300'
                                                }`}>
                                                    {depositLabel(request.rental?.deposit_status)}
                                                </span>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>

                            {rentalRequests.filter(r => r.rental).length === 0 && (
                                <div className="text-center py-8 text-gray-500 dark:text-gray-400">
                                    <Package className="w-12 h-12 mx-auto mb-3 text-gray-300 dark:text-gray-600" />
                                    <p>No deposit information found.</p>
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {/* Deposit Modal */}
                {showDepositModal && (
                    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4" onClick={(e) => {
                        // Prevent closing when clicking outside if deposit is invalid
                        const numAmount = parseFloat(depositAmount);
                        if (depositAmount !== '' && (isNaN(numAmount) || numAmount < minimumReleasePayment)) {
                            e.stopPropagation();
                            setDepositError('Please enter a payment of at least ' + formatCurrency(minimumReleasePayment) + ' before closing.');
                        }
                    }}>
                        <div className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl p-6 w-full max-w-md max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
                            <div className="flex items-start justify-between gap-3 mb-4">
                                <h3 className="text-xl font-bold text-gray-800 dark:text-gray-100">Deposit Information</h3>
                                <button
                                    onClick={handleCloseModal}
                                    className="text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300"
                                >
                                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                                    </svg>
                                </button>
                            </div>

                            <div className="mb-4">
                                <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3 mb-4 dark:bg-yellow-900/20 dark:border-yellow-800">
                                    <p className="text-sm text-yellow-800 font-medium dark:text-yellow-300">
                                        Minimum payment: {formatCurrency(minimumReleasePayment)}
                                    </p>
                                </div>

                                <div className="mb-4">
                                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Payment Type</label>
                                    <div className="flex gap-2">
                                        <button
                                            type="button"
                                            onClick={() => setDepositPaymentType('partial')}
                                            className={`flex-1 px-3 py-2 rounded-lg text-sm font-medium border transition-colors ${
                                                depositPaymentType === 'partial'
                                                    ? 'bg-blue-600 text-white border-blue-600'
                                                    : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50 dark:bg-gray-900 dark:text-gray-300 dark:border-gray-600 dark:hover:bg-gray-700'
                                            }`}
                                        >
                                            Partial Payment
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setDepositPaymentType('full')}
                                            className={`flex-1 px-3 py-2 rounded-lg text-sm font-medium border transition-colors ${
                                                depositPaymentType === 'full'
                                                    ? 'bg-blue-600 text-white border-blue-600'
                                                    : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50 dark:bg-gray-900 dark:text-gray-300 dark:border-gray-600 dark:hover:bg-gray-700'
                                            }`}
                                        >
                                            Full Payment
                                        </button>
                                    </div>
                                </div>

                                <div className="mb-4">
                                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Deposit Amount (₱)</label>
                                    <input
                                        type="number"
                                        value={depositAmount}
                                        onChange={(e) => handleDepositAmountChange(e.target.value)}
                                        className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 dark:bg-gray-900 dark:text-gray-100 ${
                                            depositError ? 'border-red-500' : 'border-gray-300 dark:border-gray-600'
                                        }`}
                                        placeholder="Enter deposit amount"
                                        min={minimumReleasePayment}
                                        step="0.01"
                                    />
                                    {depositError && (
                                        <p className="text-red-500 text-sm mt-1 dark:text-red-400">{depositError}</p>
                                    )}
                                    {depositPaymentType === 'full' && (
                                        <p className="text-xs text-gray-500 mt-1 dark:text-gray-400">
                                            Total rental cost isn't calculated until after approval — enter the full amount the customer is paying now.
                                        </p>
                                    )}
                                </div>

                                <div className="mb-4">
                                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Payment Method</label>
                                    <select
                                        value={depositPaymentMethod}
                                        onChange={(e) => setDepositPaymentMethod(e.target.value)}
                                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 dark:bg-gray-900 dark:border-gray-600 dark:text-gray-100"
                                    >
                                        <option value="cash">Cash</option>
                                        <option value="gcash">GCash</option>
                                    </select>
                                </div>

                                {depositPaymentMethod === 'cash' && (
                                    <div className="mb-4 grid grid-cols-2 gap-3">
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Cash Amount (₱)</label>
                                            <input
                                                type="number"
                                                value={depositCashAmount}
                                                onChange={(e) => setDepositCashAmount(e.target.value)}
                                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 dark:bg-gray-900 dark:border-gray-600 dark:text-gray-100"
                                                placeholder="Amount tendered"
                                                min="0"
                                                step="0.01"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Change (₱)</label>
                                            <input
                                                type="text"
                                                value={depositChange.toFixed(2)}
                                                disabled
                                                className="w-full px-3 py-2 border border-gray-300 rounded-lg bg-gray-100 text-gray-600 dark:bg-gray-700 dark:border-gray-600 dark:text-gray-400"
                                            />
                                        </div>
                                    </div>
                                )}

                                {depositPaymentMethod === 'gcash' && (
                                    <div className="mb-4">
                                        <GcashPaymentField
                                            audience="staff"
                                            amount={depositAmountNum}
                                            value={depositReferenceNumber}
                                            onChange={setDepositReferenceNumber}
                                            error={depositGcashMissingReference ? 'Scan the QR or upload the GCash receipt to verify this payment.' : undefined}
                                        />
                                    </div>
                                )}

                                <div className="mb-4 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800 dark:bg-blue-900/20 dark:border-blue-800 dark:text-blue-300">
                                    <div className="flex justify-between">
                                        <span>Amount Paying Now:</span>
                                        <span className="font-semibold">₱{depositAmountNum.toFixed(2)}</span>
                                    </div>
                                    <div className="flex justify-between font-bold mt-1">
                                        <span>Outstanding Balance:</span>
                                        <span>Calculated after approval</span>
                                    </div>
                                </div>
                            </div>

                            <div className="flex flex-col-reverse sm:flex-row gap-3">
                                <button
                                    onClick={handleCloseModal}
                                    className="flex-1 px-4 py-2 bg-gray-200 text-gray-800 rounded-lg hover:bg-gray-300 transition-colors dark:bg-gray-700 dark:text-gray-200 dark:hover:bg-gray-600"
                                >
                                    Cancel
                                </button>
                                <button
                                    onClick={handleConfirmApproval}
                                    className="flex-1 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                    disabled={!depositAmount || parseFloat(depositAmount) < minimumReleasePayment || depositGcashMissingReference}
                                >
                                    Approve with Deposit
                                </button>
                            </div>
                        </div>
                    </div>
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
