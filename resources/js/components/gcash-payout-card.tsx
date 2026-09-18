import { type ReactNode } from 'react';
import { QrCode, Send, Smartphone } from 'lucide-react';

/**
 * "Scan to Pay" for money going OUT — paying a supplier.
 *
 * The mirror image of GcashScanToPay: that card shows our own QR so a customer
 * can pay us, while this one shows the supplier's QR so staff can pay them.
 * Showing our QR here would have staff paying our own account.
 *
 * The QR is a data URI held on the supplier record, because uploaded files do
 * not survive on the read-only filesystem this app runs on.
 */

interface Props {
    payeeName: string;
    amount?: number;
    /** The supplier's GCash QR as a data URI, when one has been saved. */
    qrDataUrl?: string | null;
    /** The supplier's GCash number, shown so staff can pay without a QR. */
    gcashNumber?: string | null;
    footer?: ReactNode;
}

export function GcashPayoutCard({ payeeName, amount, qrDataUrl, gcashNumber, footer }: Props) {
    return (
        <div className="rounded-2xl border border-blue-200 dark:border-blue-900 bg-white dark:bg-gray-800 overflow-hidden">
            <div className="bg-gradient-to-br from-[#2f8ef2] via-[#1170e0] to-[#0a4aa0] px-5 py-4 text-center">
                <div className="flex items-center justify-center gap-2 mb-1">
                    <span className="w-6 h-6 rounded-full bg-white text-[#0b57c6] font-bold text-sm flex items-center justify-center">G</span>
                    <span className="text-white font-bold text-lg">GCash</span>
                </div>
                <p className="text-white font-extrabold tracking-wide uppercase text-xl">Scan to Pay Supplier</p>
                <p className="text-blue-50 text-sm mt-0.5">{payeeName}</p>
            </div>

            <div className="p-5 flex flex-col items-center gap-4">
                <span className="inline-flex items-center gap-2 rounded-full bg-blue-50 dark:bg-blue-900/40 text-[#0b57c6] dark:text-blue-300 px-4 py-1.5 text-sm font-semibold">
                    <Send className="w-4 h-4" />
                    You are sending payment
                </span>

                {typeof amount === 'number' && amount > 0 && (
                    <p className="text-2xl font-extrabold text-gray-900 dark:text-gray-100">
                        ₱{amount.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </p>
                )}

                {qrDataUrl ? (
                    <img
                        src={qrDataUrl}
                        alt={`GCash QR code for ${payeeName}`}
                        className="w-full max-w-[232px] rounded-2xl border border-gray-200 dark:border-gray-700 bg-white p-2 object-contain"
                    />
                ) : (
                    <div className="w-full max-w-[232px] aspect-square rounded-2xl border-2 border-dashed border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-900 flex flex-col items-center justify-center gap-2 p-4 text-center">
                        <QrCode className="w-10 h-10 text-gray-400 dark:text-gray-500" />
                        <p className="text-xs font-semibold text-gray-600 dark:text-gray-300">
                            No GCash QR saved for this supplier
                        </p>
                        <p className="text-[11px] text-gray-500 dark:text-gray-400 leading-snug">
                            Add it under Suppliers → Edit → GCash Details, then it shows up here.
                        </p>
                    </div>
                )}

                {gcashNumber && (
                    <div className="w-full rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 px-3 py-2 text-center">
                        <p className="text-[11px] uppercase tracking-wide text-gray-500 dark:text-gray-400">Send to</p>
                        <p className="flex items-center justify-center gap-1.5 font-mono text-sm font-semibold text-gray-800 dark:text-gray-100">
                            <Smartphone className="w-3.5 h-3.5" />
                            {gcashNumber}
                        </p>
                    </div>
                )}

                <p className="text-xs text-center text-gray-500 dark:text-gray-400 leading-snug">
                    Scan with your GCash app and send the payment, then upload the receipt so the
                    reference number can be recorded.
                </p>

                {footer && <div className="w-full">{footer}</div>}
            </div>
        </div>
    );
}

export default GcashPayoutCard;
