import { CheckCircle2, Clock, CreditCard, Receipt, ShieldAlert, X, XCircle } from 'lucide-react';
import { useState } from 'react';
import { paymentTypeLabel } from '@/lib/payment-type';
import { storageUrl } from '@/utils/storage';

/** Where the GCash payment stands with staff (RentalRequest::getPaymentReviewAttribute). */
export type PaymentReview = 'awaiting' | 'confirmed' | 'rejected' | null;

export interface PaymentDetails {
    source_rental_id?: number | null;
    payment_method?: string | null;
    payment_type?: string | null;
    amount_paid?: number | string | null;
    cash_amount?: number | string | null;
    reference_number?: string | null;
    payment_receipt?: string | null;
    payment_intent_id?: string | null;
    payment_review?: PaymentReview;
    payment_verified_at?: string | null;
    payment_rejected_at?: string | null;
    payment_rejected_reason?: string | null;
    payment_reviewer?: { id: number; name: string } | null;
}

/** Staff actions on a payment still awaiting its check. */
export interface PaymentReviewActions {
    onConfirm: () => void;
    onReject: () => void;
}

export interface BillingSummary {
    total_amount: number;
    amount_paid: number;
    outstanding_balance: number;
    payment_status: 'unpaid' | 'partially_paid' | 'fully_paid';
}

const peso = (n: number | string | null | undefined) =>
    `₱${Number(n ?? 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** A receipt screenshot that opens full size when clicked. */
export function ReceiptImage({ path, className = 'max-h-80' }: { path: string; className?: string }) {
    const [zoom, setZoom] = useState(false);
    const url = storageUrl(path);

    if (!url) {
        return null;
    }

    return (
        <>
            <button type="button" onClick={() => setZoom(true)} className="block overflow-hidden rounded-lg border border-gray-200 dark:border-gray-700" title="View full size">
                <img src={url} alt="GCash receipt" className={`${className} w-auto object-contain`} />
            </button>
            {zoom && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" onClick={() => setZoom(false)}>
                    <button type="button" className="absolute right-4 top-4 text-white" aria-label="Close">
                        <X className="h-7 w-7" />
                    </button>
                    <img src={url} alt="GCash receipt, full size" className="max-h-[92vh] max-w-full object-contain" />
                </div>
            )}
        </>
    );
}

const when = (iso?: string | null) =>
    iso ? new Date(iso).toLocaleString('en-PH', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';

/**
 * The outcome of staff comparing the receipt with the order, and — while it
 * is still unchecked on a pending request — the buttons that decide it.
 */
function PaymentReviewPanel({ payment, audience, actions }: { payment: PaymentDetails; audience: 'staff' | 'customer'; actions?: PaymentReviewActions }) {
    const review = payment.payment_review;
    const by = payment.payment_reviewer?.name;

    if (review === 'awaiting') {
        if (audience === 'customer') {
            return (
                <div className="mt-5 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-300">
                    <Clock className="mt-0.5 h-4 w-4 shrink-0" />
                    <p>Waiting for MV Oxygen to confirm your GCash payment. Your request is approved only after the payment is confirmed.</p>
                </div>
            );
        }

        // Only a pending request is reviewed here; one approved before these
        // checks existed has nothing left to decide.
        if (!actions) {
            return null;
        }

        return (
            <div className="mt-5 rounded-lg border border-amber-200 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-900/20">
                <p className="flex items-center gap-1.5 font-semibold text-amber-900 dark:text-amber-200">
                    <Clock className="h-4 w-4" /> Payment check
                </p>
                <p className="mt-1 text-sm text-amber-800 dark:text-amber-300">
                    Compare the receipt with this order: <strong>{peso(payment.amount_paid)}</strong>
                    {payment.reference_number && (
                        <>
                            {' '}
                            and reference <strong className="font-mono">{payment.reference_number}</strong>
                        </>
                    )}
                    . The request can be approved once the payment is confirmed. Rejecting it cancels the request and warns the customer.
                </p>
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                    <button
                        type="button"
                        onClick={actions.onConfirm}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-green-700"
                    >
                        <CheckCircle2 className="h-4 w-4" /> Confirm Payment
                    </button>
                    <button
                        type="button"
                        onClick={actions.onReject}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-300 bg-white px-4 py-2 text-sm font-semibold text-red-700 transition-colors hover:bg-red-50 dark:border-red-700 dark:bg-transparent dark:text-red-300 dark:hover:bg-red-900/30"
                    >
                        <XCircle className="h-4 w-4" /> Reject Payment
                    </button>
                </div>
            </div>
        );
    }

    if (review === 'confirmed') {
        const online = !payment.payment_verified_at && payment.payment_intent_id;
        return (
            <div className="mt-5 flex items-start gap-2 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800 dark:border-green-800 dark:bg-green-900/20 dark:text-green-300">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <p>
                    <span className="font-semibold">Payment confirmed</span>
                    {online
                        ? ' by the GCash checkout.'
                        : audience === 'staff'
                          ? ` by ${by ?? 'staff'} · ${when(payment.payment_verified_at)}`
                          : ` · ${when(payment.payment_verified_at)}`}
                </p>
            </div>
        );
    }

    if (review === 'rejected') {
        return (
            <div className="mt-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-800 dark:bg-red-900/20 dark:text-red-300">
                <p className="flex items-center gap-1.5 font-semibold">
                    <ShieldAlert className="h-4 w-4" /> Payment rejected
                </p>
                {payment.payment_rejected_reason && <p className="mt-1">{payment.payment_rejected_reason}</p>}
                <p className="mt-1 text-xs text-red-700 dark:text-red-400">
                    {audience === 'staff'
                        ? `By ${by ?? 'staff'} · ${when(payment.payment_rejected_at)}. The request was cancelled and the customer was warned.`
                        : `${when(payment.payment_rejected_at)} · this request was cancelled.`}
                </p>
            </div>
        );
    }

    return null;
}

const STATUS: Record<BillingSummary['payment_status'], { label: string; className: string }> = {
    fully_paid: { label: 'Paid', className: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300' },
    partially_paid: { label: 'Partially Paid', className: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300' },
    unpaid: { label: 'Unpaid', className: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300' },
};

/**
 * What the customer paid when they placed the order, and the proof of it.
 *
 * Shown on both the admin and the customer's rental page, so the two read
 * the same figures. For GCash the reference and the uploaded screenshot sit
 * side by side, so staff can check one against the other before approving.
 */
export function PaymentDetailsCard({
    payment,
    billing,
    audience = 'staff',
    reviewActions,
}: {
    payment: PaymentDetails;
    billing?: BillingSummary | null;
    audience?: 'staff' | 'customer';
    // Staff only, while the request is pending: confirm or reject the GCash payment.
    reviewActions?: PaymentReviewActions;
}) {
    const isGcash = payment.payment_method === 'gcash';
    const review = payment.payment_review;
    // An unchecked or rejected receipt is not money received, whatever it claims.
    const status =
        review === 'awaiting'
            ? { label: 'To confirm', className: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300' }
            : review === 'rejected'
              ? { label: 'Payment rejected', className: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300' }
              : billing
                ? STATUS[billing.payment_status]
                : null;

    return (
        <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
            <div className="mb-4 flex items-center justify-between gap-3">
                <h2 className="flex items-center text-xl font-bold text-gray-800 dark:text-gray-100">
                    <CreditCard className="mr-2 h-5 w-5 text-blue-600" />
                    Payment Details
                </h2>
                {status && <span className={`rounded-full px-3 py-1 text-xs font-semibold ${status.className}`}>{status.label}</span>}
            </div>

            {billing && (
                <div className="mb-5 grid grid-cols-3 gap-3 rounded-lg bg-gray-50 p-4 text-center dark:bg-gray-900/40">
                    <div>
                        <p className="text-xs text-gray-500 dark:text-gray-400">Total</p>
                        <p className="font-semibold text-gray-900 dark:text-gray-100">{peso(billing.total_amount)}</p>
                    </div>
                    <div>
                        <p className="text-xs text-gray-500 dark:text-gray-400">
                            {review === 'awaiting' ? 'Paid (to confirm)' : review === 'rejected' ? 'Not accepted' : 'Paid'}
                        </p>
                        <p
                            className={`font-semibold ${
                                review === 'awaiting'
                                    ? 'text-amber-700 dark:text-amber-400'
                                    : review === 'rejected'
                                      ? 'text-red-600 line-through dark:text-red-400'
                                      : 'text-green-700 dark:text-green-400'
                            }`}
                        >
                            {peso(billing.amount_paid)}
                        </p>
                    </div>
                    <div>
                        <p className="text-xs text-gray-500 dark:text-gray-400">Balance</p>
                        {review === 'rejected' ? (
                            // Cancelled: nothing is owed and nothing was accepted.
                            <p className="font-semibold text-gray-500 dark:text-gray-400">—</p>
                        ) : (
                            <p className={`font-semibold ${billing.outstanding_balance > 0 ? 'text-red-600 dark:text-red-400' : 'text-gray-900 dark:text-gray-100'}`}>
                                {peso(billing.outstanding_balance)}
                            </p>
                        )}
                    </div>
                </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                    <label className="text-sm font-medium text-gray-500 dark:text-gray-400">Payment Method</label>
                    <p className="text-gray-800 dark:text-gray-100">{isGcash ? 'GCash' : payment.payment_method === 'cash' ? 'Cash' : '—'}</p>
                </div>
                {!payment.source_rental_id && <div>
                    <label className="text-sm font-medium text-gray-500 dark:text-gray-400">Payment Type</label>
                    <p className="text-gray-800 dark:text-gray-100">{paymentTypeLabel(payment.payment_type, billing ? billing.outstanding_balance : 1)}</p>
                </div>}
                <div>
                    <label className="text-sm font-medium text-gray-500 dark:text-gray-400">Amount Paid at Order</label>
                    <p className="text-lg font-semibold text-gray-900 dark:text-gray-100">{peso(payment.amount_paid)}</p>
                </div>
                {isGcash ? (
                    <div>
                        <label className="text-sm font-medium text-gray-500 dark:text-gray-400">GCash Reference No.</label>
                        <p className="break-all font-mono text-lg font-semibold text-blue-700 dark:text-blue-300">{payment.reference_number || '—'}</p>
                        {payment.payment_intent_id && <p className="text-xs text-green-600 dark:text-green-400">Confirmed by GCash online</p>}
                    </div>
                ) : (
                    // Cash on Delivery no longer asks how much cash will be handed over;
                    // older orders that said so still show it.
                    payment.cash_amount ? (
                        <div>
                            <label className="text-sm font-medium text-gray-500 dark:text-gray-400">Cash to Bring</label>
                            <p className="text-gray-800 dark:text-gray-100">{peso(payment.cash_amount)}</p>
                        </div>
                    ) : null
                )}
            </div>

            {isGcash && (
                <div className="mt-5">
                    <label className="mb-2 flex items-center gap-1.5 text-sm font-medium text-gray-500 dark:text-gray-400">
                        <Receipt className="h-4 w-4" /> Uploaded GCash Receipt
                    </label>
                    {payment.payment_receipt ? (
                        <>
                            <ReceiptImage path={payment.payment_receipt} />
                            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                                {audience === 'staff'
                                    ? 'Check that the amount and reference on the receipt match the figures above. Click to view full size.'
                                    : 'The receipt you uploaded with this rental. Click to view full size.'}
                            </p>
                        </>
                    ) : (
                        <p className="rounded-lg border border-dashed border-gray-300 p-4 text-sm text-gray-500 dark:border-gray-600 dark:text-gray-400">
                            {payment.payment_intent_id
                                ? 'Paid through the GCash checkout, so there is no screenshot. The reference above came from GCash.'
                                : 'No receipt image on file. This rental was placed before receipts were kept, so only the reference number was saved.'}
                        </p>
                    )}
                </div>
            )}

            <PaymentReviewPanel payment={payment} audience={audience} actions={reviewActions} />
        </div>
    );
}

export default PaymentDetailsCard;
