import { useMemo, useState } from 'react';
import { Link } from '@inertiajs/react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { TankArt } from '@/components/tank-art';

/**
 * The full tank list in a dialog — everything we carry, in stock or not.
 *
 * Out-of-stock tanks are shown rather than hidden: a visitor deciding whether to
 * register should see the whole range, and a tank that is merely out today is
 * still something we supply.
 */

export interface TankOption {
    tank_type: string;
    /** Content / refill price per cylinder, as Request a Rental charges it. */
    price: number;
    quantity: number;
    image?: string | null;
    artwork_url?: string | null;
    /** Refundable tank deposit per cylinder, where the price list has one. */
    deposit?: number | null;
    /** What is in the cylinder, e.g. "Argon gas (Ar)". */
    contents?: string | null;
    description?: string | null;
}

type Filter = 'all' | 'available' | 'unavailable';

interface Props {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    tanks: TankOption[];
    tankSizes?: string[];
    /** Where the request button should point, based on who is looking. */
    isSignedIn?: boolean;
    /** At or below this many cylinders a tank reads as low stock. */
    lowStockThreshold?: number;
    /** Opens the tank's details (description, content, Rent Now). */
    onSelect?: (tank: TankOption) => void;
}

const peso = (n: number) =>
    `₱${n.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function AllTanksModal({ open, onOpenChange, tanks, tankSizes = [], isSignedIn = false, lowStockThreshold = 10, onSelect }: Props) {
    const [filter, setFilter] = useState<Filter>('all');

    const availableCount = tanks.filter((t) => t.quantity > 0).length;
    const unavailableCount = tanks.length - availableCount;

    const visible = useMemo(() => {
        if (filter === 'available') return tanks.filter((t) => t.quantity > 0);
        if (filter === 'unavailable') return tanks.filter((t) => t.quantity <= 0);
        return tanks;
    }, [tanks, filter]);

    const tabs: { key: Filter; label: string; count: number }[] = [
        { key: 'all', label: 'All', count: tanks.length },
        { key: 'available', label: 'Available', count: availableCount },
        { key: 'unavailable', label: 'Out of stock', count: unavailableCount },
    ];

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>All Tanks</DialogTitle>
                    <DialogDescription>
                        Everything we carry, in stock or not. You choose the size when you send a request
                        {tankSizes.length > 0 ? ` (${tankSizes.join(', ')})` : ''} — every size is charged at the
                        same rate.
                    </DialogDescription>
                </DialogHeader>

                <div className="flex flex-wrap gap-2 border-b border-gray-200 dark:border-gray-700 pb-3">
                    {tabs.map((tab) => (
                        <button
                            key={tab.key}
                            type="button"
                            onClick={() => setFilter(tab.key)}
                            aria-pressed={filter === tab.key}
                            className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                                filter === tab.key
                                    ? 'bg-blue-600 text-white'
                                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700'
                            }`}
                        >
                            {tab.label} ({tab.count})
                        </button>
                    ))}
                </div>

                {visible.length === 0 ? (
                    <p className="py-10 text-center text-sm text-gray-500 dark:text-gray-400">
                        {tanks.length === 0
                            ? 'No tanks are listed yet.'
                            : filter === 'available'
                              ? 'No tanks are in stock right now.'
                              : 'Every tank is currently in stock.'}
                    </p>
                ) : (
                    <ul className="divide-y divide-gray-200 dark:divide-gray-700">
                        {visible.map((tank) => {
                            const outOfStock = tank.quantity <= 0;
                            const lowStock = tank.quantity > 0 && tank.quantity <= lowStockThreshold;

                            return (
                                <li
                                    key={tank.tank_type}
                                    className={`flex flex-wrap items-center gap-x-4 gap-y-3 py-4 ${outOfStock ? 'opacity-60' : ''}`}
                                >
                                    <div className="w-12 flex-none flex items-center justify-center">
                                        <TankArt src={tank.image} fallbackSrc={tank.artwork_url} alt={`${tank.tank_type} tank`} className="h-14" />
                                    </div>

                                    <div className="min-w-0 flex-1">
                                        <p className="font-semibold text-gray-900 dark:text-gray-100 truncate">
                                            {tank.tank_type}
                                        </p>
                                        {tank.contents && <p className="text-xs text-gray-500 dark:text-gray-400 truncate">{tank.contents}</p>}
                                        <p className="text-sm text-gray-900 dark:text-gray-100 font-bold">
                                            {peso(tank.price)}{' '}
                                            <span className="font-normal text-xs text-gray-500 dark:text-gray-400">
                                                content per cylinder
                                            </span>
                                        </p>
                                        <span
                                            className={`mt-1 inline-block rounded px-2 py-0.5 text-[11px] font-semibold ${
                                                outOfStock
                                                    ? 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300'
                                                    : lowStock
                                                      ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'
                                                      : 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300'
                                            }`}
                                        >
                                            {outOfStock
                                                ? 'Out of stock'
                                                : lowStock
                                                  ? `Low stock — ${tank.quantity} left`
                                                  : `Available — ${tank.quantity} in stock`}
                                        </span>
                                    </div>

                                    {onSelect ? (
                                        <button
                                            type="button"
                                            onClick={() => onSelect(tank)}
                                            className="flex-none rounded-lg bg-blue-600 px-4 py-3 sm:py-2 text-xs font-semibold text-white hover:bg-blue-700 transition-colors"
                                        >
                                            View details
                                        </button>
                                    ) : outOfStock ? (
                                        <span className="flex-none rounded-lg bg-gray-200 px-4 py-3 sm:py-2 text-xs font-semibold text-gray-500 dark:bg-gray-700 dark:text-gray-400">
                                            Unavailable
                                        </span>
                                    ) : (
                                        <Link
                                            href={isSignedIn ? '/user/rentals/create' : '/register'}
                                            className="flex-none rounded-lg bg-blue-600 px-4 py-3 sm:py-2 text-xs font-semibold text-white hover:bg-blue-700 transition-colors"
                                        >
                                            {isSignedIn ? 'Request' : 'Sign up'}
                                        </Link>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                )}
            </DialogContent>
        </Dialog>
    );
}

export default AllTanksModal;
