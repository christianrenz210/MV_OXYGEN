import { useEffect, useRef } from 'react';

interface UseInfiniteScrollOptions {
    hasMore: boolean;
    isLoading?: boolean;
    rootMargin?: string;
    onLoadMore: () => void;
}

export function useInfiniteScroll({
    hasMore,
    isLoading = false,
    rootMargin = '200px',
    onLoadMore,
}: UseInfiniteScrollOptions) {
    const sentinelRef = useRef<HTMLDivElement | null>(null);
    const callbackRef = useRef(onLoadMore);
    callbackRef.current = onLoadMore;

    useEffect(() => {
        const node = sentinelRef.current;
        if (!node || !hasMore || isLoading) {
            return;
        }

        const observer = new IntersectionObserver(
            (entries) => {
                if (entries[0]?.isIntersecting) {
                    callbackRef.current();
                }
            },
            { rootMargin },
        );

        observer.observe(node);

        return () => observer.disconnect();
    }, [hasMore, isLoading, rootMargin]);

    return sentinelRef;
}
