import { router, usePage } from '@inertiajs/react';
import { AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';

interface LowStockTank {
    tank_type: string;
    quantity: number;
}

interface LowStockShared {
    count: number;
    threshold: number;
    tanks: LowStockTank[];
}

/**
 * Standing low-stock warning for the app header.
 *
 * Renders nothing when stock is healthy, so it reads as an exception rather
 * than furniture. The threshold comes from config/tanks.php via shared props,
 * which is the same number the public availability badges and the inventory
 * alert use — the header cannot disagree with the rest of the app.
 */
export function LowStockWarning() {
    const { lowStock } = usePage<{ lowStock?: LowStockShared }>().props;

    if (!lowStock || lowStock.count === 0) {
        return null;
    }

    const { count, threshold, tanks } = lowStock;

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button
                    variant="ghost"
                    size="icon"
                    className="relative text-amber-600 hover:bg-amber-50 hover:text-amber-700 dark:text-amber-400 dark:hover:bg-amber-900/30"
                    title={`${count} tank ${count === 1 ? 'type is' : 'types are'} low on stock`}
                    aria-label={`Low stock warning: ${count} tank ${count === 1 ? 'type' : 'types'}`}
                >
                    <AlertTriangle className="h-5 w-5" />
                    <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-white">
                        {count}
                    </span>
                </Button>
            </DropdownMenuTrigger>

            <DropdownMenuContent align="end" className="w-72 p-0">
                <div className="flex items-start gap-2.5 border-b border-gray-200 p-3 dark:border-gray-700">
                    <span className="mt-0.5 flex h-7 w-7 flex-none items-center justify-center rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">
                        <AlertTriangle className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                        <p className="text-sm font-bold text-gray-900 dark:text-gray-100">Low Stock</p>
                        <p className="text-xs text-gray-600 dark:text-gray-400">
                            At or below {threshold} {threshold === 1 ? 'cylinder' : 'cylinders'}
                        </p>
                    </div>
                </div>

                <ul className="max-h-64 overflow-y-auto py-1">
                    {tanks.map((tank) => (
                        <li
                            key={tank.tank_type}
                            className="flex items-center justify-between gap-3 px-3 py-2 text-sm"
                        >
                            <span className="truncate text-gray-800 dark:text-gray-100">{tank.tank_type}</span>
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

                <div className="border-t border-gray-200 p-2 dark:border-gray-700">
                    <button
                        type="button"
                        onClick={() => router.visit('/inventory')}
                        className="w-full rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-700"
                    >
                        Open Inventory
                    </button>
                </div>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

export default LowStockWarning;
