import AppLayout from '@/layouts/app-layout';
import { type BreadcrumbItem } from '@/types';
import { Head, router, usePage } from '@inertiajs/react';
import { GcashPaymentField } from '@/components/gcash-payment-field';
import { Users, Package, Calendar, Phone, MapPin, CheckCircle, AlertCircle, ArrowLeft, Edit, X, Truck } from 'lucide-react';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { useEffect, useState } from 'react';
import ConfirmModal from '@/components/confirm-modal';
import { showAlert } from '@/lib/toast';
import PromptModal from '@/components/prompt-modal';
import { storageUrl } from '@/utils/storage';
import { PaymentDetailsCard, type PaymentDetails, type BillingSummary } from '@/components/rentals/payment-details-card';
import DepositPlanCard, { type DepositPlanStatus } from '@/components/rentals/deposit-plan-card';
import { useLiveRefresh } from '@/hooks/use-live-refresh';

interface Customer {
    id: number;
    name: string;
    email: string;
}

interface Product {
    id: number;
    name: string;
}

interface Rental {
    id: number;
    status: string;
    pickup_date?: string;
    return_date?: string;
    total_amount?: number;
    notes?: string;
    deposit_type?: string;
    deposit_amount?: number;
    deposit_payment_method?: string;
    deposit_payment_date?: string;
    deposit_status?: string;
    deposit_reference_number?: string;
    /** Deposit or Full Payment; 'partial' only on older rentals. */
    payment_type?: 'partial' | 'full' | 'deposit';
    cash_amount?: number;
    change_amount?: number;
}

interface RentalRequest {
    minimum_release_payment: number;
    rental_charge?: number | string | null;
    security_deposit?: number | string | null;
    delivery_fee?: number | string | null;
    estimated_total?: number | string | null;
    fulfillment_method?: 'delivery' | 'pickup' | null;
    id: number;
    customer: Customer;
    product?: Product;
    tank_type: string;
    tank_size?: string;
    quantity: number;
    start_date: string;
    end_date: string;
    purpose: string;
    contact_number: string;
    address: string;
    delivery_address?: string;
    status: 'pending' | 'approved' | 'preparing' | 'rejected' | 'completed' | 'delivered' | 'in_transit' | 'canceled';
    admin_notes?: string;
    rejected_reason?: string;
    created_at: string;
    rental?: Rental;
    pod_photo?: string | null;
    pod_signed_by?: string | null;
    pod_notes?: string | null;
    pod_delivered_at?: string | null;
}

/** What the customer pays on delivery or pickup, as they chose it (RentalRequest::collection()). */
interface Collection {
    method: 'cash' | 'gcash';
    amount: number;
    cash_amount: number | null;
    change: number;
    collect: number;
    balance_later: number;
}

interface Props {
    rentalRequest: RentalRequest & PaymentDetails;
    collection?: Collection | null;
    billing?: BillingSummary | null;
    /** Paid by Deposit: deductions so far and the refund due on return. */
    depositPlan?: DepositPlanStatus | null;
    // Offered when rejecting the GCash payment (config/gcash.php).
    paymentRejectionReasons?: string[];
}

/**
 * Matches the rentals list word for word. This page had kept the older
 * Order Placed / Confirmed / Delivered wording after the list moved on, so
 * the same request read differently depending on which screen you opened it
 * from.
 *
 * Cancelled is spelled out here rather than abbreviated: a request can only
 * be cancelled while pending, so no tank has been released, and this is the
 * page where someone asks which side of release it fell on. The list keeps
 * the short badge — that column already carries eight other statuses.
 */
const STATUS_LABELS: Record<string, string> = {
    pending: 'Pending Review',
    approved: 'Approved',
    preparing: 'Preparing',
    in_transit: 'Out for Delivery',
    delivered: 'Active Rental',
    completed: 'Completed',
    rejected: 'Declined',
    canceled: 'Cancelled before release',
};

const getStatusLabel = (status: string) => STATUS_LABELS[status] || status;

export default function RentalShow({ rentalRequest, billing, depositPlan, collection = null, paymentRejectionReasons = [] }: Props) {
    // The status moves on as the rider starts and delivers; no refresh needed.
    useLiveRefresh(['rentalRequest', 'billing', 'depositPlan', 'navCounts']);
    // What the server said about the last action: approve refused, payment
    // confirmed, request cancelled. Nothing on this page showed it before.
    const { flash } = usePage<{ flash?: { success?: string; error?: string } }>().props;
    useEffect(() => {
        if (flash?.success) showAlert('Done', flash.success, 'success');
        if (flash?.error) showAlert('Could not continue', flash.error, 'error');
    }, [flash?.success, flash?.error]);

    // A GCash payment still to be compared with the order. Approve waits for it.
    const paymentAwaiting = rentalRequest.status === 'pending' && rentalRequest.payment_review === 'awaiting';
    const [showRejectPayment, setShowRejectPayment] = useState(false);

    const [showDepositModal, setShowDepositModal] = useState(false);
    const [showPaymentModal, setShowPaymentModal] = useState(false);
    const [depositForm, setDepositForm] = useState({
        amount: '',
        payment_method: 'cash',
        type: 'security',
        reference_number: '',
        notes: '',
        cash_amount: ''
    });
    const [paymentForm, setPaymentForm] = useState({
        amount: '',
        payment_method: 'cash',
        reference_number: '',
        notes: '',
        cash_amount: ''
    });
    const [depositError, setDepositError] = useState('');
    const [paymentError, setPaymentError] = useState('');

    const formatCurrency = (value: number | string | null | undefined) =>
        new Intl.NumberFormat('en-PH', {
            style: 'currency',
            currency: 'PHP',
            minimumFractionDigits: 2,
        }).format(Number(value ?? 0));

    const depositAmount = rentalRequest.rental?.deposit_amount ?? 0;
    const minimumReleasePayment = rentalRequest.minimum_release_payment;
    const totalRentalCost = rentalRequest.rental?.total_amount ?? null;
    const remainingBalance = totalRentalCost !== null ? Math.max(totalRentalCost - depositAmount, 0) : null;
    const depositStatus = rentalRequest.rental?.deposit_status ?? 'pending';

    // Deposit modal computed payment values
    const depositFormAmountNum = parseFloat(depositForm.amount) || 0;
    const depositFormCashAmountNum = parseFloat(depositForm.cash_amount) || 0;
    const depositFormChange = depositForm.payment_method === 'cash' ? Math.max(depositFormCashAmountNum - depositFormAmountNum, 0) : 0;
    const depositFormGcashMissingReference = depositForm.payment_method === 'gcash' && !depositForm.reference_number.trim();
    const depositFormOutstandingBalance = totalRentalCost !== null ? Math.max(totalRentalCost - depositFormAmountNum, 0) : null;

    // Pay-remaining-balance modal computed payment values
    const paymentFormAmountNum = parseFloat(paymentForm.amount) || 0;
    const paymentFormCashAmountNum = parseFloat(paymentForm.cash_amount) || 0;
    const paymentFormChange = paymentForm.payment_method === 'cash' ? Math.max(paymentFormCashAmountNum - paymentFormAmountNum, 0) : 0;
    const paymentFormGcashMissingReference = paymentForm.payment_method === 'gcash' && !paymentForm.reference_number.trim();
    const paymentFormOutstandingBalance = totalRentalCost !== null ? Math.max(totalRentalCost - depositAmount - paymentFormAmountNum, 0) : null;

    // "Amount to Collect Upon Delivery": the cash the customer chose to hand over
    // (nothing for GCash). Content owed by Deposit is paid later, not on delivery.
    const amountToCollectUponDelivery =
        collection && collection.collect > 0 && (rentalRequest.status === 'preparing' || rentalRequest.status === 'in_transit')
            ? collection.collect
            : null;

    // Approve shows the payment the customer chose; it is not entered again here.
    const [showApproveModal, setShowApproveModal] = useState(false);
    const [approving, setApproving] = useState(false);

    // Modal states
    const [showConfirmModal, setShowConfirmModal] = useState(false);
    const [showPromptModal, setShowPromptModal] = useState(false);
    const [promptConfig, setPromptConfig] = useState({
        title: '',
        message: '',
        placeholder: '',
        onConfirm: (value: string) => {},
        type: 'info' as 'info' | 'warning' | 'danger'
    });
    const [confirmConfig, setConfirmConfig] = useState({
        title: '',
        message: '',
        onConfirm: () => {},
        type: 'warning' as 'warning' | 'danger' | 'info'
    });

    const showConfirm = (title: string, message: string, onConfirm: () => void, type: 'warning' | 'danger' | 'info' = 'warning') => {
        setConfirmConfig({ title, message, onConfirm, type });
        setShowConfirmModal(true);
    };

    const showPrompt = (title: string, message: string, placeholder: string, onConfirm: (value: string) => void, type: 'info' | 'warning' | 'danger' = 'info') => {
        setPromptConfig({ title, message, placeholder, onConfirm, type });
        setShowPromptModal(true);
    };

    const getDepositStatusBadge = (status: string) => {
        const badges: Record<string, string> = {
            paid: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
            pending: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
            refunded: 'bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300',
            overdue: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
        };
        return badges[status] ?? 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300';
    };

    const handleApprove = () => {
        setShowApproveModal(true);
    };

    const confirmApprove = () => {
        setApproving(true);
        // No overrides: the server records the request's own payment type, method, amount and cash.
        router.post(`/rentals/${rentalRequest.id}/approve`, {}, {
            preserveScroll: true,
            onSuccess: () => setShowApproveModal(false),
            onFinish: () => setApproving(false),
        });
    };

    const handleConfirmPayment = () => {
        const reference = rentalRequest.reference_number ? ` with reference ${rentalRequest.reference_number}` : '';
        showConfirm(
            'Confirm Payment',
            `Does the receipt show ${formatCurrency(rentalRequest.amount_paid)}${reference}, paid to MV Oxygen Trading? Confirming lets you approve the request.`,
            () => router.post(`/rentals/${rentalRequest.id}/payment/confirm`, {}, { preserveScroll: true }),
            'info'
        );
    };

    const handleRejectPayment = (reason: string) => {
        router.post(`/rentals/${rentalRequest.id}/payment/reject`, { reason }, { preserveScroll: true });
    };

    const handleUpdateDeposit = () => {
        if (!rentalRequest.rental) {
            showAlert('Error', 'No rental record found', 'error');
            return;
        }
        if (!validateDepositAmount(depositForm.amount)) {
            return;
        }
        if (depositForm.payment_method === 'gcash' && !depositForm.reference_number.trim()) {
            setDepositError('Reference number is required for GCash payments.');
            return;
        }
        router.post(`/rentals/${rentalRequest.rental.id}/deposit`, {
            amount: depositForm.amount,
            payment_method: depositForm.payment_method,
            deposit_type: depositForm.type,
            reference_number: depositForm.reference_number,
            notes: depositForm.notes,
            cash_amount: depositForm.payment_method === 'cash' ? depositForm.cash_amount : undefined,
        }, {
            onSuccess: () => {
                setShowDepositModal(false);
                router.reload();
            }
        });
    };

    const handleOpenDepositModal = () => {
        // Pre-populate form with existing deposit information if it exists
        if (rentalRequest.rental && rentalRequest.rental.deposit_amount) {
            setDepositForm({
                amount: rentalRequest.rental.deposit_amount.toString(),
                payment_method: rentalRequest.rental.deposit_payment_method || 'cash',
                type: rentalRequest.rental.deposit_type || 'security',
                reference_number: rentalRequest.rental.deposit_reference_number || '',
                notes: '',
                cash_amount: rentalRequest.rental.cash_amount?.toString() || ''
            });
        } else {
            setDepositForm({
                amount: '',
                payment_method: 'cash',
                type: 'security',
                reference_number: '',
                notes: '',
                cash_amount: ''
            });
        }
        setDepositError('');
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
        setDepositForm({ ...depositForm, amount: value });
        if (value) {
            validateDepositAmount(value);
        } else {
            setDepositError('');
        }
    };

    const handleCloseDepositModal = () => {
        const numAmount = parseFloat(depositForm.amount);
        if (depositForm.amount !== '' && (isNaN(numAmount) || numAmount < minimumReleasePayment)) {
            setDepositError('Please enter a payment of at least ' + formatCurrency(minimumReleasePayment) + ' before closing.');
            return;
        }
        setShowDepositModal(false);
        setDepositForm({
            amount: '',
            payment_method: 'cash',
            type: 'security',
            reference_number: '',
            notes: '',
            cash_amount: ''
        });
        setDepositError('');
    };

    const handleOpenPaymentModal = () => {
        // Pre-populate with remaining balance (defaults to Full payment)
        if (remainingBalance !== null && remainingBalance > 0) {
            setPaymentForm({
                amount: remainingBalance.toString(),
                payment_method: 'cash',
                reference_number: '',
                notes: '',
                cash_amount: ''
            });
        } else {
            setPaymentForm({
                amount: '',
                payment_method: 'cash',
                reference_number: '',
                notes: '',
                cash_amount: ''
            });
        }
        setPaymentError('');
        setShowPaymentModal(true);
    };

    const handleClosePaymentModal = () => {
        setShowPaymentModal(false);
        setPaymentForm({
            amount: '',
            payment_method: 'cash',
            reference_number: '',
            notes: '',
            cash_amount: ''
        });
        setPaymentError('');
    };

    const handlePaymentSubmit = () => {
        if (!paymentForm.amount || parseFloat(paymentForm.amount) <= 0) {
            setPaymentError('Please enter a valid payment amount');
            return;
        }

        if (paymentForm.payment_method === 'gcash' && !paymentForm.reference_number.trim()) {
            setPaymentError('Reference number is required for GCash payments.');
            return;
        }

        router.post(`/rentals/${rentalRequest.id}/pay-remaining-balance`, {
            amount: parseFloat(paymentForm.amount),
            payment_method: paymentForm.payment_method,
            reference_number: paymentForm.reference_number,
            notes: paymentForm.notes,
            cash_amount: paymentForm.payment_method === 'cash' ? paymentForm.cash_amount : undefined,
        }, {
            onSuccess: () => {
                setShowPaymentModal(false);
                router.reload();
            },
            onError: (errors) => {
                setPaymentError(errors.message || 'Payment failed. Please try again.');
            }
        });
    };

    const handleReject = () => {
        showPrompt(
            'Reject Rental Request',
            'Please provide a reason for rejection:',
            'Enter rejection reason...',
            (reason) => {
                router.post(`/rentals/${rentalRequest.id}/reject`, { rejected_reason: reason }, {
                    onSuccess: () => {
                        router.reload();
                    }
                });
            },
            'danger'
        );
    };

    const handleMarkAsReturned = () => {
        showConfirm(
            'Mark as Returned',
            'Are you sure you want to mark this rental as returned/completed?',
            () => {
                router.post(`/rentals/${rentalRequest.id}/return`, {}, {
                    onSuccess: () => {
                        router.reload();
                    },
                    onError: (errors) => {
                        showAlert('Error', 'Error marking as returned: ' + (errors.message || 'Please try again.'), 'error');
                    }
                });
            },
            'warning'
        );
    };

    const updateNotes = (notes: string) => {
        router.put(`/rentals/${rentalRequest.id}/notes`, { admin_notes: notes }, {
            onSuccess: () => {
                router.reload();
            }
        });
    };

    const getStatusBadge = (status: string) => {
        const badges: Record<string, string> = {
            pending: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300',
            approved: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300',
            preparing: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-300',
            in_transit: 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300',
            delivered: 'bg-teal-100 text-teal-800 dark:bg-teal-900/40 dark:text-teal-300',
            rejected: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
            completed: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300',
            canceled: 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300'
        };
        return badges[status] || 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300';
    };

    const breadcrumbs: BreadcrumbItem[] = [
        { title: 'Dashboard', href: '/dashboard' },
        { title: 'Rentals', href: '/rentals' },
        { title: 'Request Details', href: `/rentals/${rentalRequest.id}` }
    ];

    return (
        <AppLayout>
            <Head title="Rental Request Details - Admin" />
            <div className="min-h-screen bg-gray-50 dark:bg-gray-900 p-4 sm:p-6">
                {/* Breadcrumbs */}
                <div className="flex items-center space-x-2 text-sm text-muted-foreground mb-6">
                    <Breadcrumbs breadcrumbs={breadcrumbs} />
                </div>

                {/* Header */}
                <div className="mb-8">
                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                        <div>
                            <h1 className="text-3xl font-bold text-gray-800 dark:text-gray-100 mb-2">Rental Request Details</h1>
                            <p className="text-gray-600 dark:text-gray-400">View and manage rental request information</p>
                        </div>
                        <a
                            href="/rentals"
                            className="flex items-center text-gray-600 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200"
                        >
                            <ArrowLeft className="w-4 h-4 mr-2" />
                            Back to Rentals
                        </a>
                    </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    {/* Main Details */}
                    <div className="lg:col-span-2 space-y-6">
                        {/* Customer Information */}
                        <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
                            <h2 className="text-xl font-bold text-gray-800 dark:text-gray-100 mb-4 flex items-center">
                                <Users className="w-5 h-5 mr-2 text-blue-600" />
                                Customer Information
                            </h2>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div>
                                    <label className="text-sm font-medium text-gray-500 dark:text-gray-400">Name</label>
                                    <p className="text-gray-800 dark:text-gray-100">{rentalRequest.customer.name}</p>
                                </div>
                                <div>
                                    <label className="text-sm font-medium text-gray-500 dark:text-gray-400">Email</label>
                                    <p className="text-gray-800 dark:text-gray-100">{rentalRequest.customer.email}</p>
                                </div>
                                <div>
                                    <label className="text-sm font-medium text-gray-500 dark:text-gray-400">Contact Number</label>
                                    <p className="text-gray-800 dark:text-gray-100 flex items-center">
                                        <Phone className="w-4 h-4 mr-2 text-gray-400 dark:text-gray-500" />
                                        {rentalRequest.contact_number}
                                    </p>
                                </div>
                                <div>
                                    <label className="text-sm font-medium text-gray-500 dark:text-gray-400">Delivery Address</label>
                                    <p className="text-gray-800 dark:text-gray-100 flex items-center">
                                        <MapPin className="w-4 h-4 mr-2 text-gray-400 dark:text-gray-500" />
                                        {rentalRequest.delivery_address || rentalRequest.address}
                                    </p>
                                </div>
                            </div>
                        </div>

                        {/* Rental Details */}
                        <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
                            <h2 className="text-xl font-bold text-gray-800 dark:text-gray-100 mb-4 flex items-center">
                                <Package className="w-5 h-5 mr-2 text-blue-600" />
                                Rental Details
                            </h2>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div>
                                    <label className="text-sm font-medium text-gray-500 dark:text-gray-400">Tank Type</label>
                                    <p className="text-gray-800 dark:text-gray-100">{rentalRequest.tank_type}</p>
                                    {rentalRequest.tank_size && (
                                        <p className="text-sm text-gray-500 dark:text-gray-400">Size: {rentalRequest.tank_size}</p>
                                    )}
                                </div>
                                <div>
                                    <label className="text-sm font-medium text-gray-500 dark:text-gray-400">Quantity</label>
                                    <p className="text-gray-800 dark:text-gray-100">{rentalRequest.quantity} unit(s)</p>
                                </div>
                                <div>
                                    <label className="text-sm font-medium text-gray-500 dark:text-gray-400">Start Date</label>
                                    <p className="text-gray-800 dark:text-gray-100 flex items-center">
                                        <Calendar className="w-4 h-4 mr-2 text-gray-400 dark:text-gray-500" />
                                        {new Date(rentalRequest.start_date).toLocaleDateString('en-US', {
                                            year: 'numeric',
                                            month: 'long',
                                            day: 'numeric'
                                        })}
                                    </p>
                                </div>
                                <div>
                                    <label className="text-sm font-medium text-gray-500 dark:text-gray-400">End Date</label>
                                    <p className="text-gray-800 dark:text-gray-100 flex items-center">
                                        <Calendar className="w-4 h-4 mr-2 text-gray-400 dark:text-gray-500" />
                                        {new Date(rentalRequest.end_date).toLocaleDateString('en-US', {
                                            year: 'numeric',
                                            month: 'long',
                                            day: 'numeric'
                                        })}
                                    </p>
                                </div>
                                <div className="md:col-span-2">
                                    <label className="text-sm font-medium text-gray-500 dark:text-gray-400">Purpose</label>
                                    <p className="text-gray-800 dark:text-gray-100">{rentalRequest.purpose}</p>
                                </div>
                            </div>
                        </div>

                        {/* Payment made with the order, and its proof */}
                        <PaymentDetailsCard
                            payment={rentalRequest}
                            billing={billing}
                            audience="staff"
                            reviewActions={paymentAwaiting ? { onConfirm: handleConfirmPayment, onReject: () => setShowRejectPayment(true) } : undefined}
                        />

                        {depositPlan && <DepositPlanCard plan={depositPlan} audience="staff" />}

                        {/* Rental Information (if approved) */}
                        {rentalRequest.rental && (
                            <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
                                <h2 className="text-xl font-bold text-gray-800 dark:text-gray-100 mb-4 flex items-center">
                                    <CheckCircle className="w-5 h-5 mr-2 text-green-600" />
                                    Active Rental Information
                                </h2>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div>
                                        <label className="text-sm font-medium text-gray-500 dark:text-gray-400">Rental Status</label>
                                        <p className="text-gray-800 dark:text-gray-100">{rentalRequest.rental.status}</p>
                                    </div>
                                    <div>
                                        <label className="text-sm font-medium text-gray-500 dark:text-gray-400">Pickup Date</label>
                                        <p className="text-gray-800 dark:text-gray-100">
                                            {rentalRequest.rental.pickup_date ?
                                                new Date(rentalRequest.rental.pickup_date).toLocaleString() :
                                                'Not set'
                                            }
                                        </p>
                                    </div>
                                    <div>
                                        <label className="text-sm font-medium text-gray-500 dark:text-gray-400">Total Amount</label>
                                        <p className="text-gray-800 dark:text-gray-100">
                                            {rentalRequest.rental.total_amount ?
                                                `₱${rentalRequest.rental.total_amount}` :
                                                'Not calculated'
                                            }
                                        </p>
                                    </div>
                                    <div>
                                        <label className="text-sm font-medium text-gray-500 dark:text-gray-400">Return Date</label>
                                        <p className="text-gray-800 dark:text-gray-100">
                                            {rentalRequest.rental.return_date ?
                                                new Date(rentalRequest.rental.return_date).toLocaleString() :
                                                'Not returned'
                                            }
                                        </p>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* Deposit Information */}
                        {rentalRequest.rental && (
                            <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
                                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-4">
                                    <h2 className="text-xl font-bold text-gray-800 dark:text-gray-100 flex items-center">
                                        <span className="w-5 h-5 mr-2 text-blue-600">₱</span>
                                        Deposit Information
                                    </h2>
                                    <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
                                        {rentalRequest.status === 'approved' && (
                                            <button
                                                onClick={handleOpenDepositModal}
                                                className="w-full sm:w-auto px-3 py-1 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                                            >
                                                Update Deposit
                                            </button>
                                        )}
                                        {remainingBalance !== null && remainingBalance > 0 && (
                                            <button
                                                onClick={handleOpenPaymentModal}
                                                className="w-full sm:w-auto px-3 py-1 text-sm bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors"
                                            >
                                                Pay Remaining Balance
                                            </button>
                                        )}
                                    </div>
                                </div>
                                <div className="overflow-x-auto">
                                    <table className="min-w-max w-full text-sm">
                                    <tbody>
                                        <tr className="border-b border-gray-100 dark:border-gray-700">
                                            <td className="py-3 px-4 font-medium text-gray-500 dark:text-gray-400 w-1/3">Deposit Status</td>
                                            <td className="py-3 px-4 text-gray-800 dark:text-gray-100">
                                                <span className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${getDepositStatusBadge(depositStatus)}`}>
                                                    {depositStatus.replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase())}
                                                </span>
                                            </td>
                                        </tr>
                                        <tr className="border-b border-gray-100 dark:border-gray-700">
                                            <td className="py-3 px-4 font-medium text-gray-500 dark:text-gray-400 w-1/3">Type</td>
                                            <td className="py-3 px-4 text-gray-800 dark:text-gray-100">
                                                {rentalRequest.rental.deposit_type || 'Security Deposit'}
                                            </td>
                                        </tr>
                                        <tr className="border-b border-gray-100 dark:border-gray-700">
                                            <td className="py-3 px-4 font-medium text-gray-500 dark:text-gray-400">Deposit Amount</td>
                                            <td className="py-3 px-4 text-gray-800 dark:text-gray-100 font-semibold">
                                                {formatCurrency(rentalRequest.rental.deposit_amount)}
                                            </td>
                                        </tr>
                                        <tr className="border-b border-gray-100 dark:border-gray-700">
                                            <td className="py-3 px-4 font-medium text-gray-500 dark:text-gray-400">Total Rental Cost</td>
                                            <td className="py-3 px-4 text-gray-800 dark:text-gray-100">
                                                {totalRentalCost !== null ? formatCurrency(totalRentalCost) : 'Not set'}
                                            </td>
                                        </tr>
                                        <tr className="border-b border-gray-100 dark:border-gray-700">
                                            <td className="py-3 px-4 font-medium text-gray-500 dark:text-gray-400">Remaining Balance</td>
                                            <td className={`py-3 px-4 ${remainingBalance !== null && remainingBalance > 0 ? 'text-amber-600 font-bold dark:text-amber-400' : 'text-emerald-600 font-bold dark:text-emerald-400'}`}>
                                                {remainingBalance !== null ? formatCurrency(remainingBalance) : 'Awaiting rental total'}
                                            </td>
                                        </tr>
                                        <tr className="border-b border-gray-100 dark:border-gray-700">
                                            <td className="py-3 px-4 font-medium text-gray-500 dark:text-gray-400">Payment Method</td>
                                            <td className="py-3 px-4 text-gray-800 dark:text-gray-100">
                                                {rentalRequest.rental.deposit_payment_date ?
                                                    new Date(rentalRequest.rental.deposit_payment_date).toLocaleDateString('en-US', {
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
                                        </tr>
                                        <tr>
                                            <td className="py-3 px-4 font-medium text-gray-500 dark:text-gray-400">Payment Status</td>
                                            <td className="py-3 px-4">
                                                <span className={`px-2 py-1 text-xs rounded-full ${
                                                    rentalRequest.rental.deposit_status === 'paid' ? 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300' :
                                                    rentalRequest.rental.deposit_status === 'pending' ? 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300' :
                                                    'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300'
                                                }`}>
                                                    {rentalRequest.rental.deposit_status || 'pending'}
                                                </span>
                                            </td>
                                        </tr>
                                    </tbody>
                                    </table>
                                </div>

                                {amountToCollectUponDelivery !== null && (
                                    <div className="mt-6 rounded-lg border border-orange-200 bg-orange-50 p-4 text-sm text-orange-800 flex items-center gap-2 dark:bg-orange-900/20 dark:border-orange-800 dark:text-orange-300">
                                        <Truck className="w-4 h-4 flex-shrink-0" />
                                        <p>
                                            <span className="font-semibold">Amount to Collect Upon Delivery:</span>{' '}
                                            {formatCurrency(amountToCollectUponDelivery)}
                                        </p>
                                    </div>
                                )}

                                {totalRentalCost !== null && (
                                    <div
                                        className={`mt-6 rounded-lg border p-4 text-sm ${
                                            remainingBalance !== null && remainingBalance > 0
                                                ? 'border-amber-200 bg-amber-50 text-amber-800 dark:bg-amber-900/20 dark:border-amber-800 dark:text-amber-300'
                                                : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:bg-emerald-900/20 dark:border-emerald-800 dark:text-emerald-300'
                                        }`}
                                    >
                                        {remainingBalance !== null && remainingBalance > 0 ? (
                                            <div className="space-y-1">
                                                <p className="font-semibold">Outstanding Balance</p>
                                                <p>The customer still has {formatCurrency(remainingBalance)} to settle for this rental.</p>
                                            </div>
                                        ) : (
                                            <div className="space-y-1">
                                                <p className="font-semibold">Deposit Settled</p>
                                                <p>The deposit covers the current rental balance. No outstanding payment remains.</p>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>

                    {/* Sidebar */}
                    <div className="space-y-6">
                        {/* Status and Actions */}
                        <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
                            <h2 className="text-xl font-bold text-gray-800 dark:text-gray-100 mb-4">Status & Actions</h2>

                            <div className="mb-6">
                                <label className="text-sm font-medium text-gray-500 dark:text-gray-400">Current Status</label>
                                <div className="mt-2">
                                    <span className={`px-3 py-1 text-sm rounded-full ${getStatusBadge(rentalRequest.status)}`}>
                                        {getStatusLabel(rentalRequest.status)}
                                    </span>
                                </div>
                            </div>

                            {amountToCollectUponDelivery !== null && (
                                <div className="mb-6 rounded-lg border border-orange-200 bg-orange-50 p-3 text-sm text-orange-800 dark:bg-orange-900/20 dark:border-orange-800 dark:text-orange-300">
                                    <p className="font-semibold flex items-center gap-1">
                                        <Truck className="w-4 h-4" />
                                        Amount to Collect Upon Delivery
                                    </p>
                                    <p className="mt-1 text-base font-bold">{formatCurrency(amountToCollectUponDelivery)}</p>
                                </div>
                            )}

                            {rentalRequest.status === 'pending' && (
                                <div className="space-y-3">
                                    <button
                                        onClick={handleApprove}
                                        disabled={paymentAwaiting}
                                        className="w-full px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors flex items-center justify-center disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-green-600"
                                    >
                                        <CheckCircle className="w-4 h-4 mr-2" />
                                        Approve Request
                                    </button>
                                    {paymentAwaiting && (
                                        <p className="text-xs text-amber-700 dark:text-amber-300">
                                            Confirm the GCash payment first (Payment Details), after checking the receipt against the order.
                                        </p>
                                    )}
                                    <button
                                        onClick={handleReject}
                                        className="w-full px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors flex items-center justify-center"
                                    >
                                        <AlertCircle className="w-4 h-4 mr-2" />
                                        Reject Request
                                    </button>
                                </div>
                            )}

                            {rentalRequest.status === 'approved' && (
                                <div className="space-y-3">
                                    <button
                                        onClick={handleMarkAsReturned}
                                        className="w-full px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors flex items-center justify-center"
                                    >
                                        <CheckCircle className="w-4 h-4 mr-2" />
                                        Mark as Returned/Completed
                                    </button>
                                </div>
                            )}

                            {rentalRequest.status === 'rejected' && rentalRequest.rejected_reason && (
                                <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-lg dark:bg-red-900/20 dark:border-red-800">
                                    <label className="text-sm font-medium text-red-800 dark:text-red-300">Rejection Reason</label>
                                    <p className="text-red-700 mt-1 dark:text-red-300">{rentalRequest.rejected_reason}</p>
                                </div>
                            )}
                        </div>

                        {/* Proof of Delivery */}
                        {rentalRequest.status === 'delivered' && rentalRequest.pod_signed_by && (
                            <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
                                <h2 className="text-xl font-bold text-gray-800 dark:text-gray-100 mb-4 flex items-center">
                                    <CheckCircle className="w-5 h-5 mr-2 text-green-600" />
                                    Proof of Delivery
                                </h2>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div>
                                        <label className="text-sm font-medium text-gray-500 dark:text-gray-400">Received By</label>
                                        <p className="text-gray-800 dark:text-gray-100 font-medium">{rentalRequest.pod_signed_by}</p>
                                    </div>
                                    <div>
                                        <label className="text-sm font-medium text-gray-500 dark:text-gray-400">Delivered On</label>
                                        <p className="text-gray-800 dark:text-gray-100">
                                            {rentalRequest.pod_delivered_at
                                                ? new Date(rentalRequest.pod_delivered_at).toLocaleString()
                                                : '—'}
                                        </p>
                                    </div>
                                    {rentalRequest.pod_notes && (
                                        <div className="sm:col-span-2">
                                            <label className="text-sm font-medium text-gray-500 dark:text-gray-400">Notes</label>
                                            <p className="text-gray-800 dark:text-gray-100">{rentalRequest.pod_notes}</p>
                                        </div>
                                    )}
                                    {rentalRequest.pod_photo && (
                                        <div className="sm:col-span-2">
                                            <label className="text-sm font-medium text-gray-500 dark:text-gray-400 mb-2 block">Photo Proof</label>
                                            <a href={storageUrl(rentalRequest.pod_photo)} target="_blank" rel="noreferrer">
                                                <img
                                                    src={storageUrl(rentalRequest.pod_photo)}
                                                    alt="Proof of delivery"
                                                    className="w-full max-w-sm rounded-lg border border-gray-200 dark:border-gray-700 object-cover"
                                                />
                                            </a>
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}

                        {/* Admin Notes */}
                        <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
                            <h2 className="text-xl font-bold text-gray-800 dark:text-gray-100 mb-4 flex items-center">
                                <Edit className="w-5 h-5 mr-2 text-blue-600" />
                                Admin Notes
                            </h2>
                            <textarea
                                className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 dark:bg-gray-900 dark:border-gray-600 dark:text-gray-100"
                                rows={4}
                                placeholder="Add notes about this rental request..."
                                defaultValue={rentalRequest.admin_notes || ''}
                                onBlur={(e) => updateNotes(e.target.value)}
                            />
                        </div>

                        {/* Request Information */}
                        <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
                            <h2 className="text-xl font-bold text-gray-800 dark:text-gray-100 mb-4">Request Information</h2>
                            <div className="space-y-3">
                                <div>
                                    <label className="text-sm font-medium text-gray-500 dark:text-gray-400">Request ID</label>
                                    <p className="text-gray-800 dark:text-gray-100">#{rentalRequest.id}</p>
                                </div>
                                <div>
                                    <label className="text-sm font-medium text-gray-500 dark:text-gray-400">Submitted On</label>
                                    <p className="text-gray-800 dark:text-gray-100">
                                        {new Date(rentalRequest.created_at).toLocaleString()}
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Approve: the payment as the customer chose it, to check before approving */}
            {showApproveModal && (
                <div className="fixed inset-0 bg-black/30 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={() => !approving && setShowApproveModal(false)}>
                    <div className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl p-6 w-full max-w-md max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-between gap-3 mb-4">
                            <h3 className="text-xl font-bold text-gray-800 dark:text-gray-100 flex items-center">
                                <CheckCircle className="w-5 h-5 mr-2 text-green-600" />
                                Approve Request
                            </h3>
                            <button onClick={() => setShowApproveModal(false)} disabled={approving} className="text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300">
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <div className="space-y-4 text-sm">
                            <div className="flex items-center justify-between gap-3">
                                <span className="text-gray-600 dark:text-gray-400">Payment Type</span>
                                <span className="rounded-full bg-blue-100 px-3 py-1 font-semibold text-blue-700 dark:bg-blue-900/40 dark:text-blue-300">
                                    {rentalRequest.payment_type === 'deposit' ? 'Deposit' : rentalRequest.payment_type === 'partial' ? 'Partial (older request)' : 'Full Payment'}
                                </span>
                            </div>

                            {rentalRequest.estimated_total != null && (
                                <dl className="space-y-1.5 rounded-lg border border-gray-200 p-3 dark:border-gray-700">
                                    {Number(rentalRequest.rental_charge) > 0 && (
                                        <div className="flex justify-between gap-3">
                                            <dt className="text-gray-600 dark:text-gray-400">{rentalRequest.security_deposit != null && Number(rentalRequest.security_deposit) > 0 ? 'Content' : 'Rental Charge'}</dt>
                                            <dd className="font-medium">{formatCurrency(rentalRequest.rental_charge)}</dd>
                                        </div>
                                    )}
                                    {Number(rentalRequest.security_deposit) > 0 && (
                                        <div className="flex justify-between gap-3">
                                            <dt className="text-gray-600 dark:text-gray-400">Tank Deposit <span className="text-xs">(refundable)</span></dt>
                                            <dd className="font-medium">{formatCurrency(rentalRequest.security_deposit)}</dd>
                                        </div>
                                    )}
                                    <div className="flex justify-between gap-3">
                                        <dt className="text-gray-600 dark:text-gray-400">Delivery Fee</dt>
                                        <dd className="font-medium">{formatCurrency(rentalRequest.delivery_fee)}</dd>
                                    </div>
                                    <div className="flex justify-between gap-3 border-t border-gray-200 pt-1.5 font-semibold dark:border-gray-700">
                                        <dt>Total</dt>
                                        <dd>{formatCurrency(rentalRequest.estimated_total)}</dd>
                                    </div>
                                </dl>
                            )}

                            {collection && (
                                <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-blue-900 dark:border-blue-800 dark:bg-blue-900/20 dark:text-blue-200">
                                    {collection.method === 'gcash' ? (
                                        <>
                                            <p className="font-semibold">Paid via GCash: {formatCurrency(collection.amount)}</p>
                                            {rentalRequest.reference_number && <p className="text-xs">Reference {rentalRequest.reference_number}</p>}
                                        </>
                                    ) : (
                                        <>
                                            <p className="font-semibold">
                                                {rentalRequest.fulfillment_method === 'pickup' ? 'Collect at the counter on pickup' : 'Rider collects on delivery'}:{' '}
                                                <span className="text-base">{formatCurrency(collection.collect)}</span> cash
                                            </p>
                                            {collection.cash_amount !== null && (
                                                <p className="text-xs">
                                                    Customer gives {formatCurrency(collection.cash_amount)} · change {formatCurrency(collection.change)}
                                                </p>
                                            )}
                                        </>
                                    )}
                                    <div className="mt-2 flex justify-between border-t border-blue-200 pt-2 font-semibold dark:border-blue-800">
                                        <span>Balance after this payment</span>
                                        <span>{formatCurrency(collection.balance_later)}</span>
                                    </div>
                                    {collection.balance_later > 0 && rentalRequest.payment_type === 'deposit' && (
                                        <p className="mt-1 text-xs">The content charge, paid later.</p>
                                    )}
                                </div>
                            )}

                            {Number(rentalRequest.amount_paid ?? 0) < minimumReleasePayment && (
                                <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-800 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-300">
                                    This request's payment is below the {formatCurrency(minimumReleasePayment)} needed before the tank can be released.
                                </p>
                            )}

                            <div className="flex flex-col-reverse sm:flex-row gap-3 pt-2">
                                <button
                                    onClick={() => setShowApproveModal(false)}
                                    disabled={approving}
                                    className="flex-1 px-4 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 transition-colors dark:bg-gray-700 dark:text-gray-200 dark:hover:bg-gray-600"
                                >
                                    Cancel
                                </button>
                                <button
                                    onClick={confirmApprove}
                                    disabled={approving}
                                    className="flex-1 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors flex items-center justify-center disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    <CheckCircle className="w-4 h-4 mr-2" />
                                    {approving ? 'Approving…' : 'Approve Request'}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Deposit Modal */}
            {showDepositModal && (
                <div className="fixed inset-0 bg-black/30 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={(e) => {
                    // Prevent closing when clicking outside if deposit is invalid
                    const numAmount = parseFloat(depositForm.amount);
                    if (depositForm.amount !== '' && (isNaN(numAmount) || numAmount < minimumReleasePayment)) {
                        e.stopPropagation();
                        setDepositError('Please enter a payment of at least ' + formatCurrency(minimumReleasePayment) + ' before closing.');
                    }
                }}>
                    <div className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl p-6 w-full max-w-md max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
                        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-4">
                            <h3 className="text-xl font-bold text-gray-800 dark:text-gray-100 flex items-center">
                                <span className="w-5 h-5 mr-2 text-blue-600">₱</span>
                                Deposit Information
                            </h3>
                            <button
                                onClick={handleCloseDepositModal}
                                className="text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <div className="space-y-4">
                            {/* Balance Information */}
                            {totalRentalCost !== null && (
                                <div className={`rounded-lg border p-3 ${
                                    remainingBalance !== null && remainingBalance > 0
                                        ? 'border-amber-200 bg-amber-50 dark:bg-amber-900/20 dark:border-amber-800'
                                        : 'border-emerald-200 bg-emerald-50 dark:bg-emerald-900/20 dark:border-emerald-800'
                                }`}>
                                    <p className={`text-sm font-medium mb-2 ${
                                        remainingBalance !== null && remainingBalance > 0
                                            ? 'text-amber-800 dark:text-amber-300'
                                            : 'text-emerald-800 dark:text-emerald-300'
                                    }`}>
                                        {remainingBalance !== null && remainingBalance > 0
                                            ? 'Remaining Balance'
                                            : 'Payment Status'
                                        }
                                    </p>
                                    <div className="space-y-1 text-sm">
                                        <div className="flex justify-between">
                                            <span className="text-gray-600 dark:text-gray-400">Total Rental Cost:</span>
                                            <span className="font-semibold">{formatCurrency(totalRentalCost)}</span>
                                        </div>
                                        <div className="flex justify-between">
                                            <span className="text-gray-600 dark:text-gray-400">Current Deposit:</span>
                                            <span className="font-semibold">{formatCurrency(depositAmount)}</span>
                                        </div>
                                        <div className={`flex justify-between font-bold ${
                                            remainingBalance !== null && remainingBalance > 0
                                                ? 'text-amber-700 dark:text-amber-400'
                                                : 'text-emerald-700 dark:text-emerald-400'
                                        }`}>
                                            <span>Remaining Balance:</span>
                                            <span>{remainingBalance !== null ? formatCurrency(remainingBalance) : '₱0.00'}</span>
                                        </div>
                                    </div>
                                </div>
                            )}

                            <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3 dark:bg-yellow-900/20 dark:border-yellow-800">
                                <p className="text-sm text-yellow-800 font-medium dark:text-yellow-300">
                                    Minimum payment: {formatCurrency(minimumReleasePayment)}
                                </p>
                            </div>

                            <div>
                                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Payment Method</label>
                                <select
                                    value={depositForm.payment_method}
                                    onChange={(e) => setDepositForm({ ...depositForm, payment_method: e.target.value })}
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 dark:bg-gray-900 dark:border-gray-600 dark:text-gray-100"
                                >
                                    <option value="cash">Cash</option>
                                    <option value="gcash">GCash</option>
                                </select>
                            </div>

                            <div>
                                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Deposit Amount</label>
                                <input
                                    type="number"
                                    step="0.01"
                                    value={depositForm.amount}
                                    onChange={(e) => handleDepositAmountChange(e.target.value)}
                                    className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-gray-100 disabled:text-gray-500 dark:bg-gray-900 dark:text-gray-100 dark:disabled:bg-gray-700 dark:disabled:text-gray-400 ${
                                        depositError ? 'border-red-500' : 'border-gray-300 dark:border-gray-600'
                                    }`}
                                    placeholder="0.00"
                                    min={minimumReleasePayment}
                                />
                                {depositError && (
                                    <p className="text-red-500 text-sm mt-1 dark:text-red-400">{depositError}</p>
                                )}
                            </div>

                            {depositForm.payment_method === 'cash' && (
                                <div className="grid grid-cols-2 gap-3">
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Cash Amount</label>
                                        <input
                                            type="number"
                                            step="0.01"
                                            value={depositForm.cash_amount}
                                            onChange={(e) => setDepositForm({ ...depositForm, cash_amount: e.target.value })}
                                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 dark:bg-gray-900 dark:border-gray-600 dark:text-gray-100"
                                            placeholder="Amount tendered"
                                            min="0"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Change</label>
                                        <input
                                            type="text"
                                            value={depositFormChange.toFixed(2)}
                                            disabled
                                            className="w-full px-3 py-2 border border-gray-300 rounded-lg bg-gray-100 text-gray-600 dark:bg-gray-700 dark:border-gray-600 dark:text-gray-400"
                                        />
                                    </div>
                                </div>
                            )}

                            {depositForm.payment_method === 'gcash' && (
                                <GcashPaymentField
                                    audience="staff"
                                    amount={depositFormAmountNum}
                                    value={depositForm.reference_number}
                                    onChange={(ref) => setDepositForm(prev => ({ ...prev, reference_number: ref }))}
                                    error={depositFormGcashMissingReference ? 'Scan the QR or upload the GCash receipt to verify this payment.' : undefined}
                                />
                            )}

                            <div>
                                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Date</label>
                                <input
                                    type="date"
                                    value={new Date().toISOString().split('T')[0]}
                                    disabled
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg bg-gray-100 text-gray-500 dark:bg-gray-700 dark:border-gray-600 dark:text-gray-400"
                                />
                            </div>

                            <div>
                                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Notes (Optional)</label>
                                <textarea
                                    value={depositForm.notes}
                                    onChange={(e) => setDepositForm({ ...depositForm, notes: e.target.value })}
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 dark:bg-gray-900 dark:border-gray-600 dark:text-gray-100"
                                    rows={2}
                                    placeholder="Additional notes..."
                                />
                            </div>

                            <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800 dark:bg-blue-900/20 dark:border-blue-800 dark:text-blue-300">
                                <div className="flex justify-between">
                                    <span>Amount Paying Now:</span>
                                    <span className="font-semibold">{formatCurrency(depositFormAmountNum)}</span>
                                </div>
                                <div className="flex justify-between font-bold mt-1">
                                    <span>Outstanding Balance:</span>
                                    <span>
                                        {depositFormOutstandingBalance !== null ? formatCurrency(depositFormOutstandingBalance) : 'Calculated after approval'}
                                    </span>
                                </div>
                            </div>

                            <div className="flex flex-col-reverse sm:flex-row gap-3 mt-6">
                                <button
                                    onClick={handleCloseDepositModal}
                                    className="flex-1 px-4 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 transition-colors dark:bg-gray-700 dark:text-gray-200 dark:hover:bg-gray-600"
                                >
                                    Cancel
                                </button>
                                <button
                                    onClick={handleUpdateDeposit}
                                    className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                    disabled={!depositForm.amount || parseFloat(depositForm.amount) < minimumReleasePayment || depositFormGcashMissingReference}
                                >
                                    Update Deposit
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Payment Modal for Remaining Balance */}
            {showPaymentModal && (
                <div className="fixed inset-0 bg-black/30 backdrop-blur-sm flex items-center justify-center z-50 p-4">
                    <div className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl p-6 w-full max-w-md max-h-[90vh] overflow-y-auto">
                        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-4">
                            <h3 className="text-xl font-bold text-gray-800 dark:text-gray-100 flex items-center">
                                <span className="w-5 h-5 mr-2 text-green-600">₱</span>
                                Pay Remaining Balance
                            </h3>
                            <button
                                onClick={handleClosePaymentModal}
                                className="text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <div className="space-y-4">
                            {/* Balance Information */}
                            {totalRentalCost !== null && (
                                <div className={`rounded-lg border p-3 ${
                                    remainingBalance !== null && remainingBalance > 0
                                        ? 'border-amber-200 bg-amber-50 dark:bg-amber-900/20 dark:border-amber-800'
                                        : 'border-emerald-200 bg-emerald-50 dark:bg-emerald-900/20 dark:border-emerald-800'
                                }`}>
                                    <p className={`text-sm font-medium mb-2 ${
                                        remainingBalance !== null && remainingBalance > 0
                                            ? 'text-amber-800 dark:text-amber-300'
                                            : 'text-emerald-800 dark:text-emerald-300'
                                    }`}>
                                        Payment Summary
                                    </p>
                                    <div className="space-y-1 text-sm">
                                        <div className="flex justify-between">
                                            <span className="text-gray-600 dark:text-gray-400">Total Rental Cost:</span>
                                            <span className="font-semibold">{formatCurrency(totalRentalCost)}</span>
                                        </div>
                                        <div className="flex justify-between">
                                            <span className="text-gray-600 dark:text-gray-400">Current Deposit:</span>
                                            <span className="font-semibold">{formatCurrency(depositAmount)}</span>
                                        </div>
                                        <div className={`flex justify-between font-bold ${
                                            remainingBalance !== null && remainingBalance > 0
                                                ? 'text-amber-700 dark:text-amber-400'
                                                : 'text-emerald-700 dark:text-emerald-400'
                                        }`}>
                                            <span>Remaining Balance:</span>
                                            <span>{remainingBalance !== null ? formatCurrency(remainingBalance) : '₱0.00'}</span>
                                        </div>
                                    </div>
                                </div>
                            )}

                            <div>
                                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Payment Method</label>
                                <select
                                    value={paymentForm.payment_method}
                                    onChange={(e) => setPaymentForm({ ...paymentForm, payment_method: e.target.value })}
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 dark:bg-gray-900 dark:border-gray-600 dark:text-gray-100"
                                >
                                    <option value="cash">Cash</option>
                                    <option value="gcash">GCash</option>
                                </select>
                            </div>

                            <div>
                                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Payment Amount</label>
                                <input
                                    type="number"
                                    step="0.01"
                                    value={paymentForm.amount}
                                    onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value })}
                                    disabled
                                    className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-gray-100 disabled:text-gray-500 dark:bg-gray-900 dark:text-gray-100 dark:disabled:bg-gray-700 dark:disabled:text-gray-400 ${
                                        paymentError ? 'border-red-500' : 'border-gray-300 dark:border-gray-600'
                                    }`}
                                    placeholder="0.00"
                                    min="0"
                                />
                                {paymentError && (
                                    <p className="text-red-500 text-sm mt-1 dark:text-red-400">{paymentError}</p>
                                )}
                            </div>

                            {paymentForm.payment_method === 'cash' && (
                                <div className="grid grid-cols-2 gap-3">
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Cash Amount</label>
                                        <input
                                            type="number"
                                            step="0.01"
                                            value={paymentForm.cash_amount}
                                            onChange={(e) => setPaymentForm({ ...paymentForm, cash_amount: e.target.value })}
                                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 dark:bg-gray-900 dark:border-gray-600 dark:text-gray-100"
                                            placeholder="Amount tendered"
                                            min="0"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Change</label>
                                        <input
                                            type="text"
                                            value={paymentFormChange.toFixed(2)}
                                            disabled
                                            className="w-full px-3 py-2 border border-gray-300 rounded-lg bg-gray-100 text-gray-600 dark:bg-gray-700 dark:border-gray-600 dark:text-gray-400"
                                        />
                                    </div>
                                </div>
                            )}

                            {paymentForm.payment_method === 'gcash' && (
                                <GcashPaymentField
                                    audience="staff"
                                    amount={paymentFormAmountNum}
                                    value={paymentForm.reference_number}
                                    onChange={(ref) => setPaymentForm(prev => ({ ...prev, reference_number: ref }))}
                                    error={paymentFormGcashMissingReference ? 'Scan the QR or upload the GCash receipt to verify this payment.' : undefined}
                                />
                            )}

                            <div>
                                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Notes (Optional)</label>
                                <textarea
                                    value={paymentForm.notes}
                                    onChange={(e) => setPaymentForm({ ...paymentForm, notes: e.target.value })}
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 dark:bg-gray-900 dark:border-gray-600 dark:text-gray-100"
                                    rows={2}
                                    placeholder="Additional notes..."
                                />
                            </div>

                            <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800 dark:bg-green-900/20 dark:border-green-800 dark:text-green-300">
                                <div className="flex justify-between">
                                    <span>Amount Paying Now:</span>
                                    <span className="font-semibold">{formatCurrency(paymentFormAmountNum)}</span>
                                </div>
                                <div className="flex justify-between font-bold mt-1">
                                    <span>Outstanding Balance:</span>
                                    <span>
                                        {paymentFormOutstandingBalance !== null ? formatCurrency(paymentFormOutstandingBalance) : 'Not yet calculated'}
                                    </span>
                                </div>
                            </div>

                            <div className="flex flex-col-reverse sm:flex-row gap-3 mt-6">
                                <button
                                    onClick={handleClosePaymentModal}
                                    className="flex-1 px-4 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 transition-colors dark:bg-gray-700 dark:text-gray-200 dark:hover:bg-gray-600"
                                >
                                    Cancel
                                </button>
                                <button
                                    onClick={handlePaymentSubmit}
                                    className="flex-1 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                    disabled={!paymentForm.amount || parseFloat(paymentForm.amount) <= 0 || paymentFormGcashMissingReference}
                                >
                                    Pay Now
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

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
            />

            {/* Rejecting the GCash payment cancels the request and warns the customer. */}
            <PromptModal
                isOpen={showRejectPayment}
                onClose={() => setShowRejectPayment(false)}
                onConfirm={(reason) => {
                    handleRejectPayment(reason);
                    setShowRejectPayment(false);
                }}
                title="Reject Payment"
                message="The request will be cancelled, and the customer will be told the receipt was not accepted, with a warning that fake or edited receipts are not allowed. Why is the payment being rejected?"
                placeholder="Choose a reason"
                options={[...paymentRejectionReasons, 'Other']}
                detailPlaceholder="What did not match?"
                confirmText="Reject and cancel request"
                type="danger"
            />
        </AppLayout>
    );
}
