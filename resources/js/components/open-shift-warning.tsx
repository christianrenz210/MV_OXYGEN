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
 * Shown in place of the logout confirmation while the cashier's shift is
 * open. A cashier cannot log out then (AuthenticatedSessionController
 * refuses it too): the shift is closed only by End Shift, which is where the
 * cash is counted and the end-of-shift report is made.
 */
export function OpenShiftWarning({ shift, onEndShift }: { shift: OpenShift; onEndShift?: () => void }) {
    const endShift = () => {
        onEndShift?.();
        router.visit('/cashier?end_shift=1');
    };

    return (
        // The same colours in light and dark mode: the cashier's logout dialog
        // stays white in dark mode, where pale dark-mode text could not be read.
        <div className="mb-5 rounded-lg border border-amber-400 bg-amber-50 p-3 text-sm text-gray-900">
            <p className="flex items-center gap-2 font-semibold text-amber-800">
                <AlertTriangle className="h-4 w-4 flex-none text-amber-600" />
                Your shift {shift.code} is still open
            </p>
            <p className="mt-1 text-gray-800">
                {shift.started_at ? `Started ${shift.started_at}. ` : ''}You can log out only after ending the shift, so the cash is counted
                and the end-of-shift report is saved.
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
