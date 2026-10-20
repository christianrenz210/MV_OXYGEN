import { useRef, useState } from 'react';
import { Upload, Loader2, CheckCircle2, AlertTriangle, X } from 'lucide-react';
import {
    looksLikeGcashReceipt, mentionsMerchant, extractGcashReference,
    extractAmount, extractDate, ageInDays, amountsMatch,
} from '@/utils/gcash-receipt';

/**
 * Reads a GCash receipt screenshot in the browser and pulls out the reference
 * number. Nothing is uploaded — only the extracted reference is submitted.
 *
 * No reference found means no reference is set on the form, so the payment
 * cannot be submitted.
 */

type Status = 'idle' | 'reading' | 'found' | 'found-unverified' | 'found-unrecognized' | 'not-found' | 'wrong-merchant' | 'wrong-amount' | 'stale' | 'error';

interface Props {
    /** Called with the detected reference, or '' when detection fails. */
    onReferenceDetected: (reference: string) => void;
    /** Names that identify this business on a receipt. */
    merchantKeywords?: string[];
    /** Reject receipts that don't name this business, rather than warning. */
    enforceMerchant?: boolean;
    /** Amount the customer is paying; the receipt must show this figure. */
    expectedAmount?: number;
    /** Receipts older than this many days are rejected. */
    maxAgeDays?: number;
    /** The chosen screenshot itself (null on reset), for forms that keep it as proof. */
    onFileSelected?: (file: File | null) => void;
}

export function GcashReceiptUpload({
    onReferenceDetected,
    merchantKeywords = [],
    enforceMerchant = false,
    expectedAmount = 0,
    maxAgeDays = 7,
    onFileSelected,
}: Props) {
    const [status, setStatus] = useState<Status>('idle');
    const [progress, setProgress] = useState(0);
    const [reference, setReference] = useState('');
    const [previewUrl, setPreviewUrl] = useState<string | null>(null);
    const [errorMessage, setErrorMessage] = useState('');
    const [detail, setDetail] = useState('');
    const inputRef = useRef<HTMLInputElement>(null);

    const reset = () => {
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setPreviewUrl(null);
        setStatus('idle');
        setProgress(0);
        setReference('');
        setErrorMessage('');
        setDetail('');
        onReferenceDetected('');
        onFileSelected?.(null);
        if (inputRef.current) inputRef.current.value = '';
    };

    const handleFile = async (file: File) => {
        onFileSelected?.(file);
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setPreviewUrl(URL.createObjectURL(file));
        setStatus('reading');
        setProgress(0);
        setReference('');
        setErrorMessage('');
        setDetail('');
        onReferenceDetected('');

        try {
            const { default: Tesseract } = await import('tesseract.js');
            const result = await Tesseract.recognize(file, 'eng', {
                logger: (m: { status: string; progress: number }) => {
                    if (m.status === 'recognizing text') {
                        setProgress(Math.round(m.progress * 100));
                    }
                },
            });

            const text = result.data.text ?? '';

            // Whether OCR could read this well enough to trust what it says. A
            // genuine receipt often fails here (dark mode, a stylised logo, a
            // rescaled screenshot), so this decides how much weight the other
            // checks carry — it no longer rejects the upload on its own.
            const recognised = looksLikeGcashReceipt(text);

            // Without a reference there is nothing to record, whatever else we read.
            const detected = extractGcashReference(text);
            if (!detected) {
                setStatus('not-found');
                onReferenceDetected('');
                return;
            }

            setReference(detected);

            // When the text came through clearly, hold the receipt to every check.
            // When it didn't, the amount and date we read are just as unreliable as
            // the missing "GCash" marker, so rejecting on them would turn one bad
            // read into a refusal the customer cannot do anything about.
            if (recognised) {
                const receiptAmount = extractAmount(text);
                if (expectedAmount > 0 && receiptAmount !== null && !amountsMatch(receiptAmount, expectedAmount)) {
                    setDetail(
                        `Receipt shows ₱${receiptAmount.toLocaleString('en-PH', { minimumFractionDigits: 2 })}, ` +
                        `but this payment is ₱${expectedAmount.toLocaleString('en-PH', { minimumFractionDigits: 2 })}.`
                    );
                    setStatus('wrong-amount');
                    onReferenceDetected('');
                    return;
                }

                // An old receipt is almost always one being reused.
                const receiptDate = extractDate(text);
                if (receiptDate) {
                    const age = ageInDays(receiptDate);
                    if (age > maxAgeDays) {
                        setDetail(`This receipt is ${age} days old. Upload the receipt for a payment made for this order.`);
                        setStatus('stale');
                        onReferenceDetected('');
                        return;
                    }
                }
            }

            const addressedToUs = mentionsMerchant(text, merchantKeywords);

            if (!recognised) {
                // Accepted, but say plainly that nothing could be confirmed.
                setStatus('found-unrecognized');
                onReferenceDetected(detected);
            } else if (addressedToUs) {
                setStatus('found');
                onReferenceDetected(detected);
            } else if (enforceMerchant) {
                setStatus('wrong-merchant');
                onReferenceDetected('');
            } else {
                setStatus('found-unverified');
                onReferenceDetected(detected);
            }
        } catch {
            setStatus('error');
            setErrorMessage('Could not read the image. Please try again or use a different screenshot.');
            onReferenceDetected('');
        }
    };

    return (
        <div className="space-y-3">
            <input
                ref={inputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleFile(file);
                }}
            />

            {status === 'idle' ? (
                <button
                    type="button"
                    onClick={() => inputRef.current?.click()}
                    className="w-full rounded-lg border-2 border-dashed border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-900 px-4 py-6 flex flex-col items-center gap-2 hover:border-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-colors"
                >
                    <Upload className="w-7 h-7 text-gray-400 dark:text-gray-500" />
                    <span className="text-sm font-semibold text-gray-700 dark:text-gray-200">
                        Upload your GCash receipt screenshot
                    </span>
                    <span className="text-xs text-gray-500 dark:text-gray-400 text-center">
                        We read the reference number from the image — the screenshot is not uploaded or stored.
                    </span>
                </button>
            ) : (
                <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-3">
                    <div className="flex items-start gap-3">
                        {previewUrl && (
                            <img
                                src={previewUrl}
                                alt="GCash receipt preview"
                                className="w-16 h-16 object-cover rounded-md border border-gray-200 dark:border-gray-700 flex-none"
                            />
                        )}

                        <div className="flex-1 min-w-0">
                            {status === 'reading' && (
                                <div className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-200">
                                    <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                                    Reading receipt… {progress}%
                                </div>
                            )}

                            {status === 'found' && (
                                <div className="flex items-start gap-2">
                                    <CheckCircle2 className="w-4 h-4 text-green-600 dark:text-green-400 flex-none mt-0.5" />
                                    <div className="min-w-0">
                                        <p className="text-sm font-semibold text-green-800 dark:text-green-300">
                                            Receipt verified
                                        </p>
                                        <p className="font-mono text-base text-gray-800 dark:text-gray-100 break-all">{reference}</p>
                                        <p className="text-xs text-green-700 dark:text-green-400 mt-0.5">
                                            Paid to MV Oxygen Trading · amount and date check out
                                        </p>
                                    </div>
                                </div>
                            )}

                            {status === 'found-unverified' && (
                                <div className="flex items-start gap-2">
                                    <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 flex-none mt-0.5" />
                                    <div className="min-w-0">
                                        <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">
                                            Reference found — recipient not confirmed
                                        </p>
                                        <p className="font-mono text-base text-gray-800 dark:text-gray-100 break-all">{reference}</p>
                                        <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">
                                            We could not confirm this receipt was paid to MV Oxygen Trading. Staff will
                                            verify it before your order is processed.
                                        </p>
                                    </div>
                                </div>
                            )}

                            {status === 'found-unrecognized' && (
                                <div className="flex items-start gap-2">
                                    <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 flex-none mt-0.5" />
                                    <div className="min-w-0">
                                        <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">
                                            Reference found — receipt could not be verified
                                        </p>
                                        <p className="font-mono text-base text-gray-800 dark:text-gray-100 break-all">{reference}</p>
                                        <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">
                                            We could not read this clearly enough to confirm it is a GCash receipt, who it
                                            was paid to, or the amount. Check the reference above is correct — staff will
                                            verify this payment before your order is processed.
                                        </p>
                                        <p className="text-xs text-amber-700 dark:text-amber-400 mt-1">
                                            A clearer screenshot (light mode, uncropped, not forwarded through chat)
                                            usually reads correctly.
                                        </p>
                                    </div>
                                </div>
                            )}

                            {status === 'wrong-merchant' && (
                                <div className="flex items-start gap-2">
                                    <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 flex-none mt-0.5" />
                                    <div>
                                        <p className="text-sm font-semibold text-red-700 dark:text-red-300">
                                            This payment was not sent to MV Oxygen Trading
                                        </p>
                                        <p className="text-xs text-red-600 dark:text-red-400 mt-0.5">
                                            The receipt names a different recipient, so it cannot be used for this order.
                                            Pay using the GCash QR above and upload that receipt instead.
                                        </p>
                                    </div>
                                </div>
                            )}

                            {status === 'wrong-amount' && (
                                <div className="flex items-start gap-2">
                                    <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 flex-none mt-0.5" />
                                    <div>
                                        <p className="text-sm font-semibold text-red-700 dark:text-red-300">
                                            Receipt amount does not match
                                        </p>
                                        <p className="text-xs text-red-600 dark:text-red-400 mt-0.5">{detail}</p>
                                    </div>
                                </div>
                            )}

                            {status === 'stale' && (
                                <div className="flex items-start gap-2">
                                    <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 flex-none mt-0.5" />
                                    <div>
                                        <p className="text-sm font-semibold text-red-700 dark:text-red-300">
                                            This receipt is too old
                                        </p>
                                        <p className="text-xs text-red-600 dark:text-red-400 mt-0.5">{detail}</p>
                                    </div>
                                </div>
                            )}

                            {status === 'not-found' && (
                                <div className="flex items-start gap-2">
                                    <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 flex-none mt-0.5" />
                                    <div>
                                        <p className="text-sm font-semibold text-red-700 dark:text-red-300">
                                            No reference number found
                                        </p>
                                        <p className="text-xs text-red-600 dark:text-red-400 mt-0.5">
                                            This payment cannot be processed. Upload a clearer screenshot that shows the
                                            GCash reference number.
                                        </p>
                                    </div>
                                </div>
                            )}

                            {status === 'error' && (
                                <div className="flex items-start gap-2">
                                    <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 flex-none mt-0.5" />
                                    <p className="text-sm text-red-700 dark:text-red-300">{errorMessage}</p>
                                </div>
                            )}
                        </div>

                        <button
                            type="button"
                            onClick={reset}
                            className="flex-none text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
                            aria-label="Remove screenshot"
                        >
                            <X className="w-4 h-4" />
                        </button>
                    </div>

                    {(status === 'not-found' || status === 'error' || status === 'found-unrecognized' || status === 'wrong-merchant' || status === 'wrong-amount' || status === 'stale') && (
                        <button
                            type="button"
                            onClick={() => inputRef.current?.click()}
                            className="mt-3 w-full rounded-lg border border-blue-300 dark:border-blue-800 bg-blue-50 dark:bg-blue-900/30 px-4 py-2 text-sm font-semibold text-[#0b57c6] dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors"
                        >
                            Try another screenshot
                        </button>
                    )}
                </div>
            )}
        </div>
    );
}

export default GcashReceiptUpload;
