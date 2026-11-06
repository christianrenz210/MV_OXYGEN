import { usePoll } from '@inertiajs/react';
import { useEffect, useRef } from 'react';
import { showToast } from '@/lib/toast';

/**
 * Keep a page current without a refresh: re-fetch the listed props every few
 * seconds (an Inertia partial reload — the page, its form fields and scroll
 * stay as they are).
 *
 * There are no websockets on Vercel's serverless functions, so this polls.
 * A tab in the background polls at a tenth of the rate, which keeps the
 * Cloudflare request quota for pages.dev safe.
 */
export function useLiveRefresh(only: string[], intervalMs = 15_000) {
    usePoll(intervalMs, { only });
}

/**
 * Say so when a refresh brings items that were not there before — a rider's
 * newly assigned delivery, say. The first list seen is not announced.
 */
export function useAnnounceNew<T>(items: T[], idOf: (item: T) => number | string, message: (item: T) => string) {
    const seen = useRef<Set<number | string> | null>(null);

    useEffect(() => {
        const ids = new Set(items.map(idOf));
        if (seen.current) {
            for (const item of items) {
                if (!seen.current.has(idOf(item))) {
                    showToast(message(item));
                }
            }
        }
        seen.current = ids;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [items]);
}
