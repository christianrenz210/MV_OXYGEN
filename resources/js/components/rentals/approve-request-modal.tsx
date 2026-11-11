import { CheckCircle, X } from 'lucide-react';
import { paymentTypeLabel } from '@/lib/payment-type';

/** What the customer pays on delivery or pickup, as they chose it (RentalRequest::collection()). */
export interface Collection {
    method: 'cash' | 'gcash';
    amount: number;
    cash_amount: number | null;
    change: number;
    collect: number;
    balance_later: number;
}

/** The parts of a rental request the Approve summary reads. */
export interface ApprovableRequest {
    minimum_release_payment: number;
    payment_type?: string | null;
    amount_paid?: number | string | null;
    reference_number?: string | null;
    rental_charge?: number | string | null;
    security_deposit?: number | string | null;
    delivery_fee?: number | string | null;
    /** VAT in the total (RentalRequest::getVatAmountAttribute); none on requests made before VAT. */
    vat_amount?: number | null;
    estimated_total?: number | string | null;
    fulfillment_method?: 'delivery' | 'pickup' | null;
}

const peso = (value: number | string | null | undefined) =>
    new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', minimumFractionDigits: 2 }).format(Number(value ?? 0));

/**
 * Approve Request, from the rentals list and from one request's page: the
 * payment as the customer chose it (Full Payment or Deposit, cash to collect
 * or GCash, balance after it), to check before approving. Nothing is typed
 * again here; the server approves with the request's own payment.
 */
export function ApproveRequestModal({
    request,
    collection,
    approving,
    onConfirm,
    onClose,
}: {
    request: ApprovableRequest;
    collection: Collection | null | undefined;
    approving: boolean;
    onConfirm: () => void;
    onClose: () => void;
}) {
    const hasDeposit = Number(request.security_deposit) > 0;
    // Paid by Deposit the deposit covers the rental: show only what is paid now.
    const byDeposit = request.payment_type === 'deposit';
    const contentVat = byDeposit ? Math.min(Number(request.rental_charge ?? 0) * 0.12, Number(request.vat_amount ?? 0)) : 0;
    const upfrontVat = byDeposit ? Math.max(Number(request.vat_amount ?? 0) - contentVat, 0) : Number(request.vat_amount ?? 0);

    return (
        <div className="fixed inset-0 bg-black/30 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={() => !approving && onClose()}>
            <div className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl p-6 w-full max-w-md max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
                <div className="flex items-center justify-between gap-3 mb-4">
                    <h3 className="text-xl font-bold text-gray-800 dark:text-gray-100 flex items-center">
                        <CheckCircle className="w-5 h-5 mr-2 text-green-600" />
                        Approve Request
                    </h3>
                    <button onClick={onClose} disabled={approving} className="text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300">
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <div className="space-y-4 text-sm">
                    <div className="flex items-center justify-between gap-3">
                        <span className="text-gray-600 dark:text-gray-400">Payment Type</span>
                        <span className="rounded-full bg-blue-100 px-3 py-1 font-semibold text-blue-700 dark:bg-blue-900/40 dark:text-blue-300">
                            {paymentTypeLabel(
                                request.payment_type ?? 'full',
                                collection?.balance_later ?? Number(request.estimated_total ?? 0) - Number(request.amount_paid ?? 0),
                            )}
                        </span>
                    </div>

                    {request.estimated_total != null && (
                        <dl className="space-y-1.5 rounded-lg border border-gray-200 p-3 dark:border-gray-700">
                            {!byDeposit && Number(request.rental_charge) > 0 && (
                                <div className="flex justify-between gap-3">
                                    <dt className="text-gray-600 dark:text-gray-400">{hasDeposit ? 'Content' : 'Rental Charge'}</dt>
                                    <dd className="font-medium">{peso(request.rental_charge)}</dd>
                                </div>
                            )}
                            {hasDeposit && (
                                <div className="flex justify-between gap-3">
                                    <dt className="text-gray-600 dark:text-gray-400">Tank Deposit <span className="text-xs">(refundable)</span></dt>
                                    <dd className="font-medium">{peso(request.security_deposit)}</dd>
                                </div>
                            )}
                            <div className="flex justify-between gap-3">
                                <dt className="text-gray-600 dark:text-gray-400">Delivery Fee</dt>
                                <dd className="font-medium">{peso(request.delivery_fee)}</dd>
                            </div>
                            {(byDeposit ? upfrontVat : Number(request.vat_amount ?? 0)) > 0 && (
                                <div className="flex justify-between gap-3">
                                    <dt className="text-gray-600 dark:text-gray-400">VAT (12%)</dt>
                                    <dd className="font-medium">{peso(byDeposit ? upfrontVat : request.vat_amount)}</dd>
                                </div>
                            )}
                            <div className="flex justify-between gap-3 border-t border-gray-200 pt-1.5 font-semibold dark:border-gray-700">
                                <dt>{byDeposit ? 'Amount to Pay Now' : 'Total'}</dt>
                                <dd>{peso(byDeposit ? request.amount_paid : request.estimated_total)}</dd>
                            </div>
                            {byDeposit && <p className="text-xs text-gray-500 dark:text-gray-400">The deposit covers this rental — nothing more to collect.</p>}
                        </dl>
                    )}

                    {collection && (
                        <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-blue-900 dark:border-blue-800 dark:bg-blue-900/20 dark:text-blue-200">
                            {collection.method === 'gcash' ? (
                                <>
                                    <p className="font-semibold">Paid via GCash: {peso(collection.amount)}</p>
                                    {request.reference_number && <p className="text-xs">Reference {request.reference_number}</p>}
                                </>
                            ) : (
                                <>
                                    <p className="font-semibold">
                                        {request.fulfillment_method === 'pickup' ? 'Collect at the counter on pickup' : 'Rider collects on delivery'}:{' '}
                                        <span className="text-base">{peso(collection.collect)}</span> cash
                                    </p>
                                    {collection.cash_amount !== null && (
                                        <p className="text-xs">
                                            Customer gives {peso(collection.cash_amount)} · change {peso(collection.change)}
                                        </p>
                                    )}
                                </>
                            )}
                            <div className="mt-2 flex justify-between border-t border-blue-200 pt-2 font-semibold dark:border-blue-800">
                                <span>Balance after this payment</span>
                                <span>{peso(collection.balance_later)}</span>
                            </div>
                            {collection.balance_later > 0 && request.payment_type === 'deposit' && <p className="mt-1 text-xs">The content charge, paid once the tank is delivered.</p>}
                            {collection.balance_later > 0 && request.payment_type === 'partial' && <p className="mt-1 text-xs">The rest of the total, paid later.</p>}
                        </div>
                    )}

                    {Number(request.amount_paid ?? 0) < request.minimum_release_payment && (
                        <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-800 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-300">
                            This request's payment is below the {peso(request.minimum_release_payment)} needed before the tank can be released.
                        </p>
                    )}

                    <div className="flex flex-col-reverse sm:flex-row gap-3 pt-2">
                        <button
                            onClick={onClose}
                            disabled={approving}
                            className="flex-1 px-4 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 transition-colors dark:bg-gray-700 dark:text-gray-200 dark:hover:bg-gray-600"
                        >
                            Cancel
                        </button>
                        <button
                            onClick={onConfirm}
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
    );
}
