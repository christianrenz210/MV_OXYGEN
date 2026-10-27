import '../css/app.css';

import { createInertiaApp, router } from '@inertiajs/react';
import { resolvePageComponent } from 'laravel-vite-plugin/inertia-helpers';
import { createRoot } from 'react-dom/client';
import { route as routeFn } from 'ziggy-js';
import { initializeTheme } from './hooks/use-appearance';
import { Toaster } from '@/components/ui/sonner';
import { ServerErrorModal, type ServerErrorDestinations } from '@/components/server-error-modal';
import { keepDeviceId } from '@/lib/device-id';
import { blockInspect, setBlockInspect } from '@/lib/block-inspect';
import { guardNumberInputs } from '@/lib/number-inputs';
import { fadeScrollbars } from '@/lib/scrollbars';

declare global {
    const route: typeof routeFn;
}

const appName = import.meta.env.VITE_APP_NAME || 'Laravel';

/**
 * A tab opened before a deploy still runs the old build, and the old build
 * asks for page files by their old hashed names. Each Vercel deployment only
 * serves its own files, so those requests fail ("disallowed MIME type") and
 * the page never opens. Reloading once fetches the new build.
 *
 * Guarded so a genuinely missing file cannot cause a reload loop.
 */
function reloadForNewBuild(): void {
    const key = 'mv-reloaded-for-build-at';
    try {
        const last = Number(sessionStorage.getItem(key) ?? 0);
        if (Date.now() - last < 10_000) return;
        sessionStorage.setItem(key, String(Date.now()));
    } catch {
        // No sessionStorage (private mode): still reload once.
    }
    window.location.reload();
}

// Vite fires this when a lazily loaded file fails to load.
window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    reloadForNewBuild();
});

createInertiaApp({
    title: (title) => `${title} - ${appName}`,
    resolve: (name) =>
        resolvePageComponent(`./pages/${name}.tsx`, import.meta.glob('./pages/**/*.tsx')).catch((error) => {
            reloadForNewBuild();
            throw error;
        }),
    setup({ el, App, props }) {
        const root = createRoot(el);
        // Admin → Security → "Block Inspect"; only an explicit false turns it off.
        setBlockInspect(props.initialPage.props.blockInspect !== false);

        root.render(
            <>
                <App {...props} />
                <Toaster />
                {/* Server errors on every page, public ones included. */}
                <ServerErrorModal destinations={props.initialPage.props.serverError as ServerErrorDestinations | undefined} />
            </>
        );
    },
    progress: {
        color: '#4B5563',
    },
});

// This will set light / dark mode on load...
initializeTheme();

// Admin → Security: keep this browser's device id in its cookie and its storage.
keepDeviceId();

// Number fields take digits and a point only: no "e", no 50,000,000,000,000,000,000 tanks.
guardNumberInputs();

// Scrollbars show while scrolling, then fade out.
fadeScrollbars();

// No Inspect / View Source from the keyboard or the right-click menu,
// unless the admin has switched Block Inspect off.
blockInspect();
router.on('navigate', (event) => setBlockInspect(event.detail.page.props.blockInspect !== false));

// Progressive Web App: install + offline viewing of already-visited pages.
// Registered here (not inline in the blade) so it runs under the bundle's CSP.
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('/sw.js').catch(() => {
            // No service worker (e.g. unsupported browser): the app still works online.
        });
    });
}
