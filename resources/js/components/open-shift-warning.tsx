import { router, usePage } from '@inertiajs/react';
import { AlertTriangle } from 'lucide-react';

/** A cashier's shift that is still open (shared by HandleInertiaRequests). */
export interface OpenShift {
    code: string;
    started_at: string | null;
}

export function useOpenShift(): OpenShift | null {
    return (usePage().props as { openShift?: OpenShift | null }).openShift ?? null;
}

/**
 * Shown in the logout confirmation while the cashier's shift is open.
 * Logging out does not end a shift: it stays open, with its cash and
 * payments, until End Shift is pressed — which is where the cash is counted
 * and the end-of-shift report is made.
 */
export function OpenShiftWarning({ shift, onEndShift }: { shift: OpenShift; onEndShift?: () => void }) {
    const endShift = () => {
        onEndShift?.();
        router.visit('/cashier?end_shift=1');
    };

    return (
        <div className="mb-5 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-900/20 dark:text-amber-200">
            <p className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="h-4 w-4 flex-none" />
                Your shift {shift.code} is still open
            </p>
            <p className="mt-1">
                {shift.started_at ? `Started ${shift.started_at}. ` : ''}Logging out does not end it. End the shift first so the cash is counted and the
                end-of-shift report is saved.
            </p>
            <button
                type="button"
                onClick={endShift}
                className="mt-3 w-full rounded-lg bg-rose-600 px-4 py-2 font-semibold text-white transition-colors hover:bg-rose-700"
            >
                End Shift Now
            </button>
        </div>
    );
}
