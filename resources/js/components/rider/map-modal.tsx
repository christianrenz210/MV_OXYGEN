import { X } from 'lucide-react';
import { lazy, Suspense, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { type RiderTask } from './types';

// Loaded only when a map is opened.
const RouteMap = lazy(() => import('./route-map'));

/** The map full screen, inside the app: the stops' pins and the road route from where the rider is. */
export function MapModal({
    title,
    subtitle,
    stops,
    routeTo,
    onSelect,
    onClose,
}: {
    title: string;
    subtitle?: string | null;
    stops: RiderTask[];
    routeTo?: RiderTask | null;
    onSelect?: (task: RiderTask) => void;
    onClose: () => void;
}) {
    const unpinned = stops.every((s) => s.lat === null || s.lng === null);

    // Esc closes it, like the other rider dialogs.
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

    return createPortal(
        <div className="fixed inset-0 z-[1000] flex flex-col bg-white dark:bg-gray-800" role="dialog" aria-modal="true" aria-label={title}>
            <div className="flex items-start justify-between gap-3 border-b border-gray-200 px-4 py-3 dark:border-gray-700">
                <div className="min-w-0">
                    <p className="truncate font-semibold text-gray-900 dark:text-gray-100">{title}</p>
                    {subtitle && <p className="truncate text-xs text-gray-500 dark:text-gray-400">{subtitle}</p>}
                </div>
                <button type="button" onClick={onClose} aria-label="Close map" className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300">
                    <X className="h-6 w-6" />
                </button>
            </div>
            <div className="relative min-h-0 flex-1">
                <Suspense fallback={<div className="flex h-full items-center justify-center text-sm text-gray-400">Loading map…</div>}>
                    <RouteMap stops={stops} routeTo={routeTo} onSelect={onSelect} />
                </Suspense>
                {unpinned && (
                    <p className="absolute inset-x-3 top-3 z-[500] rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 shadow dark:bg-amber-900/80 dark:text-amber-100">
                        {stops.length === 1 ? 'This address has' : 'These addresses have'} no map pin yet, so only the area is shown. Follow the address in the task details.
                    </p>
                )}
            </div>
            <p className="border-t border-gray-200 px-4 py-2 text-xs text-gray-500 dark:border-gray-700 dark:text-gray-400">
                The blue line is the road route from where you are (allow location on your phone).
            </p>
        </div>,
        document.body,
    );
}
