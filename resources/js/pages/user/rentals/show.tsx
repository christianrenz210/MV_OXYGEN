import React from 'react';
import { Head, router } from '@inertiajs/react';
import { usePage } from '@inertiajs/react';
import AppLayout from '@/layouts/app-layout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ArrowLeft, Calendar, MapPin, Phone, Package, User, Clock, CheckCircle, XCircle, AlertCircle, Edit, X, DollarSign, Truck, ClipboardList, ShieldAlert } from 'lucide-react';
import { type BreadcrumbItem } from '@/types';
import ConfirmModal from '@/components/confirm-modal';
import { showAlert } from '@/lib/toast';
import { GcashPaymentField } from '@/components/gcash-payment-field';
import { PaymentDetailsCard, ReceiptImage, type PaymentDetails } from '@/components/rentals/payment-details-card';
import DepositPlanCard, { type DepositPlanStatus } from '@/components/rentals/deposit-plan-card';
import RefillHistoryCard, { type RefillHistoryItem } from '@/components/rentals/refill-history-card';
import { useLiveRefresh } from '@/hooks/use-live-refresh';
import { RentalReceiptButton, type RentalReceiptData } from '@/components/rentals/rental-receipt';

interface RentalRequest {
    id: number;
    source_rental_id?: number | null;
    request_type: string;
    recipient_name?: string;
    tank_type: string;
    tank_size?: string;
    assigned_tank_id?: string;
    quantity: number;
    start_date: string;
    end_date: string;
    purpose: string;
    contact_number: string;
    alternate_contact_number?: string | null;
    address: string;
    fulfillment_method?: 'delivery' | 'pickup' | null;
    preferred_delivery_at?: string | null;
    rental_charge?: string | number | null;
    security_deposit?: string | number | null;
    delivery_fee?: string | number | null;
    /** VAT in the total; none on requests made before VAT. */
    vat_amount?: number | null;
    estimated_total?: string | number | null;
    status: 'pending' | 'approved' | 'preparing' | 'in_transit' | 'delivered' | 'rejected' | 'completed' | 'canceled';
    admin_notes?: string;
    rejected_reason?: string;
    // Staff's check of the GCash receipt sent with the order.
    payment_review?: 'awaiting' | 'confirmed' | 'rejected' | null;
    payment_rejected_reason?: string | null;
    /** Deposit pays the tank + delivery now, the content on delivery; Full pays everything. */
    payment_type?: 'partial' | 'full' | 'deposit' | null;
    amount_paid?: string | number | null;
    reference_number?: string | null;
    payment_receipt?: string | null;
    created_at: string;
    updated_at: string;
    rental?: {
        id: number;
        status: string;
        notes?: string;
        created_at: string;
    };
}

interface PageProps {
    rentalRequest: RentalRequest;
    breadcrumbs: BreadcrumbItem[];
    billingInfo?: any;
    /** Paid by Deposit: deductions so far and what comes back on return. */
    depositPlan?: DepositPlanStatus | null;
    /** Refills asked for on this rental's tanks, newest first. */
    refills?: RefillHistoryItem[];
    /** The receipt for this order, once it is approved. */
    receipt?: RentalReceiptData | null;
    auth: {
        user: {
            id: number;
            name: string;
            email: string;
            role: string;
        };
    };
}

export default function RentalShow() {
    // Approved, payment checked, out for delivery: each change shows without a refresh.
    useLiveRefresh(['rentalRequest', 'billingInfo', 'depositPlan', 'refills', 'receipt']);
    const { props } = usePage<PageProps>();
    const { rentalRequest, breadcrumbs, auth, billingInfo, depositPlan, refills = [], receipt = null } = props;
    const isPickup = rentalRequest.fulfillment_method === 'pickup' || rentalRequest.address === 'Pickup at Store';
    const peso = (value: string | number | null | undefined) =>
        `₱${Number(value ?? 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    const [showPaymentModal, setShowPaymentModal] = React.useState(false);
    const [showReceiptModal, setShowReceiptModal] = React.useState(false);
    const [receiptData, setReceiptData] = React.useState<any>(null);
    const [paymentForm, setPaymentForm] = React.useState({
        amount: '',
        payment_method: 'cash',
        reference_number: '',
        cash_amount: '',
        notes: ''
    });
    const [paymentError, setPaymentError] = React.useState('');

    // Modal states
    const [showConfirmModal, setShowConfirmModal] = React.useState(false);
    const [confirmConfig, setConfirmConfig] = React.useState({
        title: '',
        message: '',
        onConfirm: () => {},
        type: 'warning' as 'warning' | 'danger' | 'info'
    });

    const formatCurrency = (value: number) => {
        const numValue = isNaN(value) || value === null || value === undefined ? 0 : value;
        return new Intl.NumberFormat('en-PH', {
            style: 'currency',
            currency: 'PHP',
            minimumFractionDigits: 2,
        }).format(numValue);
    };

    const handleOpenPaymentModal = () => {
        if (billingInfo && billingInfo.remaining_balance) {
            setPaymentForm({
                amount: billingInfo.remaining_balance.toString(),
                payment_method: 'cash',
                reference_number: '',
                cash_amount: '',
                notes: ''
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
            cash_amount: '',
            notes: ''
        });
        setPaymentError('');
    };

    const handlePayment = () => {
        const numAmount = parseFloat(paymentForm.amount);
        if (isNaN(numAmount) || numAmount <= 0) {
            setPaymentError('Please enter a valid payment amount');
            return;
        }

        if (billingInfo && numAmount > parseFloat(billingInfo.remaining_balance)) {
            setPaymentError(`Payment amount cannot exceed remaining balance of ${formatCurrency(billingInfo.remaining_balance)}`);
            return;
        }

        if (paymentForm.payment_method === 'gcash' && !paymentForm.reference_number.trim()) {
            setPaymentError('Upload your GCash receipt screenshot so the payment can be verified.');
            return;
        }

        if (paymentForm.payment_method === 'cash' && (!paymentForm.cash_amount || parseFloat(paymentForm.cash_amount) < numAmount)) {
            setPaymentError('Please enter the cash amount tendered (must be at least the payment amount)');
            return;
        }

        router.post(`/user/rentals/${rentalRequest.id}/pay-remaining`, paymentForm, {
            onSuccess: (page) => {
                setShowPaymentModal(false);
                setPaymentForm({
                    amount: '',
                    payment_method: 'cash',
                    reference_number: '',
                    cash_amount: '',
                    notes: ''
                });
                setPaymentError('');
                
                // Show receipt with transaction ID
                const transactionId = page.props.flash?.transaction_id;
                if (transactionId) {
                    setReceiptData({
                        transactionId,
                        amount: numAmount,
                        paymentMethod: paymentForm.payment_method,
                        referenceNumber: paymentForm.reference_number,
                        date: new Date().toLocaleString(),
                    });
                    setShowReceiptModal(true);
                }
            },
            onError: (errors) => {
                setPaymentError(errors.message || 'Payment failed. Please try again.');
            }
        });
    };

    // Debug: Check if breadcrumbs are received

    const getStatusColor = (status: string) => {
        switch (status) {
            case 'approved':
                return 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300';
            case 'preparing':
                return 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-300';
            case 'in_transit':
                return 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300';
            case 'delivered':
                return 'bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300';
            case 'rejected':
                return 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300';
            case 'completed':
                return 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300';
            case 'canceled':
                return 'bg-gray-100 text-gray-800 dark:bg-gray-900/40 dark:text-gray-300';
            case 'pending':
            default:
                return 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300';
        }
    };

    const getStatusIcon = (status: string) => {
        switch (status) {
            case 'approved':
                return <CheckCircle className="w-4 h-4" />;
            case 'preparing':
                return <ClipboardList className="w-4 h-4" />;
            case 'in_transit':
                return <Truck className="w-4 h-4" />;
            case 'delivered':
                return <CheckCircle className="w-4 h-4" />;
            case 'rejected':
                return <XCircle className="w-4 h-4" />;
            case 'completed':
                return <CheckCircle className="w-4 h-4" />;
            case 'canceled':
                return <XCircle className="w-4 h-4" />;
            case 'pending':
            default:
                return <AlertCircle className="w-4 h-4" />;
        }
    };

    const getStatusLabel = (status: string) => {
        const labels: Record<string, string> = {
            pending: 'Rental Request Placed',
            approved: 'Confirmed',
            preparing: 'Preparing',
            in_transit: 'Out for Delivery',
            delivered: 'Delivered',
            completed: 'Completed',
            rejected: 'Declined',
            // A request can only be cancelled while it is still awaiting
            // review, so nothing was ever delivered. Saying so here saves the
            // customer wondering whether a tank is owed back.
            canceled: 'Cancelled before release',
        };
        return labels[status] || status;
    };

    const formatDate = (dateString: string) => {
        return new Date(dateString).toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
        });
    };

    const showConfirm = (title: string, message: string, onConfirm: () => void, type: 'warning' | 'danger' | 'info' = 'warning') => {
        setConfirmConfig({ title, message, onConfirm, type });
        setShowConfirmModal(true);
    };

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title={`Rental Request #${rentalRequest.id}`} />

            <div className="w-full p-4 sm:p-6 space-y-6">
                {/* Header */}
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                    <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => window.history.back()}
                            className="flex items-center gap-2"
                        >
                            <ArrowLeft className="w-4 h-4" />
                            Back
                        </Button>
                        <div>
                            <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
                                Rental Request Details
                            </h1>
                            <p className="text-sm text-gray-500 dark:text-gray-400">
                                Request #{rentalRequest.id}
                            </p>
                        </div>
                    </div>
                    {/* A status label, not a button: no hover colour. */}
                    <span className={`inline-flex items-center gap-2 rounded-md border border-transparent px-2.5 py-0.5 text-xs font-semibold ${getStatusColor(rentalRequest.status)}`}>
                        {getStatusIcon(rentalRequest.status)}
                        {getStatusLabel(rentalRequest.status)}
                    </span>
                </div>

                {/* Staff found the GCash receipt did not match: cancelled, with a warning. */}
                {rentalRequest.payment_review === 'rejected' && (
                    <div role="alert" className="rounded-xl border-2 border-red-300 bg-red-50 p-4 sm:p-5 dark:border-red-800 dark:bg-red-900/20">
                        <div className="flex flex-col gap-4 md:flex-row md:items-start">
                            <div className="flex flex-1 items-start gap-3">
                                <ShieldAlert className="mt-0.5 h-6 w-6 shrink-0 text-red-600 dark:text-red-400" />
                                <div className="space-y-2 text-sm text-red-800 dark:text-red-300">
                                    <p className="text-base font-bold text-red-900 dark:text-red-200">
                                        Your GCash receipt was not accepted, so this request was cancelled
                                    </p>
                                    <p>We checked the receipt you sent against this order and it did not match. The request was cancelled automatically.</p>
                                    {rentalRequest.payment_rejected_reason && (
                                        <p>
                                            <span className="font-semibold">Reason:</span> {rentalRequest.payment_rejected_reason}
                                        </p>
                                    )}
                                    {/* What the receipt was compared against, so the customer can see the mismatch. */}
                                    <p>
                                        <span className="font-semibold">Your order said:</span> {formatCurrency(Number(rentalRequest.amount_paid ?? 0))} paid
                                        {rentalRequest.reference_number && (
                                            <>
                                                {' '}
                                                with GCash reference <span className="font-mono font-semibold">{rentalRequest.reference_number}</span>
                                            </>
                                        )}
                                        .
                                    </p>
                                    <p className="font-semibold">
                                        Warning: sending a receipt that is fake, edited, or for a different payment is not allowed. Repeated attempts may get your account blocked.
                                    </p>
                                    <p className="text-xs">
                                        If you think this is a mistake,{' '}
                                        <a href="/contact" className="font-medium underline">
                                            contact MV Oxygen Trading
                                        </a>
                                        . You can place a new request with a valid GCash receipt.
                                    </p>
                                </div>
                            </div>
                            {rentalRequest.payment_receipt && (
                                <div className="shrink-0 md:w-56">
                                    <p className="mb-1.5 text-xs font-semibold text-red-900 dark:text-red-200">The receipt you sent</p>
                                    <ReceiptImage path={rentalRequest.payment_receipt} className="max-h-72" />
                                    <p className="mt-1 text-xs text-red-700 dark:text-red-400">Tap the image to see it full size.</p>
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {/* Amount to Collect Upon Delivery */}
                {billingInfo && (rentalRequest.status === 'preparing' || rentalRequest.status === 'in_transit') && parseFloat(billingInfo.remaining_balance) > 0 && (
                    <div className="bg-amber-50 border border-amber-200 rounded-xl shadow-sm p-4 dark:bg-amber-900/20 dark:border-amber-800">
                        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                            <span className="font-medium text-amber-800 dark:text-amber-300">Amount to Collect Upon Delivery</span>
                            <span className="font-bold text-lg text-amber-900 dark:text-amber-200">{formatCurrency(billingInfo.remaining_balance)}</span>
                        </div>
                    </div>
                )}

                {/* Main Content */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    {/* Request Details */}
                    <div className="lg:col-span-2 space-y-6">
                        {/* Tank Information */}
                        <Card>
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2">
                                    <Package className="w-5 h-5" />
                                    Tank Information
                                </CardTitle>
                            </CardHeader>
                            <CardContent className="space-y-4">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div>
                                        <label className="text-sm font-medium text-gray-500 dark:text-gray-400">Fulfillment Method</label>
                                        <p className="text-lg font-semibold">{isPickup ? 'Pickup' : 'Deliver'}</p>
                                    </div>
                                    <div>
                                        <label className="text-sm font-medium text-gray-500 dark:text-gray-400">Tank Type</label>
                                        <p className="text-lg font-semibold">{rentalRequest.tank_type}</p>
                                        {rentalRequest.tank_size && (
                                            <p className="text-sm text-gray-500 dark:text-gray-400">Size: {rentalRequest.tank_size}</p>
                                        )}
                                    </div>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div>
                                        <label className="text-sm font-medium text-gray-500 dark:text-gray-400">Quantity</label>
                                        <p className="text-lg font-semibold">{rentalRequest.quantity}</p>
                                    </div>
                                    <div>
                                        <label className="text-sm font-medium text-gray-500 dark:text-gray-400">Tank ID</label>
                                        <p className="text-lg font-semibold">
                                            {rentalRequest.assigned_tank_id ? (
                                                <span className="text-blue-600">{rentalRequest.assigned_tank_id}</span>
                                            ) : (
                                                <span className="text-gray-400 dark:text-gray-500">Pending Assignment</span>
                                            )}
                                        </p>
                                    </div>
                                </div>
                                <div>
                                    <label className="text-sm font-medium text-gray-500 dark:text-gray-400">Purpose</label>
                                    <p className="text-gray-900 dark:text-gray-100">{rentalRequest.purpose}</p>
                                </div>
                            </CardContent>
                        </Card>

                        {/* Rental Period */}
                        {rentalRequest.request_type !== 'refill' && <Card>
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2">
                                    <Calendar className="w-5 h-5" />
                                    Rental Period
                                </CardTitle>
                            </CardHeader>
                            <CardContent className="space-y-4">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div>
                                        <label className="text-sm font-medium text-gray-500 dark:text-gray-400">Start Date</label>
                                        <p className="text-lg font-semibold">{formatDate(rentalRequest.start_date)}</p>
                                    </div>
                                    <div>
                                        <label className="text-sm font-medium text-gray-500 dark:text-gray-400">Expected Return Date</label>
                                        <p className="text-lg font-semibold">{formatDate(rentalRequest.end_date)}</p>
                                    </div>
                                </div>
                                <div className="bg-gray-50 dark:bg-gray-800 p-3 rounded-lg">
                                    <p className="text-sm text-gray-600 dark:text-gray-400">
                                        <Clock className="w-4 h-4 inline mr-1" />
                                        Duration: {Math.ceil((new Date(rentalRequest.end_date).getTime() - new Date(rentalRequest.start_date).getTime()) / (1000 * 60 * 60 * 24))} days
                                    </p>
                                </div>
                            </CardContent>
                        </Card>}

                        {/* Refills done on this rental's tanks */}
                        {rentalRequest.request_type !== 'refill' && rentalRequest.rental && (
                            <RefillHistoryCard
                                refills={refills}
                                audience="customer"
                                requestHref={rentalRequest.status === 'delivered' ? `/user/refills?rental=${rentalRequest.rental.id}` : null}
                            />
                        )}

                        {/* Receipt: online orders get one too, once approved */}
                        {receipt && (
                            <Card>
                                <CardContent className="flex flex-col gap-3 pt-6 sm:flex-row sm:items-center sm:justify-between">
                                    <div>
                                        <p className="font-semibold text-gray-900 dark:text-gray-100">Receipt {receipt.number}</p>
                                        <p className="text-sm text-gray-500 dark:text-gray-400">
                                            Paid {new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(receipt.paid)}
                                            {receipt.balance > 0 &&
                                                ` · Balance ${new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(receipt.balance)}`}
                                        </p>
                                    </div>
                                    <RentalReceiptButton receipt={receipt} />
                                </CardContent>
                            </Card>
                        )}

                        {/* Estimated Charges, quoted when the request was submitted.
                            Deposit and Full are shown differently: Deposit pays the tank
                            deposit and the delivery fee now, and that is the whole
                            payment — the deposit covers the rental, so nothing is owed.
                            Same rule the Admin approval uses (RentalRequest backend). */}
                        {rentalRequest.estimated_total != null && (() => {
                            const charge = Number(rentalRequest.rental_charge ?? 0);
                            const deposit = Number(rentalRequest.security_deposit ?? 0);
                            const deliveryFee = Number(rentalRequest.delivery_fee ?? 0);
                            const vat = Number(rentalRequest.vat_amount ?? 0);
                            const total = Number(rentalRequest.estimated_total ?? 0);
                            const paid = Number(rentalRequest.amount_paid ?? 0);
                            const byDeposit = rentalRequest.payment_type === 'deposit';
                            // The content's own VAT is covered by the deposit; only the
                            // VAT on the delivery fee (and deposit, when enabled) is paid now.
                            const contentVat = Math.min(charge * 0.12, vat);
                            const upfrontVat = Math.max(vat - contentVat, 0);
                            // What the order still needs: everything by Full, deposit +
                            // delivery fee + their VAT by Deposit. Nothing after that —
                            // never the content charge again.
                            const due = byDeposit ? Math.round((deposit + deliveryFee + upfrontVat) * 100) / 100 : total;
                            const remaining = Math.max(due - paid, 0);
                            const paymentStatus = remaining <= 0 ? 'Paid' : paid > 0 ? 'Partially paid' : 'Unpaid';
                            const rows: [string, number, string?][] = rentalRequest.source_rental_id
                                ? [
                                      ['Content Price', charge],
                                      ...(rentalRequest.request_type === 'rental' ? [['Deposit (refundable)', deposit] as [string, number]] : []),
                                      ...(deliveryFee > 0 ? [['Delivery Fee', deliveryFee] as [string, number]] : []),
                                      ...(vat > 0 ? [['VAT (12%)', vat] as [string, number]] : []),
                                  ]
                                : byDeposit
                                ? [
                                      ['Refundable Tank Deposit', deposit],
                                      ...(deliveryFee > 0 ? [['Delivery Fee', deliveryFee] as [string, number]] : []),
                                      ...(upfrontVat > 0 ? [['VAT (12%)', upfrontVat] as [string, number]] : []),
                                  ]
                                : [
                                      ...(charge > 0 ? [['Content Charge', charge] as [string, number]] : []),
                                      ...(deposit > 0 ? [['Refundable Tank Deposit', deposit] as [string, number]] : []),
                                      ...(deliveryFee > 0 ? [['Delivery Fee', deliveryFee] as [string, number]] : []),
                                      ...(vat > 0 ? [['VAT (12%)', vat] as [string, number]] : []),
                                  ];
                            return (
                                <Card>
                                    <CardHeader>
                                        <CardTitle>Estimated Charges</CardTitle>
                                    </CardHeader>
                                    <CardContent>
                                        <div className="mb-3 flex">
                                            <span
                                                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${
                                                    byDeposit
                                                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                                                        : 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300'
                                                }`}
                                            >
                                                Payment Option: {byDeposit ? 'Deposit Payment' : 'Full Payment'}
                                            </span>
                                        </div>
                                        <dl className="space-y-2 text-sm">
                                            {rows.map(([label, value]) => (
                                                <div key={label} className="flex justify-between gap-3">
                                                    <dt className="text-gray-600 dark:text-gray-400">{label}</dt>
                                                    <dd className="font-medium">{peso(value)}</dd>
                                                </div>
                                            ))}
                                            {!byDeposit && (
                                                <div className="flex justify-between gap-3 border-t pt-2 dark:border-gray-700">
                                                    <dt className="font-semibold">Full Rental Total</dt>
                                                    <dd className="font-bold">{peso(total)}</dd>
                                                </div>
                                            )}
                                            <div
                                                className={`rounded-lg border p-3 ${
                                                    remaining > 0
                                                        ? 'bg-amber-50 border-amber-200 dark:bg-amber-900/20 dark:border-amber-800'
                                                        : 'bg-emerald-50 border-emerald-200 dark:bg-emerald-900/20 dark:border-emerald-800'
                                                }`}
                                            >
                                                <div className="flex justify-between gap-3">
                                                    <dt
                                                        className={`font-semibold ${
                                                            remaining > 0 ? 'text-amber-800 dark:text-amber-300' : 'text-emerald-800 dark:text-emerald-300'
                                                        }`}
                                                    >
                                                        Amount to Pay Now
                                                    </dt>
                                                    <dd
                                                        className={`font-bold ${
                                                            remaining > 0 ? 'text-amber-900 dark:text-amber-200' : 'text-emerald-900 dark:text-emerald-200'
                                                        }`}
                                                    >
                                                        {peso(byDeposit ? due : paid)}
                                                    </dd>
                                                </div>
                                                <div className="flex justify-between gap-3 mt-1.5">
                                                    <dt className="text-gray-600 dark:text-gray-400">Remaining Balance</dt>
                                                    <dd className="font-medium">{peso(remaining)}</dd>
                                                </div>
                                                <div className="flex justify-between gap-3 mt-1.5">
                                                    <dt className="text-gray-600 dark:text-gray-400">Payment Status</dt>
                                                    <dd
                                                        className={`font-semibold ${
                                                            remaining > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'
                                                        }`}
                                                    >
                                                        {paymentStatus}
                                                        {remaining > 0 && paid > 0 && ` — ${peso(remaining)} still due`}
                                                    </dd>
                                                </div>
                                                {byDeposit && (
                                                    <p className="mt-1.5 text-xs text-emerald-700 dark:text-emerald-300">
                                                        Paid in full — the deposit covers this rental. ₱100 is taken from it every 30 days the tank is out, and the rest is refunded when you return it.
                                                    </p>
                                                )}
                                            </div>
                                        </dl>
                                    </CardContent>
                                </Card>
                            );
                        })()}

                        {/* Contact Information */}
                        <Card>
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2">
                                    <User className="w-5 h-5" />
                                    Contact Information
                                </CardTitle>
                            </CardHeader>
                            <CardContent className="space-y-4">
                                {rentalRequest.recipient_name && (
                                    <div className="flex items-center gap-3">
                                        <User className="w-4 h-4 text-gray-400 dark:text-gray-500" />
                                        <div>
                                            <label className="text-sm font-medium text-gray-500 dark:text-gray-400">Recipient Name</label>
                                            <p className="text-gray-900 dark:text-gray-100">{rentalRequest.recipient_name}</p>
                                        </div>
                                    </div>
                                )}
                                <div className="flex items-center gap-3">
                                    <Phone className="w-4 h-4 text-gray-400 dark:text-gray-500" />
                                    <div>
                                        <label className="text-sm font-medium text-gray-500 dark:text-gray-400">Contact Number</label>
                                        <p className="text-gray-900 dark:text-gray-100">{rentalRequest.contact_number}</p>
                                        {rentalRequest.alternate_contact_number && (
                                            <p className="text-sm text-gray-500 dark:text-gray-400">Alternate: {rentalRequest.alternate_contact_number}</p>
                                        )}
                                    </div>
                                </div>
                                <div className="flex items-center gap-3">
                                    <MapPin className="w-4 h-4 text-gray-400 dark:text-gray-500" />
                                    <div>
                                        <label className="text-sm font-medium text-gray-500 dark:text-gray-400">{isPickup ? 'Pickup' : 'Delivery Address'}</label>
                                        <p className="text-gray-900 dark:text-gray-100">{isPickup ? 'Store Pickup at MV Oxygen Trading' : rentalRequest.address}</p>
                                        {rentalRequest.preferred_delivery_at && (
                                            <p className="text-sm text-gray-500 dark:text-gray-400">
                                                {isPickup ? 'Pickup schedule' : 'Preferred delivery'}:{' '}
                                                {new Date(rentalRequest.preferred_delivery_at).toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' })}
                                            </p>
                                        )}
                                    </div>
                                </div>
                            </CardContent>
                        </Card>

                        {/* Admin Notes (if any) */}
                        {(rentalRequest.admin_notes || rentalRequest.rejected_reason) && (
                            <Card>
                                <CardHeader>
                                    <CardTitle>Admin Notes</CardTitle>
                                </CardHeader>
                                <CardContent>
                                    {rentalRequest.rejected_reason ? (
                                        <div className="bg-red-50 border border-red-200 p-4 rounded-lg dark:bg-red-900/20 dark:border-red-800">
                                            <p className="text-sm font-medium text-red-800 mb-1 dark:text-red-300">Rejection Reason:</p>
                                            <p className="text-red-700 dark:text-red-400">{rentalRequest.rejected_reason}</p>
                                        </div>
                                    ) : rentalRequest.admin_notes ? (
                                        <div className="bg-blue-50 border border-blue-200 p-4 rounded-lg dark:bg-blue-900/20 dark:border-blue-800">
                                            <p className="text-sm text-blue-700 dark:text-blue-300">{rentalRequest.admin_notes}</p>
                                        </div>
                                    ) : null}
                                </CardContent>
                            </Card>
                        )}

                        {/* What was paid with the order, and the GCash proof */}
                        <PaymentDetailsCard payment={rentalRequest as unknown as PaymentDetails} audience="customer" />

                        {depositPlan && <DepositPlanCard plan={depositPlan} audience="customer" />}

                        {/* Payment Billing — not for a request cancelled over a rejected receipt,
                            where nothing was accepted and nothing is owed. */}
                        {billingInfo && rentalRequest.payment_review !== 'rejected' && (
                            <Card>
                                <CardHeader>
                                    <CardTitle className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                                        <div className="flex items-center gap-2">
                                            <span className="text-green-600 font-bold">₱</span>
                                            Payment Billing
                                        </div>
                                        {parseFloat(billingInfo.remaining_balance) > 0 && (
                                            <Button
                                                onClick={handleOpenPaymentModal}
                                                className="w-full sm:w-auto bg-green-600 hover:bg-green-700"
                                            >
                                                Pay Remaining Balance
                                            </Button>
                                        )}
                                    </CardTitle>
                                </CardHeader>
                                <CardContent>
                                    <div className={`rounded-lg p-4 mb-4 ${
                                        parseFloat(billingInfo.remaining_balance) > 0
                                            ? 'bg-amber-50 border border-amber-200 dark:bg-amber-900/20 dark:border-amber-800'
                                            : 'bg-emerald-50 border border-emerald-200 dark:bg-emerald-900/20 dark:border-emerald-800'
                                    }`}>
                                        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                                            <span className={`font-medium ${
                                                parseFloat(billingInfo.remaining_balance) > 0
                                                    ? 'text-amber-800 dark:text-amber-300'
                                                    : 'text-emerald-800 dark:text-emerald-300'
                                            }`}>
                                                {parseFloat(billingInfo.remaining_balance) > 0
                                                    ? 'Remaining Balance'
                                                    : rentalRequest.payment_review === 'awaiting'
                                                      ? 'Paid in full, waiting for confirmation'
                                                      : 'Payment Settled'
                                                }
                                            </span>
                                            <span className={`font-bold text-lg ${
                                                parseFloat(billingInfo.remaining_balance) > 0
                                                    ? 'text-amber-900 dark:text-amber-200'
                                                    : 'text-emerald-900 dark:text-emerald-200'
                                            }`}>
                                                {formatCurrency(billingInfo.remaining_balance)}
                                            </span>
                                        </div>
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm mb-4">
                                        <div>
                                            <p className="text-gray-500 dark:text-gray-400">Total Cost</p>
                                            <p className="font-semibold">{formatCurrency(billingInfo.total_amount)}</p>
                                        </div>
                                        <div>
                                            <p className="text-gray-500 dark:text-gray-400">{rentalRequest.source_rental_id ? 'Amount Paid' : 'Deposit Paid'}</p>
                                            <p className="font-semibold">{formatCurrency(billingInfo.deposit_amount)}</p>
                                        </div>
                                        <div>
                                            <p className="text-gray-500 dark:text-gray-400">Status</p>
                                            <p className={`font-semibold ${
                                                parseFloat(billingInfo.remaining_balance) > 0 || rentalRequest.payment_review === 'awaiting'
                                                    ? 'text-amber-600 dark:text-amber-400'
                                                    : 'text-emerald-600 dark:text-emerald-400'
                                            }`}>
                                                {rentalRequest.payment_review === 'awaiting'
                                                    ? 'Waiting for confirmation'
                                                    : parseFloat(billingInfo.remaining_balance) > 0 ? 'Balance remaining' : 'Fully Paid'}
                                            </p>
                                        </div>
                                    </div>

                                    {/* Transaction History */}
                                    {billingInfo.payment_history && billingInfo.payment_history.length > 0 && (
                                        <div className="mt-4 pt-4 border-t dark:border-gray-700">
                                            <h4 className="font-semibold text-gray-800 dark:text-gray-100 mb-3">Transaction History</h4>
                                            <div className="space-y-2">
                                                {billingInfo.payment_history.map((payment: any, index: number) => (
                                                    <div key={index} className="bg-gray-50 dark:bg-gray-800 rounded-lg p-3 text-sm">
                                                        <div className="flex flex-col sm:flex-row sm:justify-between items-start gap-2 mb-2">
                                                            <div>
                                                                <p className="font-medium text-gray-800 dark:text-gray-100">₱{parseFloat(payment.amount).toFixed(2)}</p>
                                                                <p className="text-gray-500 dark:text-gray-400 text-xs capitalize">{payment.payment_method}</p>
                                                            </div>
                                                            <div className="text-right">
                                                                <p className="text-xs text-gray-500 dark:text-gray-400">{new Date(payment.payment_date).toLocaleDateString()}</p>
                                                                {payment.transaction_id && (
                                                                    <p className="text-xs font-mono text-gray-600 dark:text-gray-400">{payment.transaction_id}</p>
                                                                )}
                                                            </div>
                                                        </div>
                                                        {payment.reference_number && (
                                                            <p className="text-xs text-gray-500 dark:text-gray-400">Ref: {payment.reference_number}</p>
                                                        )}
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </CardContent>
                            </Card>
                        )}
                    </div>

                    {/* Sidebar */}
                    <div className="space-y-6">
                        {/* Status Timeline */}
                        <Card>
                            <CardHeader>
                                <CardTitle>Request Timeline</CardTitle>
                            </CardHeader>
                            <CardContent className="space-y-4">
                                <div className="flex items-start gap-3">
                                    <div className="w-2 h-2 bg-blue-500 rounded-full mt-2"></div>
                                    <div>
                                        <p className="text-sm font-medium">Request Submitted</p>
                                        <p className="text-xs text-gray-500 dark:text-gray-400">{formatDate(rentalRequest.created_at)}</p>
                                    </div>
                                </div>
                                {rentalRequest.updated_at !== rentalRequest.created_at && (
                                    <div className="flex items-start gap-3">
                                        <div className={`w-2 h-2 rounded-full mt-2 ${
                                            rentalRequest.status === 'approved' ? 'bg-green-500' : 
                                            rentalRequest.status === 'rejected' ? 'bg-red-500' : 'bg-yellow-500'
                                        }`}></div>
                                        <div>
                                            <p className="text-sm font-medium">
                                                {rentalRequest.status === 'approved' ? 'Request Approved' : 
                                                 rentalRequest.status === 'rejected' ? 'Request Declined' : 
                                                 'Status Updated'}
                                            </p>
                                            <p className="text-xs text-gray-500 dark:text-gray-400">{formatDate(rentalRequest.updated_at)}</p>
                                        </div>
                                    </div>
                                )}
                                {rentalRequest.rental && (
                                    <div className="flex items-start gap-3">
                                        <div className="w-2 h-2 bg-green-500 rounded-full mt-2"></div>
                                        <div>
                                            <p className="text-sm font-medium">Rental Active</p>
                                            <p className="text-xs text-gray-500 dark:text-gray-400">{formatDate(rentalRequest.rental.created_at)}</p>
                                        </div>
                                    </div>
                                )}
                            </CardContent>
                        </Card>

                        {/* Actions */}
                        {rentalRequest.status === 'pending' && (
                            <Card>
                                <CardHeader>
                                    <CardTitle>Actions</CardTitle>
                                </CardHeader>
                                <CardContent className="space-y-3">
                                    {!rentalRequest.source_rental_id && <Button
                                        variant="outline"
                                        size="sm"
                                        className="w-full flex items-center gap-2"
                                        onClick={() => window.location.href = `/user/rentals/${rentalRequest.id}/edit`}
                                    >
                                        <Edit className="w-4 h-4" />
                                        Edit Request
                                    </Button>}
                                    <Button
                                        variant="destructive"
                                        size="sm"
                                        className="w-full flex items-center gap-2"
                                        onClick={() => {
                                            showConfirm(
                                                'Cancel Rental Request',
                                                'Are you sure you want to cancel this rental request?',
                                                () => {
                                                    router.post(`/user/rentals/${rentalRequest.id}/cancel`, {}, {
                                                        onSuccess: () => {
                                                            router.reload();
                                                        },
                                                        onError: (errors) => {
                                                            if (errors.message && errors.message.includes('CSRF')) {
                                                                showAlert('Error', 'Session expired. Please refresh the page and try again.', 'error');
                                                                window.location.reload();
                                                            } else {
                                                                showAlert('Error', 'Failed to cancel request. Please try again.', 'error');
                                                            }
                                                        }
                                                    });
                                                },
                                                'danger'
                                            );
                                        }}
                                    >
                                        <X className="w-4 h-4" />
                                        Cancel Request
                                    </Button>
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        className="w-full"
                                        onClick={() => window.location.href = '/user/rentals/create'}
                                    >
                                        Create New Request
                                    </Button>
                                </CardContent>
                            </Card>
                        )}
                    </div>
                </div>
            </div>

            {/* Payment Modal */}
            {showPaymentModal && (
                <div className="fixed inset-0 bg-black/30 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={handleClosePaymentModal}>
                    <div className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl p-6 w-full max-w-lg max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
                        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-4">
                            <h3 className="text-xl font-bold text-gray-800 dark:text-gray-100 flex items-center">
                                <span className="text-green-600 font-bold mr-2">₱</span>
                                Pay Remaining Balance
                            </h3>
                            <button
                                onClick={handleClosePaymentModal}
                                className="text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-400"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        {/* Transaction History */}
                        {billingInfo && billingInfo.payment_history && billingInfo.payment_history.length > 0 && (
                            <div className="mb-4 p-4 bg-gray-50 dark:bg-gray-900/50 rounded-lg">
                                <h4 className="font-semibold text-gray-800 dark:text-gray-100 mb-3">Previous Payments</h4>
                                <div className="space-y-2">
                                    {billingInfo.payment_history.map((payment: any, index: number) => (
                                        <div key={index} className="bg-white dark:bg-gray-800 p-3 rounded border dark:border-gray-700 text-sm">
                                                <div className="flex flex-col sm:flex-row sm:justify-between items-start gap-2 mb-2">
                                                <div>
                                                    <p className="font-medium text-gray-800 dark:text-gray-100">₱{parseFloat(payment.amount).toFixed(2)}</p>
                                                    <p className="text-gray-500 dark:text-gray-400 text-xs capitalize">{payment.payment_method}</p>
                                                </div>
                                                <div className="text-right">
                                                    <p className="text-xs text-gray-500 dark:text-gray-400">{new Date(payment.payment_date).toLocaleDateString()}</p>
                                                    {payment.transaction_id && (
                                                        <p className="text-xs font-mono text-gray-600 dark:text-gray-400">{payment.transaction_id}</p>
                                                    )}
                                                </div>
                                            </div>
                                            {payment.reference_number && (
                                                <p className="text-xs text-gray-500 dark:text-gray-400">Ref: {payment.reference_number}</p>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        {billingInfo && (
                            <div className="mb-4 p-3 bg-amber-50 border border-amber-200 rounded-lg dark:bg-amber-900/20 dark:border-amber-800">
                                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                                    <span className="text-sm text-amber-800 dark:text-amber-300">Remaining Balance:</span>
                                    <span className="font-bold text-amber-900 dark:text-amber-200">{formatCurrency(billingInfo.remaining_balance)}</span>
                                </div>
                            </div>
                        )}

                        <div className="space-y-4">
                            <div>
                                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                                    Payment Amount (₱)
                                </label>
                                <input
                                    type="number"
                                    step="0.01"
                                    value={paymentForm.amount}
                                    onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value })}
                                    className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent"
                                    placeholder="Enter payment amount"
                                />
                            </div>

                            <div>
                                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                                    Payment Method
                                </label>
                                <select
                                    value={paymentForm.payment_method}
                                    onChange={(e) => setPaymentForm({ ...paymentForm, payment_method: e.target.value, reference_number: '', cash_amount: '' })}
                                    className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent"
                                >
                                    <option value="cash">Cash</option>
                                    <option value="gcash">GCash</option>
                                </select>
                            </div>

                            {paymentForm.payment_method === 'cash' ? (
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                                        Cash Amount
                                    </label>
                                    <input
                                        type="number"
                                        step="0.01"
                                        value={paymentForm.cash_amount}
                                        onChange={(e) => setPaymentForm({ ...paymentForm, cash_amount: e.target.value })}
                                        className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent"
                                        placeholder="Amount tendered"
                                    />
                                    {paymentForm.cash_amount && paymentForm.amount && (
                                        <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                                            Change: {formatCurrency(Math.max(parseFloat(paymentForm.cash_amount) - parseFloat(paymentForm.amount), 0))}
                                        </p>
                                    )}
                                </div>
                            ) : (
                                <GcashPaymentField
                                    amount={parseFloat(paymentForm.amount) || 0}
                                    value={paymentForm.reference_number}
                                    onChange={(ref) => setPaymentForm(prev => ({ ...prev, reference_number: ref }))}
                                />
                            )}

                            <div>
                                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                                    Notes (Optional)
                                </label>
                                <textarea
                                    value={paymentForm.notes}
                                    onChange={(e) => setPaymentForm({ ...paymentForm, notes: e.target.value })}
                                    className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent"
                                    rows="2"
                                    placeholder="Add any notes"
                                />
                            </div>

                            {paymentError && (
                                <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-2 rounded-lg text-sm dark:bg-red-900/20 dark:border-red-800 dark:text-red-300">
                                    {paymentError}
                                </div>
                            )}

                            <div className="flex flex-col-reverse sm:flex-row gap-3">
                                <Button
                                    onClick={handleClosePaymentModal}
                                    variant="outline"
                                    className="flex-1"
                                >
                                    Cancel
                                </Button>
                                <Button
                                    onClick={handlePayment}
                                    className="flex-1 bg-green-600 hover:bg-green-700"
                                >
                                    Pay Now
                                </Button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Receipt Modal */}
            {showReceiptModal && receiptData && (
                <div className="fixed inset-0 bg-black/30 backdrop-blur-sm flex items-center justify-center z-50 p-4">
                    <div className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl p-6 w-full max-w-md">
                        <div className="text-center mb-6">
                            <div className="w-16 h-16 bg-green-100 dark:bg-green-900/40 rounded-full flex items-center justify-center mx-auto mb-4">
                                <CheckCircle className="w-8 h-8 text-green-600 dark:text-green-300" />
                            </div>
                            <h3 className="text-2xl font-bold text-gray-800 dark:text-gray-100 mb-2">Payment Successful!</h3>
                            <p className="text-gray-600 dark:text-gray-400">Your payment has been processed successfully</p>
                        </div>

                        {/* Transaction Status */}
                        <div className="bg-gray-50 dark:bg-gray-900/50 rounded-lg p-4 mb-4">
                            <h4 className="font-semibold text-gray-800 dark:text-gray-100 mb-3">Transaction Status</h4>
                             <div className="space-y-2 text-sm">
                                <div className="flex justify-between">
                                    <span className="text-gray-600 dark:text-gray-400">Transaction ID:</span>
                                    <span className="font-mono font-semibold text-gray-800 dark:text-gray-100">{receiptData.transactionId}</span>
                                </div>
                                <div className="flex justify-between">
                                    <span className="text-gray-600 dark:text-gray-400">Date & Time:</span>
                                    <span className="font-semibold text-gray-800 dark:text-gray-100">{receiptData.date}</span>
                                </div>
                                <div className="flex justify-between">
                                    <span className="text-gray-600 dark:text-gray-400">Transaction Status:</span>
                                    <span className="font-semibold text-green-600 dark:text-green-400">Success</span>
                                </div>
                                <div className="flex justify-between">
                                    <span className="text-gray-600 dark:text-gray-400">Payment Status:</span>
                                    <span className="font-semibold text-green-600 dark:text-green-400">Paid</span>
                                </div>
                            </div>
                        </div>

                        {/* Rental Status */}
                        <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 mb-4 dark:bg-amber-900/20 dark:border-amber-800">
                            <p className="text-sm text-amber-800 mb-2 dark:text-amber-300">
                                {billingInfo && parseFloat(billingInfo.remaining_balance) > 0
                                    ? 'Rental Not Yet Fully Paid?'
                                    : 'Rental Not Yet Received?'
                                }
                            </p>
                            <p className="text-xs text-amber-700 mb-3 dark:text-amber-400">
                                Contact customer service for further assistance regarding your payment
                            </p>
                            <Button
                                variant="outline"
                                size="sm"
                                className="w-full border-amber-300 text-amber-700 hover:bg-amber-100 dark:border-amber-700 dark:text-amber-300 dark:hover:bg-amber-900/40"
                                onClick={() => window.location.href = 'mailto:support@mv-oxygen.com'}
                            >
                                Contact Customer Service
                            </Button>
                        </div>

                        {/* Payment Details */}
                        <div className="bg-gray-50 dark:bg-gray-900/50 rounded-lg p-4 mb-6">
                            <h4 className="font-semibold text-gray-800 dark:text-gray-100 mb-3">Payment Details</h4>
                             <div className="space-y-2 text-sm">
                                <div className="flex justify-between">
                                    <span className="text-gray-600 dark:text-gray-400">Total:</span>
                                    <span className="font-bold text-gray-800 dark:text-gray-100">{formatCurrency(receiptData.amount)}</span>
                                </div>
                                <div className="flex justify-between">
                                    <span className="text-gray-600 dark:text-gray-400">Payment Method:</span>
                                    <span className="font-semibold text-gray-800 dark:text-gray-100 capitalize">{receiptData.paymentMethod}</span>
                                </div>
                                {receiptData.referenceNumber && (
                                    <div className="flex justify-between">
                                        <span className="text-gray-600 dark:text-gray-400">Reference Number:</span>
                                        <span className="font-semibold text-gray-800 dark:text-gray-100">{receiptData.referenceNumber}</span>
                                    </div>
                                )}
                            </div>
                        </div>

                        <div className="flex flex-col-reverse sm:flex-row gap-3">
                            <Button
                                onClick={() => {
                                    setShowReceiptModal(false);
                                    setReceiptData(null);
                                }}
                                className="flex-1 bg-green-600 hover:bg-green-700"
                            >
                                Done
                            </Button>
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
        </AppLayout>
    );
}
