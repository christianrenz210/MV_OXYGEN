import { useEffect, useRef, useState } from 'react';
import { usePage } from '@inertiajs/react';
import { QrCode, CheckCircle2, Lock } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AirwallexGcashPayment } from '@/components/airwallex-gcash-payment';
import { GcashScanToPay } from '@/components/gcash-scan-to-pay';
import { GcashReceiptUpload } from '@/components/gcash-receipt-upload';
import { GcashPayoutCard } from '@/components/gcash-payout-card';

/**
 * The one GCash payment control used everywhere money changes hands — customer
 * checkout, customer balance payment, cashier POS and the admin deposit and
 * payment forms all render this, so the flow and the checks are identical.
 *
 * Two ways a reference is produced, never by typing it:
 *   1. The payment gateway confirms the payment and hands back its intent id.
 *   2. The gateway isn't configured, so the payer uploads a receipt screenshot
 *      and OCR reads the reference out of it (verifying merchant, amount and
 *      date along the way).
 *
 * Either way, no reference means no verified payment, and the caller must
 * refuse to submit.
 */

interface Props {
    /** Amount being collected. The QR is generated for exactly this figure. */
    amount: number;
    /** The verified reference, owned by the parent form. */
    value: string;
    /** Receives the reference, or '' whenever verification fails or is reset. */
    onChange: (reference: string) => void;
    /** Validation message from the parent form. */
    error?: string;
    /** Opens the QR the moment GCash is chosen. */
    autoOpen?: boolean;
    /** Wording for whoever is looking at the screen. */
    audience?: 'customer' | 'staff';
    /**
     * 'collect' — money coming in, so a QR is offered for the payer to scan.
     * 'record'  — money already sent out (a supplier payment), so there is
     *             nothing to scan and only the receipt is read.
     */
    mode?: 'collect' | 'record';
    /**
     * Names expected as the recipient on the receipt. Defaults to this
     * business; an outgoing payment must pass the payee's name instead.
     */
    merchantKeywords?: string[];
    /** Reject a receipt naming someone else, rather than warning. */
    enforceMerchant?: boolean;
    /** Receives the uploaded receipt screenshot (null when cleared), to keep as proof. */
    onReceiptFile?: (file: File | null) => void;
    /** Who is being paid, for 'record' mode — their name, QR and GCash number. */
    payee?: {
        name?: string;
        qrDataUrl?: string | null;
        gcashNumber?: string | null;
    };
}

interface GcashSharedProps {
    gcash?: {
        merchantKeywords?: string[];
        enforceMerchant?: boolean;
    };
    [key: string]: unknown;
}

export function GcashPaymentField({
    amount,
    value,
    onChange,
    error,
    autoOpen = true,
    audience = 'customer',
    mode = 'collect',
    merchantKeywords,
    enforceMerchant,
    payee,
    onReceiptFile,
}: Props) {
    const { props } = usePage<GcashSharedProps>();
    const expectedNames = merchantKeywords ?? props.gcash?.merchantKeywords ?? [];
    const mustMatchName = enforceMerchant ?? props.gcash?.enforceMerchant ?? false;

    const [showQr, setShowQr] = useState(false);
    // Falls back to the manual receipt flow when the gateway isn't configured.
    const [onlineAvailable, setOnlineAvailable] = useState(true);
    const [paidOnline, setPaidOnline] = useState(false);
    // The receipt upload opens only after "I've paid" on the QR, so a
    // screenshot cannot be sent before the payment it is supposed to prove.
    // A new amount is a new payment, so it locks again.
    const [saysPaid, setSaysPaid] = useState(false);
    const firstAmount = useRef(true);
    useEffect(() => {
        if (firstAmount.current) {
            firstAmount.current = false;
            return;
        }
        // The receipt read for the old amount no longer proves this one.
        setSaysPaid(false);
        if (!paidOnline) {
            onChange('');
            onReceiptFile?.(null);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [amount]);

    // This component only mounts once GCash is selected, so mounting with a
    // known amount is the moment to show the QR.
    useEffect(() => {
        if (mode === 'collect' && autoOpen && amount > 0) {
            setShowQr(true);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const forStaff = audience === 'staff';

    // Money going out: the QR belongs to the payee, not to us, and there is no
    // gateway to confirm it — but the flow is otherwise the same as collecting.
    if (mode === 'record') {
        return (
            <div className="space-y-3">
                <button
                    type="button"
                    onClick={() => setShowQr(true)}
                    className="w-full flex items-center justify-center gap-2 rounded-lg border border-blue-300 dark:border-blue-800 bg-blue-50 dark:bg-blue-900/30 px-4 py-3 text-sm font-semibold text-[#0b57c6] dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors"
                >
                    <QrCode className="w-4 h-4" />
                    Show {payee?.name ? `${payee.name}'s` : "supplier's"} GCash QR
                </button>

                <div>
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                        GCash Reference Number *
                    </label>
                    <GcashReceiptUpload
                        onReferenceDetected={onChange}
                        merchantKeywords={expectedNames}
                        enforceMerchant={mustMatchName}
                        expectedAmount={amount}
                    />
                    {error && <p className="mt-2 text-sm text-red-600 dark:text-red-400">{error}</p>}
                </div>

                <Dialog open={showQr} onOpenChange={setShowQr}>
                    <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto p-0 gap-0">
                        <DialogHeader className="sr-only">
                            <DialogTitle>Pay the supplier with GCash</DialogTitle>
                            <DialogDescription>
                                Scan the supplier's QR code with your GCash app, then upload the receipt.
                            </DialogDescription>
                        </DialogHeader>
                        <GcashPayoutCard
                            payeeName={payee?.name ?? 'Supplier'}
                            amount={amount}
                            qrDataUrl={payee?.qrDataUrl}
                            gcashNumber={payee?.gcashNumber}
                            footer={
                                <button
                                    type="button"
                                    onClick={() => setShowQr(false)}
                                    className="w-full rounded-lg bg-[#0b57c6] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0a4aa0] transition-colors"
                                >
                                    Paid — upload the receipt
                                </button>
                            }
                        />
                    </DialogContent>
                </Dialog>
            </div>
        );
    }

    return (
        <div className="space-y-3">
            <button
                type="button"
                onClick={() => setShowQr(true)}
                className="w-full flex items-center justify-center gap-2 rounded-lg border border-blue-300 dark:border-blue-800 bg-blue-50 dark:bg-blue-900/30 px-4 py-3 text-sm font-semibold text-[#0b57c6] dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors"
            >
                <QrCode className="w-4 h-4" />
                {forStaff ? 'Show GCash QR to customer' : 'Show GCash QR to pay'}
            </button>

            <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                    {paidOnline ? 'GCash Payment' : 'GCash Reference Number *'}
                </label>

                {paidOnline ? (
                    <div className="flex items-start gap-2 rounded-lg border border-green-200 dark:border-green-900 bg-green-50 dark:bg-green-900/25 px-3 py-3">
                        <CheckCircle2 className="w-5 h-5 text-green-600 dark:text-green-400 flex-none mt-0.5" />
                        <div className="min-w-0">
                            <p className="text-sm font-semibold text-green-800 dark:text-green-300">
                                Payment confirmed by GCash
                            </p>
                            <p className="font-mono text-xs text-gray-600 dark:text-gray-400 break-all mt-0.5">
                                {value}
                            </p>
                        </div>
                    </div>
                ) : !onlineAvailable && saysPaid ? (
                    <GcashReceiptUpload
                        onReferenceDetected={onChange}
                        onFileSelected={onReceiptFile}
                        merchantKeywords={expectedNames}
                        enforceMerchant={mustMatchName}
                        expectedAmount={amount}
                    />
                ) : !onlineAvailable ? (
                    <button
                        type="button"
                        onClick={() => setShowQr(true)}
                        className="w-full rounded-lg border-2 border-dashed border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-900/40 px-4 py-6 text-center"
                    >
                        <Lock className="mx-auto mb-2 h-5 w-5 text-gray-400" />
                        <span className="block text-sm font-semibold text-gray-700 dark:text-gray-200">Pay first, then upload your receipt</span>
                        <span className="mt-1 block text-xs text-gray-500 dark:text-gray-400">
                            {forStaff
                                ? 'Show the GCash QR, and tap "Paid — upload the receipt" once the customer has paid.'
                                : `Open the GCash QR, pay, then tap "I've paid — upload my receipt" to upload the screenshot here.`}
                        </span>
                    </button>
                ) : (
                    <p className="text-sm text-gray-500 dark:text-gray-400">
                        {forStaff
                            ? 'Open the QR above for the customer — this fills in on its own once GCash confirms the payment.'
                            : 'Open the GCash QR above and complete your payment — this fills in automatically once GCash confirms it.'}
                    </p>
                )}

                {error && <p className="mt-2 text-sm text-red-600 dark:text-red-400">{error}</p>}
            </div>

            <Dialog open={showQr} onOpenChange={setShowQr}>
                <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto p-0 gap-0">
                    <DialogHeader className="sr-only">
                        <DialogTitle>Pay with GCash</DialogTitle>
                        <DialogDescription>
                            Scan the QR code with the GCash app, then upload the receipt screenshot.
                        </DialogDescription>
                    </DialogHeader>

                    <AirwallexGcashPayment
                        amount={amount}
                        onUnavailable={() => setOnlineAvailable(false)}
                        onPaid={(intentId) => {
                            setPaidOnline(true);
                            onChange(intentId);
                        }}
                        fallback={
                            <GcashScanToPay
                                amount={amount}
                                footer={
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setSaysPaid(true);
                                            setShowQr(false);
                                        }}
                                        className="w-full rounded-lg bg-[#0b57c6] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0a4aa0] transition-colors"
                                    >
                                        {forStaff ? "Paid — upload the receipt" : "I've paid — upload my receipt"}
                                    </button>
                                }
                            />
                        }
                    />

                    {paidOnline && (
                        <div className="p-4 pt-0">
                            <button
                                type="button"
                                onClick={() => setShowQr(false)}
                                className="w-full rounded-lg bg-green-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-green-700 transition-colors"
                            >
                                Continue
                            </button>
                        </div>
                    )}
                </DialogContent>
            </Dialog>
        </div>
    );
}

export default GcashPaymentField;
