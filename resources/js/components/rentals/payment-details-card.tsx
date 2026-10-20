import { CreditCard, Receipt, X } from 'lucide-react';
import { useState } from 'react';
import { storageUrl } from '@/utils/storage';

export interface PaymentDetails {
    payment_method?: string | null;
    payment_type?: string | null;
    amount_paid?: number | string | null;
    cash_amount?: number | string | null;
    reference_number?: string | null;
    payment_receipt?: string | null;
    payment_intent_id?: string | null;
}

export interface BillingSummary {
    total_amount: number;
    amount_paid: number;
    outstanding_balance: number;
    payment_status: 'unpaid' | 'partially_paid' | 'fully_paid';
}

const peso = (n: number | string | null | undefined) =>
    `₱${Number(n ?? 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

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
export function PaymentDetailsCard({ payment, billing, audience = 'staff' }: { payment: PaymentDetails; billing?: BillingSummary | null; audience?: 'staff' | 'customer' }) {
    const [zoom, setZoom] = useState(false);
    const isGcash = payment.payment_method === 'gcash';
    const receiptUrl = payment.payment_receipt ? storageUrl(payment.payment_receipt) : null;
    const status = billing ? STATUS[billing.payment_status] : null;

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
                        <p className="text-xs text-gray-500 dark:text-gray-400">Paid</p>
                        <p className="font-semibold text-green-700 dark:text-green-400">{peso(billing.amount_paid)}</p>
                    </div>
                    <div>
                        <p className="text-xs text-gray-500 dark:text-gray-400">Balance</p>
                        <p className={`font-semibold ${billing.outstanding_balance > 0 ? 'text-red-600 dark:text-red-400' : 'text-gray-900 dark:text-gray-100'}`}>
                            {peso(billing.outstanding_balance)}
                        </p>
                    </div>
                </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                    <label className="text-sm font-medium text-gray-500 dark:text-gray-400">Payment Method</label>
                    <p className="text-gray-800 dark:text-gray-100">{isGcash ? 'GCash' : payment.payment_method === 'cash' ? 'Cash' : '—'}</p>
                </div>
                <div>
                    <label className="text-sm font-medium text-gray-500 dark:text-gray-400">Payment Type</label>
                    <p className="text-gray-800 dark:text-gray-100">{payment.payment_type === 'full' ? 'Full payment' : payment.payment_type === 'partial' ? 'Partial payment' : '—'}</p>
                </div>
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
                    <div>
                        <label className="text-sm font-medium text-gray-500 dark:text-gray-400">Cash to Bring</label>
                        <p className="text-gray-800 dark:text-gray-100">{payment.cash_amount ? peso(payment.cash_amount) : '—'}</p>
                    </div>
                )}
            </div>

            {isGcash && (
                <div className="mt-5">
                    <label className="mb-2 flex items-center gap-1.5 text-sm font-medium text-gray-500 dark:text-gray-400">
                        <Receipt className="h-4 w-4" /> Uploaded GCash Receipt
                    </label>
                    {receiptUrl ? (
                        <>
                            <button type="button" onClick={() => setZoom(true)} className="block overflow-hidden rounded-lg border border-gray-200 dark:border-gray-700" title="View full size">
                                <img src={receiptUrl} alt="GCash receipt" className="max-h-80 w-auto object-contain" />
                            </button>
                            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                                {audience === 'staff'
                                    ? 'Check that the amount and reference on the receipt match the figures above before approving.'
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

            {zoom && receiptUrl && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" onClick={() => setZoom(false)}>
                    <button type="button" className="absolute right-4 top-4 text-white" aria-label="Close">
                        <X className="h-7 w-7" />
                    </button>
                    <img src={receiptUrl} alt="GCash receipt, full size" className="max-h-[92vh] max-w-full object-contain" />
                </div>
            )}
        </div>
    );
}

export default PaymentDetailsCard;
