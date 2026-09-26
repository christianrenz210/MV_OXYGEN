import { useState } from 'react';

/**
 * A tank's photo, with a drawn fallback.
 *
 * Uploaded tank images live in storage, which does not persist on the read-only
 * filesystem this app is deployed to, so a saved path often 404s. The bundled
 * placeholder PNG is a 1x1 transparent pixel, so the fallback is drawn inline
 * rather than pointing at a file that renders as nothing.
 *
 * The fallback is held in state because reassigning img.src imperatively is
 * undone by React on the next render.
 */
export function TankArt({
    src,
    fallbackSrc,
    alt,
    className = 'h-32',
}: {
    src?: string | null;
    /**
     * The catalogue cylinder for this gas, used when no photo was uploaded or
     * the uploaded one fails to load. Only a gas we have no drawing for falls
     * all the way through to the grey outline below.
     */
    fallbackSrc?: string | null;
    alt: string;
    /** Height utility for the art; both branches use it so sizes stay in step. */
    className?: string;
}) {
    const [failed, setFailed] = useState(false);

    const shown = (!failed && src) || fallbackSrc || null;

    if (!shown) {
        return (
            <svg
                viewBox="0 0 48 128"
                role="img"
                aria-label={`${alt} (no photo available)`}
                className={`${className} w-auto text-gray-300 dark:text-gray-600`}
            >
                <rect x="19" y="4" width="10" height="12" rx="2" fill="currentColor" />
                <rect x="15" y="14" width="18" height="8" rx="2" fill="currentColor" />
                <rect x="8" y="20" width="32" height="104" rx="16" fill="currentColor" />
            </svg>
        );
    }

    return (
        <img
            src={shown}
            alt={alt}
            className={`${className} w-auto object-contain`}
            // Only the uploaded photo can fail into the fallback; if the
            // catalogue drawing itself is missing the grey outline shows.
            onError={() => setFailed(true)}
        />
    );
}

export default TankArt;
