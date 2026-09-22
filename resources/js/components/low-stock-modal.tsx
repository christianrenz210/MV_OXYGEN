import { useEffect, useState } from 'react';
import { router, usePage } from '@inertiajs/react';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { AlertTriangle, PackageX } from 'lucide-react';

interface LowStockTank {
    tank_type: string;
    quantity: number;
}

interface LowStockShared {
    count: number;
    threshold: number;
    tanks: LowStockTank[];
}

interface Auth {
    user?: { id?: number } | null;
}

/**
 * Fallback for when sessionStorage is unavailable (private windows, blocked
 * site data). Module scope, so it still suppresses repeat showings within
 * the page's lifetime even though it cannot survive a reload.
 */
let shownThisLoad = false;

function storageKey(userId?: number) {
    return `mvo:low-stock-ack:${userId ?? 'anon'}`;
}

function alreadyAcknowledged(userId?: number): boolean {
    if (shownThisLoad) {
        return true;
    }
    try {
        return sessionStorage.getItem(storageKey(userId)) === '1';
    } catch {
        // Storage blocked — fall back to the in-memory flag alone.
        return false;
    }
}

function acknowledge(userId?: number) {
    shownThisLoad = true;
    try {
        sessionStorage.setItem(storageKey(userId), '1');
    } catch {
        // Nothing to do; the module flag still holds for this page load.
    }
}

/**
 * One-time low-stock alert, shown once per browser session.
 *
 * The header icon is passive — easy to miss when you are heads-down on
 * another page. This interrupts once, on the first page an admin or cashier
 * opens after signing in, and then stays quiet: the icon carries it from
 * there. Dismissing is remembered for the session, so it cannot nag.
 *
 * Renders nothing when stock is healthy, and the underlying prop is only
 * populated for staff, so customers and riders never see it.
 */
export function LowStockModal() {
    const { lowStock, auth } = usePage<{ lowStock?: LowStockShared; auth?: Auth }>().props;
    const userId = auth?.user?.id;
    const [open, setOpen] = useState(false);

    useEffect(() => {
        if (!lowStock || lowStock.count === 0) {
            return;
        }
        if (alreadyAcknowledged(userId)) {
            return;
        }
        acknowledge(userId);
        setOpen(true);
    }, [lowStock, userId]);

    if (!lowStock || lowStock.count === 0) {
        return null;
    }

    const { count, threshold, tanks } = lowStock;
    const outOfStock = tanks.filter((t) => t.quantity <= 0).length;

    const close = () => setOpen(false);

    return (
        <Dialog open={open} onOpenChange={(next) => !next && close()}>
            <DialogContent className="sm:max-w-[460px]">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2 text-amber-700 dark:text-amber-400">
                        <AlertTriangle className="h-5 w-5" />
                        {count === 1 ? '1 tank type is low' : `${count} tank types are low`}
                    </DialogTitle>
                    <DialogDescription>
                        At or below {threshold} {threshold === 1 ? 'cylinder' : 'cylinders'}.
                        {outOfStock > 0 &&
                            ` ${outOfStock === 1 ? 'One type is' : `${outOfStock} types are`} out of stock entirely.`}
                    </DialogDescription>
                </DialogHeader>

                <ul className="max-h-64 space-y-1 overflow-y-auto py-1">
                    {tanks.map((tank) => (
                        <li
                            key={tank.tank_type}
                            className="flex items-center justify-between gap-3 rounded-lg border border-gray-200 px-3 py-2 text-sm dark:border-gray-700"
                        >
                            <span className="flex min-w-0 items-center gap-2">
                                {tank.quantity <= 0 && (
                                    <PackageX className="h-4 w-4 flex-none text-red-600 dark:text-red-400" />
                                )}
                                <span className="truncate text-gray-800 dark:text-gray-100">{tank.tank_type}</span>
                            </span>
                            <span
                                className={`flex-none rounded-full px-2 py-0.5 text-xs font-bold ${
                                    tank.quantity <= 0
                                        ? 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300'
                                        : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                                }`}
                            >
                                {tank.quantity <= 0 ? 'Out of stock' : `${tank.quantity} left`}
                            </span>
                        </li>
                    ))}
                </ul>

                <DialogFooter className="gap-2 sm:gap-2">
                    <Button type="button" variant="outline" onClick={close}>
                        Dismiss for now
                    </Button>
                    <Button
                        type="button"
                        className="bg-blue-600 hover:bg-blue-700"
                        onClick={() => {
                            close();
                            router.visit('/inventory');
                        }}
                    >
                        Open Inventory
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

export default LowStockModal;
