import { useState, type ReactNode } from 'react';
import { QrCode, CreditCard, ClipboardList } from 'lucide-react';

/**
 * GCash "Scan to Pay" card shown when a customer chooses GCash.
 *
 * The QR is a static image: GCash cannot notify this system when a payment
 * lands, so the customer still submits the reference number and staff verify
 * it against the GCash app.
 *
 * The QR lives at public/gcash-qr-code.jpg (same image the cashier POS shows).
 * Replace that file to change the account everywhere at once.
 */
export function GcashScanToPay({ amount, footer }: { amount?: number; footer?: ReactNode }) {
    const [qrMissing, setQrMissing] = useState(false);

    return (
        <div className="rounded-2xl border border-blue-200 dark:border-blue-900 bg-white dark:bg-gray-800 overflow-hidden">
            <div className="bg-gradient-to-br from-[#2f8ef2] via-[#1170e0] to-[#0a4aa0] px-5 py-4 text-center">
                <div className="flex items-center justify-center gap-2 mb-1">
                    <span className="w-6 h-6 rounded-full bg-white text-[#0b57c6] font-bold text-sm flex items-center justify-center">G</span>
                    <span className="text-white font-bold text-lg">GCash</span>
                </div>
                <p className="text-white font-extrabold tracking-wide uppercase text-xl">Scan to Pay</p>
                <p className="text-blue-50 text-sm mt-0.5">MV Oxygen Trading System</p>
            </div>

            <div className="p-5 flex flex-col items-center gap-4">
                <span className="inline-flex items-center gap-2 rounded-full bg-blue-50 dark:bg-blue-900/40 text-[#0b57c6] dark:text-blue-300 px-4 py-1.5 text-sm font-semibold">
                    <CreditCard className="w-4 h-4" />
                    Pay via GCash
                </span>

                {qrMissing ? (
                    <div className="w-full max-w-[232px] aspect-square rounded-2xl border-2 border-dashed border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-900 flex flex-col items-center justify-center gap-2 p-4 text-center">
                        <QrCode className="w-10 h-10 text-gray-400 dark:text-gray-500" />
                        <p className="text-xs font-semibold text-gray-600 dark:text-gray-300">QR code not set up yet</p>
                        <p className="text-[11px] text-gray-500 dark:text-gray-400 leading-snug">
                            Save it from the GCash app (Profile → QR Code) as
                            <span className="font-mono"> public/gcash-qr-code.jpg</span>
                        </p>
                    </div>
                ) : (
                    <img
                        src="/gcash-qr-code.jpg"
                        alt="GCash QR code for MV Oxygen Trading System"
                        className="w-full max-w-[232px] aspect-square object-contain rounded-2xl border border-gray-200 dark:border-gray-700 bg-white p-2"
                        onError={() => setQrMissing(true)}
                    />
                )}

                {amount !== undefined && amount > 0 && (
                    <div className="text-center">
                        <p className="text-xs text-gray-500 dark:text-gray-400">Amount to send</p>
                        <p className="text-2xl font-bold text-gray-800 dark:text-gray-100">
                            ₱{amount.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </p>
                    </div>
                )}

                <div className="w-full border-t border-dashed border-gray-200 dark:border-gray-700" />

                <div className="w-full">
                    <p className="text-[11px] uppercase tracking-widest text-gray-400 dark:text-gray-500 font-semibold text-center mb-2">
                        How to pay
                    </p>
                    <ol className="space-y-2">
                        {[
                            <>Open the <b className="text-gray-800 dark:text-gray-100">GCash app</b> and tap <b className="text-gray-800 dark:text-gray-100">Scan QR</b>.</>,
                            <>Point your camera at the QR code above until it is recognized.</>,
                            <>Enter the amount, confirm the merchant name, then tap <b className="text-gray-800 dark:text-gray-100">Pay</b>.</>,
                            <>Copy the <b className="text-gray-800 dark:text-gray-100">reference number</b> from your GCash receipt and enter it below.</>,
                        ].map((step, i) => (
                            <li key={i} className="flex items-start gap-2.5 text-sm text-gray-600 dark:text-gray-400 leading-snug">
                                <span className="flex-none w-5 h-5 rounded-full bg-blue-50 dark:bg-blue-900/40 text-[#0b57c6] dark:text-blue-300 text-[11px] font-mono flex items-center justify-center mt-0.5">
                                    {i + 1}
                                </span>
                                <span>{step}</span>
                            </li>
                        ))}
                    </ol>
                </div>

                <div className="w-full flex items-start gap-2 rounded-lg bg-amber-50 dark:bg-amber-900/25 border border-amber-200 dark:border-amber-900 px-3 py-2">
                    <ClipboardList className="w-4 h-4 text-amber-600 dark:text-amber-400 flex-none mt-0.5" />
                    <p className="text-xs text-amber-800 dark:text-amber-300 leading-snug">
                        Your payment is confirmed once staff verify the reference number against the GCash account.
                    </p>
                </div>

                {footer}
            </div>
        </div>
    );
}

export default GcashScanToPay;
