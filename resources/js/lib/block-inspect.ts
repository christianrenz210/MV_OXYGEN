/**
 * Turns off the keyboard shortcuts and the right-click menu that open the
 * browser's developer tools (Inspect, Console, View Source, Save Page) on
 * every page.
 *
 * Covers Chrome, Edge, Firefox, Opera and Safari on Windows, Linux and macOS.
 * Keys are matched by `event.code` because on macOS holding Option changes
 * `event.key` (Option+I types "ˆ").
 *
 * A page can only stop its own shortcuts: the browser's own menu (⋮ → More
 * tools → Developer tools) still opens them. The desktop app turns them off
 * completely (desktop/main.js, `devTools: false`).
 */

// Ctrl+Shift+<key> on Windows/Linux, Cmd+Option+<key> on macOS.
// I = DevTools, J = Console, C = Inspect element, K = Firefox console,
// E = Firefox network, M = responsive design mode.
const DEVTOOLS_KEYS = new Set(['KeyI', 'KeyJ', 'KeyC', 'KeyK', 'KeyE', 'KeyM']);

function opensDevTools(e: KeyboardEvent): boolean {
    // F12 alone or with any modifier.
    if (e.code === 'F12' || e.key === 'F12') return true;

    const ctrlOrCmd = e.ctrlKey || e.metaKey;
    if (!ctrlOrCmd) return false;

    // Ctrl+Shift+I/J/C/K/E/M, Cmd+Option+I/J/C/…, Cmd+Shift+C (Safari).
    if ((e.shiftKey || e.altKey) && DEVTOOLS_KEYS.has(e.code)) return true;

    // View source: Ctrl+U, Cmd+Option+U.
    if (e.code === 'KeyU') return true;

    // Save page (the saved copy is the page's source): Ctrl+S, Cmd+S.
    if (e.code === 'KeyS') return true;

    return false;
}

function stop(e: Event): void {
    e.preventDefault();
    e.stopPropagation();
}

export function blockInspect(): void {
    // Opt out for local debugging: VITE_ALLOW_INSPECT=true in .env, then rebuild.
    if (import.meta.env.VITE_ALLOW_INSPECT === 'true') return;

    // Capture phase on window: runs before any page or input handler.
    window.addEventListener(
        'keydown',
        (e) => {
            if (opensDevTools(e)) stop(e);
        },
        { capture: true },
    );

    // Right-click → "Inspect".
    window.addEventListener('contextmenu', stop, { capture: true });
}
