import { router } from '@inertiajs/react';
import { AlertTriangle } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { showAlert } from '@/lib/toast';

/** How many times a page is fetched again when the server says it is busy. */
const BUSY_RETRIES = 3;
const BUSY_RETRY_MS = 3000;

/**
 * "Something went wrong on our side" — shown when a click or form submit gets
 * a server error (5xx) back, locally and on Vercel, instead of the raw error
 * page Inertia would open in its grey pop-up. After 5 seconds the visitor goes
 * to their dashboard (signed in) or the home page (signed out).
 *
 * A refresh or typed URL never reaches this: the server answers those with
 * resources/views/errors/server-error.blade.php, which looks and behaves the same.
 *
 * Mounted once in app.tsx, outside every layout, so public pages get it too.
 * 404, 403 and 419 keep their own handling.
 */

/**
 * Sign-in and sign-up pages. An error there never sends the visitor away on
 * a timer: a countdown that left Register in a second or two was too quick to
 * read, and the visitor came back not knowing whether an account was made.
 */
const AUTH_PAGES = ['/register', '/login', '/email-verification-otp', '/auth/google/complete', '/forgot-password', '/reset-password'];

const authPage = (): 'register' | 'login' | null => {
    const path = pathOf(window.location.href);
    if (!AUTH_PAGES.some((p) => path === p || path.startsWith(`${p}/`))) return null;
    return path === '/login' || path === '/forgot-password' || path.startsWith('/reset-password') ? 'login' : 'register';
};

export interface ServerErrorDestinations {
    dashboard: string | null;
    home: string;
}

interface ServerErrorState {
    status: number | null;
    reference: string | null;
    target: string | null;
    toDashboard: boolean;
    retryUrl: string | null;
    details: string | null;
    /** Failed on a sign-in or sign-up page: stays open until dismissed. */
    authPage?: 'register' | 'login' | null;
}

const COUNTDOWN = 5;
const GUARD_KEY = 'mv-error-redirects';
const GUARD_WINDOW_MS = 30_000;
const GUARD_MAX = 2;

const pathOf = (url: string) => {
    try {
        return new URL(url, window.location.origin).pathname.replace(/\/+$/, '') || '/';
    } catch {
        return url;
    }
};

/** At most two automatic redirects in 30 seconds, shared with the blade page. */
const recentRedirects = (): number[] => {
    try {
        const now = Date.now();
        return (JSON.parse(sessionStorage.getItem(GUARD_KEY) ?? '[]') as number[]).filter((t) => now - t < GUARD_WINDOW_MS);
    } catch {
        return [];
    }
};

const noteRedirect = () => {
    try {
        sessionStorage.setItem(GUARD_KEY, JSON.stringify([...recentRedirects(), Date.now()]));
    } catch {
        // No sessionStorage: the server-side "not the page that failed" rule still applies.
    }
};

/**
 * Same rules as ServerErrorPage::target(): their dashboard, else home, never
 * the page that failed; a failing home page means no automatic redirect.
 */
const pickTarget = (failingUrl: string, where: ServerErrorDestinations | undefined): string | null => {
    const home = where?.home ?? '/';
    const failing = pathOf(failingUrl);
    if (failing === pathOf(home)) return null;
    if (where?.dashboard && pathOf(where.dashboard) !== failing) return where.dashboard;
    return home;
};

export function ServerErrorModal({ destinations }: { destinations?: ServerErrorDestinations }) {
    const [error, setError] = useState<ServerErrorState | null>(null);
    const [seconds, setSeconds] = useState(COUNTDOWN);
    const [autoRedirect, setAutoRedirect] = useState(false);
    const where = useRef(destinations);
    const busyRetries = useRef(0);

    // The shared prop follows the signed-in user from page to page.
    useEffect(
        () =>
            router.on('navigate', (event) => {
                busyRetries.current = 0;
                const shared = (event.detail.page.props as { serverError?: ServerErrorDestinations }).serverError;
                if (shared) where.current = shared;
            }),
        [],
    );

    const open = useCallback((next: ServerErrorState) => {
        const onAuthPage = authPage();
        setError({ ...next, authPage: onAuthPage });
        setSeconds(COUNTDOWN);
        setAutoRedirect(!onAuthPage && next.target !== null && recentRedirects().length < GUARD_MAX);
    }, []);

    useEffect(() => {
        // A page came back that is not an Inertia page: Laravel's error page,
        // or Vercel's own when the function crashed or timed out.
        const offInvalid = router.on('invalid', (event) => {
            const response = event.detail.response;
            if (!response || response.status < 500) return;
            event.preventDefault();

            const headers = (response.headers ?? {}) as Record<string, string | undefined>;
            const failingUrl: string = response.request?.responseURL || response.config?.url || window.location.href;

            // "We're a bit busy" (database overloaded): not a broken page. Open
            // pages are fetched again a few times; a form is left as typed so
            // nothing is lost and nothing is sent twice.
            if (headers['x-mv-busy'] === '1') {
                const isGet = (response.config?.method ?? 'get').toLowerCase() === 'get';
                if (isGet && busyRetries.current < BUSY_RETRIES) {
                    busyRetries.current += 1;
                    showAlert('A bit busy', 'The server is busy — trying again in a few seconds…', 'warning');
                    window.setTimeout(() => router.visit(failingUrl, { preserveScroll: true }), BUSY_RETRY_MS);
                } else {
                    showAlert('A bit busy', isGet ? 'The server is still busy. Please try again in a minute.' : 'The server is busy. Your form is still here — please submit again in a few seconds.', 'warning');
                }
                return;
            }
            const redirect = headers['x-error-redirect'];
            const target = redirect !== undefined ? redirect || null : pickTarget(failingUrl, where.current);

            open({
                status: response.status,
                reference: headers['x-error-reference'] ?? null,
                target,
                toDashboard: target !== null && target === where.current?.dashboard,
                retryUrl: (response.config?.method ?? 'get').toLowerCase() === 'get' ? failingUrl : null,
                details: headers['x-error-details'] === '1' && typeof response.data === 'string' ? response.data : null,
            });
        });

        // No answer at all: the server or the connection dropped mid-request.
        const offException = router.on('exception', (event) => {
            event.preventDefault();
            const target = pickTarget(window.location.href, where.current);
            open({
                status: null,
                reference: null,
                target,
                toDashboard: target !== null && target === where.current?.dashboard,
                retryUrl: null,
                details: null,
            });
        });

        return () => {
            offInvalid();
            offException();
        };
    }, [open]);

    const go = useCallback(() => {
        if (!error?.target) return;
        noteRedirect();
        // A full load, not an Inertia visit: whatever broke is left behind.
        window.location.replace(error.target);
    }, [error]);

    useEffect(() => {
        if (!error || !autoRedirect) return;
        if (seconds <= 0) {
            go();
            return;
        }
        const timer = window.setTimeout(() => setSeconds((s) => s - 1), 1000);
        return () => window.clearTimeout(timer);
    }, [error, autoRedirect, seconds, go]);

    const tryAgain = () => {
        if (error?.retryUrl) {
            window.location.assign(error.retryUrl);
            return;
        }
        // A form submit: close, and the form is still there to send again.
        setError(null);
    };

    const showDetails = () => {
        if (!error?.details) return;
        const url = URL.createObjectURL(new Blob([error.details], { type: 'text/html' }));
        window.open(url, '_blank', 'noopener');
    };

    if (!error) return null;

    const destination = error.toDashboard ? 'your dashboard' : 'the home page';

    return (
        <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-labelledby="server-error-title"
        >
            <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-2xl dark:bg-gray-800">
                <div className="mb-3 flex items-center gap-3">
                    <div className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-amber-100 dark:bg-amber-900/40">
                        <AlertTriangle className="h-6 w-6 text-amber-600 dark:text-amber-400" />
                    </div>
                    <h3 id="server-error-title" className="text-xl font-bold text-gray-800 dark:text-gray-100">
                        Something went wrong on our side
                    </h3>
                </div>

                <p className="mb-3 text-sm text-gray-600 dark:text-gray-400">
                    {error.status
                        ? `The server could not finish your request (${error.status}). Please try again in a moment.`
                        : 'The server did not answer. Please check your connection and try again in a moment.'}
                </p>
                {error.authPage === 'register' && (
                    <p className="mb-3 rounded-lg bg-blue-50 p-3 text-sm text-blue-800 dark:bg-blue-900/20 dark:text-blue-300">
                        Your registration did not go through, and <strong>no account was created</strong>. Your details are still in the form, so you
                        can press <strong>Try again</strong>.
                    </p>
                )}
                {error.authPage === 'login' && (
                    <p className="mb-3 rounded-lg bg-blue-50 p-3 text-sm text-blue-800 dark:bg-blue-900/20 dark:text-blue-300">
                        You are not logged in yet. Press <strong>Try again</strong> to log in again.
                    </p>
                )}
                {error.target && !error.authPage &&
                    (autoRedirect ? (
                        <p className="mb-3 text-sm text-gray-600 dark:text-gray-400">
                            We're taking you to {destination} in <strong>{Math.max(seconds, 0)}</strong> seconds…
                        </p>
                    ) : (
                        <p className="mb-3 text-sm text-gray-600 dark:text-gray-400">
                            This keeps failing, so we stopped redirecting you. Try again in a moment.
                        </p>
                    ))}

                <div className="my-4 rounded-lg bg-gray-100 px-3 py-2 text-xs text-gray-600 dark:bg-gray-900 dark:text-gray-400">
                    {error.reference ? (
                        <>
                            Error reference: <strong className="font-mono text-gray-800 dark:text-gray-100">{error.reference}</strong> (quote
                            it when you report the problem)
                        </>
                    ) : (
                        'No error reference: the request never reached the app.'
                    )}
                </div>

                <div className="flex gap-2">
                    {error.target && (
                        <button
                            type="button"
                            onClick={go}
                            className="flex-1 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-700"
                        >
                            {error.toDashboard ? 'Go to Dashboard now' : 'Go to Home now'}
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={tryAgain}
                        className="flex-1 rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-700 transition-colors hover:bg-gray-50 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700"
                    >
                        Try again
                    </button>
                </div>

                {error.details && (
                    <button type="button" onClick={showDetails} className="mt-4 text-xs text-gray-500 underline hover:text-gray-700 dark:text-gray-400">
                        Show details (local only)
                    </button>
                )}
            </div>
        </div>
    );
}
