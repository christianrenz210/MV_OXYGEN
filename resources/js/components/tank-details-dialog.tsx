import { useEffect, useState } from 'react';
import { Link } from '@inertiajs/react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { TankArt } from '@/components/tank-art';
import type { TankOption } from '@/components/all-tanks-modal';

/**
 * One tank, opened from the home page: what is inside, what it is for and what
 * it costs, before anyone has to sign in. Someone sent out to rent a tank can
 * check they have the right one first.
 *
 * "Rent Now" opens Request a Rental on this tank. A visitor who is not signed
 * in is asked to first; logging in from here comes straight back to the form.
 */

const peso = (n: number) => `₱${n.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

interface Props {
    tank: TankOption | null;
    onOpenChange: (open: boolean) => void;
    isSignedIn?: boolean;
    lowStockThreshold?: number;
}

export function TankDetailsDialog({ tank, onOpenChange, isSignedIn = false, lowStockThreshold = 10 }: Props) {
    const [askSignIn, setAskSignIn] = useState(false);

    // Each tank opens on its details, not on the last one's sign-in prompt.
    useEffect(() => setAskSignIn(false), [tank?.tank_type]);

    if (!tank) return null;

    const outOfStock = tank.quantity <= 0;
    const lowStock = !outOfStock && tank.quantity <= lowStockThreshold;
    const requestUrl = `/user/rentals/create?tank=${encodeURIComponent(tank.tank_type)}`;

    return (
        <Dialog open={Boolean(tank)} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>{tank.tank_type}</DialogTitle>
                    <DialogDescription>Tank for rent — check the details before you rent.</DialogDescription>
                </DialogHeader>

                <div className="flex items-center justify-center rounded-xl bg-gray-100 py-4 dark:bg-gray-800">
                    <TankArt src={tank.image} fallbackSrc={tank.artwork_url} alt={`${tank.tank_type} tank`} className="h-40" />
                </div>

                {tank.description && <p className="text-sm leading-relaxed text-gray-700 dark:text-gray-300">{tank.description}</p>}

                <dl className="divide-y divide-gray-200 rounded-xl border border-gray-200 text-sm dark:divide-gray-700 dark:border-gray-700">
                    {tank.contents && (
                        <div className="flex justify-between gap-4 px-4 py-2.5">
                            <dt className="text-gray-500 dark:text-gray-400">Content</dt>
                            <dd className="text-right font-medium text-gray-900 dark:text-gray-100">{tank.contents}</dd>
                        </div>
                    )}
                    <div className="flex justify-between gap-4 px-4 py-2.5">
                        <dt className="text-gray-500 dark:text-gray-400">Content / refill price</dt>
                        <dd className="text-right font-semibold text-gray-900 dark:text-gray-100">{peso(tank.price)} per cylinder</dd>
                    </div>
                    {tank.deposit != null && (
                        <div className="flex justify-between gap-4 px-4 py-2.5">
                            <dt className="text-gray-500 dark:text-gray-400">Tank deposit</dt>
                            <dd className="text-right font-medium text-gray-900 dark:text-gray-100">
                                {peso(tank.deposit)} <span className="block text-xs font-normal text-gray-500 dark:text-gray-400">refundable when the tank is returned</span>
                            </dd>
                        </div>
                    )}
                    <div className="flex justify-between gap-4 px-4 py-2.5">
                        <dt className="text-gray-500 dark:text-gray-400">Availability</dt>
                        <dd
                            className={`text-right font-medium ${
                                outOfStock ? 'text-red-600 dark:text-red-400' : lowStock ? 'text-amber-600 dark:text-amber-400' : 'text-green-600 dark:text-green-400'
                            }`}
                        >
                            {outOfStock ? 'Out of stock' : lowStock ? `Low stock — ${tank.quantity} left` : `${tank.quantity} in stock`}
                        </dd>
                    </div>
                </dl>

                {outOfStock ? (
                    <span className="block rounded-lg bg-gray-200 px-4 py-3 text-center text-sm font-semibold text-gray-500 dark:bg-gray-700 dark:text-gray-400">
                        Unavailable right now
                    </span>
                ) : isSignedIn ? (
                    <Link href={requestUrl} className="block rounded-lg bg-blue-600 px-4 py-3 text-center text-sm font-semibold text-white transition-colors hover:bg-blue-700">
                        Rent Now
                    </Link>
                ) : askSignIn ? (
                    <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 dark:border-blue-800 dark:bg-blue-900/20">
                        <p className="font-semibold text-gray-900 dark:text-gray-100">Sign in to rent this tank</p>
                        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
                            You need an account to send a rental request. After you log in, the request form opens with {tank.tank_type} already chosen.
                        </p>
                        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                            {/* The form needs a signed-in customer: the login page sends them back to it. */}
                            <Link href={requestUrl} className="rounded-lg bg-blue-600 px-4 py-2.5 text-center text-sm font-semibold text-white transition-colors hover:bg-blue-700">
                                Log in
                            </Link>
                            <Link
                                href="/register"
                                className="rounded-lg border border-blue-600 px-4 py-2.5 text-center text-sm font-semibold text-blue-600 transition-colors hover:bg-blue-600 hover:text-white dark:border-blue-500 dark:text-blue-400"
                            >
                                Create an account
                            </Link>
                        </div>
                    </div>
                ) : (
                    <button
                        type="button"
                        onClick={() => setAskSignIn(true)}
                        className="block w-full rounded-lg bg-blue-600 px-4 py-3 text-center text-sm font-semibold text-white transition-colors hover:bg-blue-700"
                    >
                        Rent Now
                    </button>
                )}
            </DialogContent>
        </Dialog>
    );
}

export default TankDetailsDialog;
