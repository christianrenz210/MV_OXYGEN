import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Loader2, AlertTriangle, RefreshCw, Clock } from 'lucide-react';

/**
 * Live GCash payment through Airwallex.
 *
 * The QR belongs to one payment intent, so when Airwallex reports it settled we
 * know the money actually arrived — no receipt upload, no manual verification.
 * Airwallex expires each QR after 10 minutes.
 */

type Phase = 'idle' | 'needs-amount' | 'creating' | 'awaiting' | 'paid' | 'expired' | 'unavailable' | 'error';

interface Props {
    amount: number;
    rentalRequestId?: number;
    /** Fired once the payment is confirmed settled. */
    onPaid: (paymentIntentId: string) => void;
    /** Rendered when online payment isn't configured, so checkout still works. */
    fallback?: React.ReactNode;
    /** Lets the parent switch to the manual receipt flow. */
    onUnavailable?: () => void;
}

const POLL_INTERVAL_MS = 4000;

export function AirwallexGcashPayment({ amount, rentalRequestId, onPaid, fallback, onUnavailable }: Props) {
    const [phase, setPhase] = useState<Phase>('idle');
    const [qrDataUrl, setQrDataUrl] = useState('');
    const [fallbackUrl, setFallbackUrl] = useState<string | null>(null);
    const [intentId, setIntentId] = useState('');
    const [message, setMessage] = useState('');
    const [secondsLeft, setSecondsLeft] = useState(0);

    const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);

    const stopTimers = useCallback(() => {
        if (pollRef.current) clearInterval(pollRef.current);
        if (countdownRef.current) clearInterval(countdownRef.current);
        pollRef.current = null;
        countdownRef.current = null;
    }, []);

    useEffect(() => stopTimers, [stopTimers]);

    const startPayment = useCallback(async () => {
        stopTimers();

        // The gateway needs a real amount; asking for a QR worth ₱0 can only fail.
        if (!(amount > 0)) {
            setPhase('needs-amount');
            return;
        }

        setPhase('creating');
        setMessage('');

        try {
            const csrf = document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content ?? '';
            const response = await fetch('/payments/gcash/qr', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Accept: 'application/json',
                    'X-CSRF-TOKEN': csrf,
                },
                credentials: 'same-origin',
                body: JSON.stringify({ amount, rental_request_id: rentalRequestId }),
            });

            const data = await response.json();

            if (response.status === 503) {
                setPhase('unavailable');
                setMessage(data.message ?? 'Online GCash payment is not available yet.');
                onUnavailable?.();
                return;
            }

            if (!response.ok || !data.qrcode) {
                setPhase('error');
                setMessage(data.message ?? 'Could not start the payment. Please try again.');
                return;
            }

            // Airwallex hands back a payload string; render it as a scannable QR.
            const QRCode = (await import('qrcode')).default;
            setQrDataUrl(await QRCode.toDataURL(data.qrcode, { width: 260, margin: 1 }));
            setFallbackUrl(data.fallback_url ?? null);
            setIntentId(data.payment_intent_id);
            setPhase('awaiting');

            const expiresAt = new Date(data.expires_at).getTime();
            setSecondsLeft(Math.max(0, Math.round((expiresAt - Date.now()) / 1000)));

            countdownRef.current = setInterval(() => {
                const left = Math.max(0, Math.round((expiresAt - Date.now()) / 1000));
                setSecondsLeft(left);
                if (left === 0) {
                    stopTimers();
                    setPhase('expired');
                }
            }, 1000);

            pollRef.current = setInterval(async () => {
                try {
                    const statusRes = await fetch(`/payments/gcash/${data.payment_intent_id}/status`, {
                        headers: { Accept: 'application/json' },
                        credentials: 'same-origin',
                    });
                    const statusData = await statusRes.json();
                    if (statusData.paid) {
                        stopTimers();
                        setPhase('paid');
                        onPaid(data.payment_intent_id);
                    }
                } catch {
                    // A dropped poll is fine; the webhook is the source of truth.
                }
            }, POLL_INTERVAL_MS);
        } catch {
            setPhase('error');
            setMessage('Could not reach the payment service. Please check your connection.');
        }
    }, [amount, rentalRequestId, onPaid, onUnavailable, stopTimers]);

    // Probe the gateway on mount so the customer sees a QR rather than a button.
    useEffect(() => {
        void startPayment();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // If the amount arrives after the modal opened, move on from the prompt.
    useEffect(() => {
        if (phase === 'needs-amount' && amount > 0) {
            void startPayment();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [amount]);

    const mmss = `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')}`;

    if (phase === 'unavailable') {
        return (
            <div className="space-y-3">
                <div className="flex items-start gap-2 rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-900/25 px-3 py-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 flex-none mt-0.5" />
                    <p className="text-xs text-amber-800 dark:text-amber-300">{message}</p>
                </div>
                {fallback}
            </div>
        );
    }

    return (
        <div className="rounded-2xl border border-blue-200 dark:border-blue-900 bg-white dark:bg-gray-800 overflow-hidden">
            <div className="bg-gradient-to-br from-[#2f8ef2] via-[#1170e0] to-[#0a4aa0] px-5 py-4 text-center">
                <div className="flex items-center justify-center gap-2 mb-1">
                    <span className="w-6 h-6 rounded-full bg-white text-[#0b57c6] font-bold text-sm flex items-center justify-center">G</span>
                    <span className="text-white font-bold text-lg">GCash</span>
                </div>
                <p className="text-white font-extrabold tracking-wide uppercase text-xl">Pay with GCash</p>
                <p className="text-blue-50 text-sm mt-0.5">
                    ₱{amount.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </p>
            </div>

            <div className="p-5 flex flex-col items-center gap-4">
                {phase === 'idle' && (
                    <button
                        type="button"
                        onClick={startPayment}
                        className="w-full rounded-lg bg-[#0b57c6] px-4 py-3 text-sm font-semibold text-white hover:bg-[#0a4aa0] transition-colors"
                    >
                        Generate GCash QR
                    </button>
                )}

                {phase === 'needs-amount' && (
                    <div className="w-full flex flex-col items-center gap-2 py-6 text-center">
                        <AlertTriangle className="w-8 h-8 text-amber-500" />
                        <p className="text-sm font-semibold text-gray-800 dark:text-gray-100">
                            Enter the amount you're paying first
                        </p>
                        <p className="text-xs text-gray-500 dark:text-gray-400 max-w-xs">
                            Close this and fill in <b>Amount Paid</b> on the form. The QR is generated for that exact
                            amount, so it has to be set before we can create it.
                        </p>
                    </div>
                )}

                {phase === 'creating' && (
                    <div className="flex items-center gap-2 py-8 text-sm text-gray-600 dark:text-gray-300">
                        <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                        Preparing your payment…
                    </div>
                )}

                {phase === 'awaiting' && (
                    <>
                        <img
                            src={qrDataUrl}
                            alt="GCash payment QR code"
                            className="w-full max-w-[240px] rounded-2xl border border-gray-200 dark:border-gray-700 bg-white p-2"
                        />

                        <div className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300">
                            <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                            Waiting for your payment…
                        </div>

                        <div className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400">
                            <Clock className="w-3.5 h-3.5" />
                            QR expires in {mmss}
                        </div>

                        <p className="text-xs text-center text-gray-500 dark:text-gray-400 leading-snug">
                            Scan with your GCash app. This page updates by itself once your payment goes through —
                            you don't need to enter anything.
                        </p>

                        {fallbackUrl && (
                            <a
                                href={fallbackUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-xs font-semibold text-[#0b57c6] dark:text-blue-300 hover:underline"
                            >
                                Can't scan? Open the payment page instead
                            </a>
                        )}
                    </>
                )}

                {phase === 'paid' && (
                    <div className="flex flex-col items-center gap-2 py-6 text-center">
                        <CheckCircle2 className="w-12 h-12 text-green-600 dark:text-green-400" />
                        <p className="text-lg font-bold text-green-800 dark:text-green-300">Payment successful</p>
                        <p className="text-sm text-gray-600 dark:text-gray-400">
                            GCash confirmed your payment of ₱
                            {amount.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}.
                        </p>
                        <p className="font-mono text-xs text-gray-500 dark:text-gray-500 break-all mt-1">{intentId}</p>
                    </div>
                )}

                {phase === 'expired' && (
                    <div className="w-full flex flex-col items-center gap-3 py-4 text-center">
                        <AlertTriangle className="w-8 h-8 text-amber-500" />
                        <p className="text-sm font-semibold text-gray-800 dark:text-gray-100">This QR code expired</p>
                        <p className="text-xs text-gray-500 dark:text-gray-400">
                            QR codes are valid for 10 minutes. Generate a new one to continue.
                        </p>
                        <button
                            type="button"
                            onClick={startPayment}
                            className="flex items-center gap-2 rounded-lg bg-[#0b57c6] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0a4aa0] transition-colors"
                        >
                            <RefreshCw className="w-4 h-4" />
                            Generate a new QR
                        </button>
                    </div>
                )}

                {phase === 'error' && (
                    <div className="w-full flex flex-col items-center gap-3 py-4 text-center">
                        <AlertTriangle className="w-8 h-8 text-red-500" />
                        <p className="text-sm text-red-700 dark:text-red-300">{message}</p>
                        <button
                            type="button"
                            onClick={startPayment}
                            className="rounded-lg border border-blue-300 dark:border-blue-800 px-4 py-2 text-sm font-semibold text-[#0b57c6] dark:text-blue-300"
                        >
                            Try again
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}

export default AirwallexGcashPayment;
