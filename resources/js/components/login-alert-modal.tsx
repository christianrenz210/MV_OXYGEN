import { router, usePage } from '@inertiajs/react';
import { AlertTriangle, BellRing, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';

/**
 * "Was this you?" — shown on a customer's other devices when the account signs
 * in somewhere new, and afterwards the new-password step if they said no.
 *
 * Also the login code itself: while a new device waits at the code screen,
 * the account's signed-in devices show the code with a "Not me" button, as
 * Facebook does. Customers and the admin.
 *
 * The server shares the state with every page (loginAlert) and this also asks
 * every 30 seconds, so a device left open on one page still gets the warning.
 * Cashier, rider and supplier never receive the prop, so nothing renders for them.
 */

interface AlertCard {
    id: number;
    device: string;
    ip_address: string | null;
    signed_in_at: string | null;
}

interface CodeRequestCard {
    id: number;
    device: string;
    ip_address: string | null;
    requested_at: string | null;
    expires_at: string | null;
    code: string;
}

interface LoginAlertState {
    alert: AlertCard | null;
    codeRequest?: CodeRequestCard | null;
    mustChangePassword: boolean;
}

const POLL_MS = 30_000;

const formatTime = (iso: string | null) =>
    iso
        ? new Date(iso).toLocaleString('en-PH', {
              timeZone: 'Asia/Manila',
              month: 'short',
              day: 'numeric',
              hour: 'numeric',
              minute: '2-digit',
          })
        : '';

export function LoginAlertModal() {
    const shared = usePage<{ loginAlert?: LoginAlertState | null }>().props.loginAlert ?? null;
    const [state, setState] = useState<LoginAlertState | null>(shared);
    const [busy, setBusy] = useState(false);
    const [password, setPassword] = useState('');
    const [confirmation, setConfirmation] = useState('');
    const [errors, setErrors] = useState<Record<string, string>>({});

    // A page visit brings fresh state from the server.
    useEffect(() => setState(shared), [shared?.alert?.id, shared?.codeRequest?.id, shared?.mustChangePassword]); // eslint-disable-line react-hooks/exhaustive-deps

    // Only customers and the admin get the prop; only they poll.
    const enabled = shared !== null;
    useEffect(() => {
        if (!enabled) return;

        const check = async () => {
            try {
                const res = await fetch('/session/login-alert', {
                    headers: { Accept: 'application/json' },
                    credentials: 'same-origin',
                });
                if (res.ok) setState(await res.json());
            } catch {
                // A missed check is fine; the next one or the next page catches up.
            }
        };

        const timer = setInterval(check, POLL_MS);
        return () => clearInterval(timer);
    }, [enabled]);

    // A code nobody used goes away by itself once it expires.
    const codeRequest =
        state?.codeRequest && (!state.codeRequest.expires_at || new Date(state.codeRequest.expires_at) > new Date())
            ? state.codeRequest
            : null;

    if (!state || (!state.alert && !codeRequest && !state.mustChangePassword)) return null;

    const denyCode = () => {
        if (!codeRequest) return;
        setBusy(true);
        router.post(`/session/login-codes/${codeRequest.id}/deny`, {}, {
            preserveScroll: true,
            onFinish: () => setBusy(false),
        });
    };

    const answer = (kind: 'confirm' | 'deny') => {
        if (!state.alert) return;
        setBusy(true);
        router.post(`/session/login-alerts/${state.alert.id}/${kind}`, {}, {
            preserveScroll: true,
            onFinish: () => setBusy(false),
        });
    };

    const savePassword = () => {
        setBusy(true);
        router.post('/session/secure-password', { password, password_confirmation: confirmation }, {
            preserveScroll: true,
            onSuccess: () => {
                setPassword('');
                setConfirmation('');
                setErrors({});
            },
            onError: (errs) => setErrors(errs as Record<string, string>),
            onFinish: () => setBusy(false),
        });
    };

    const input =
        'w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 dark:bg-gray-900 dark:border-gray-600 dark:text-gray-100';

    return (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4" role="dialog" aria-modal="true">
            <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-2xl dark:bg-gray-800">
                {state.mustChangePassword ? (
                    <>
                        <div className="mb-4 flex items-center gap-3">
                            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-green-100 dark:bg-green-900/40">
                                <ShieldCheck className="h-6 w-6 text-green-700 dark:text-green-400" />
                            </div>
                            <h3 className="text-xl font-bold text-gray-800 dark:text-gray-100">Set a new password</h3>
                        </div>
                        <p className="mb-4 text-sm text-gray-600 dark:text-gray-400">
                            Your other devices have been signed out. Choose a new password so whoever signed in cannot do it again.
                        </p>
                        <div className="space-y-3">
                            <div>
                                <label className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">New password</label>
                                <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} className={input} autoComplete="new-password" />
                                {errors.password && <p className="mt-1 text-xs text-red-600">{errors.password}</p>}
                            </div>
                            <div>
                                <label className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">Confirm new password</label>
                                <input type="password" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} className={input} autoComplete="new-password" />
                            </div>
                        </div>
                        <button
                            onClick={savePassword}
                            disabled={busy || !password || !confirmation}
                            className="mt-6 w-full rounded-lg bg-blue-600 px-4 py-2 text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                            {busy ? 'Saving…' : 'Save new password'}
                        </button>
                    </>
                ) : codeRequest ? (
                    <>
                        <div className="mb-4 flex items-center gap-3">
                            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-amber-100 dark:bg-amber-900/40">
                                <BellRing className="h-6 w-6 text-amber-600 dark:text-amber-400" />
                            </div>
                            <h3 className="text-xl font-bold text-gray-800 dark:text-gray-100">Someone is signing in to your account</h3>
                        </div>
                        <p className="mb-4 text-sm text-gray-700 dark:text-gray-300">
                            <span className="font-semibold">{codeRequest.device}</span>
                            {codeRequest.ip_address && <> · {codeRequest.ip_address}</>}
                            {codeRequest.requested_at && <> · {formatTime(codeRequest.requested_at)}</>}
                        </p>
                        <div className="mb-4 rounded-lg border border-blue-200 bg-blue-50 p-4 text-center dark:border-blue-800 dark:bg-blue-900/30">
                            <p className="text-sm font-medium text-blue-800 dark:text-blue-300">Your login code</p>
                            <p className="mt-1 font-mono text-3xl font-bold tracking-[0.3em] text-blue-900 dark:text-blue-200">
                                {codeRequest.code.slice(0, 3)} {codeRequest.code.slice(3)}
                            </p>
                        </div>
                        <p className="mb-6 text-sm text-gray-600 dark:text-gray-400">
                            Only enter it on that device if this is you. The code expires in 10 minutes.
                        </p>
                        <div className="flex flex-col-reverse gap-3 sm:flex-row">
                            <button
                                onClick={denyCode}
                                disabled={busy}
                                className="flex-1 rounded-lg border border-red-300 bg-red-50 px-4 py-2 font-medium text-red-700 transition-colors hover:bg-red-100 disabled:opacity-50 dark:border-red-800 dark:bg-red-900/30 dark:text-red-300"
                            >
                                Not me — secure my account
                            </button>
                            <button
                                onClick={() => setState({ ...state, codeRequest: null })}
                                className="flex-1 rounded-lg bg-gray-100 px-4 py-2 font-medium text-gray-700 transition-colors hover:bg-gray-200 dark:bg-gray-700 dark:text-gray-200"
                            >
                                It's me — close
                            </button>
                        </div>
                    </>
                ) : state.alert ? (
                    <>
                        <div className="mb-4 flex items-center gap-3">
                            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-amber-100 dark:bg-amber-900/40">
                                <AlertTriangle className="h-6 w-6 text-amber-600 dark:text-amber-400" />
                            </div>
                            <h3 className="text-xl font-bold text-gray-800 dark:text-gray-100">New sign-in to your account</h3>
                        </div>
                        <div className="mb-4 rounded-lg bg-gray-50 p-3 text-sm text-gray-700 dark:bg-gray-900/40 dark:text-gray-300">
                            <p className="font-semibold">{state.alert.device}</p>
                            <p>
                                {state.alert.ip_address && <>{state.alert.ip_address} · </>}
                                {formatTime(state.alert.signed_in_at)}
                            </p>
                        </div>
                        <p className="mb-6 text-lg font-semibold text-gray-800 dark:text-gray-100">Was this you?</p>
                        <div className="flex flex-col-reverse gap-3 sm:flex-row">
                            <button
                                onClick={() => answer('deny')}
                                disabled={busy}
                                className="flex-1 rounded-lg border border-red-300 bg-red-50 px-4 py-2 font-medium text-red-700 transition-colors hover:bg-red-100 disabled:opacity-50 dark:border-red-800 dark:bg-red-900/30 dark:text-red-300"
                            >
                                No, secure my account
                            </button>
                            <button
                                onClick={() => answer('confirm')}
                                disabled={busy}
                                className="flex-1 rounded-lg bg-green-600 px-4 py-2 font-medium text-white transition-colors hover:bg-green-700 disabled:opacity-50"
                            >
                                Yes, it was me
                            </button>
                        </div>
                    </>
                ) : null}
            </div>
        </div>
    );
}
