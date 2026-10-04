/**
 * Keeps this browser's device id (Admin → Security) in two places, the
 * mv_vid cookie and localStorage, so clearing one does not give a blocked
 * visitor a fresh identity: whichever is missing is put back from the other.
 *
 * When the cookie had to be restored, the page was already served under a
 * new id, so it asks the server once whether the restored id is blocked and
 * reloads into the "Access blocked" page if it is.
 */
const NAME = 'mv_vid';
const LIFETIME_SECONDS = 730 * 24 * 60 * 60;
const valid = (v: string | null | undefined): v is string => !!v && /^[A-Za-z0-9]{32}$/.test(v);

function readCookie(): string | null {
    const match = document.cookie.split('; ').find((c) => c.startsWith(`${NAME}=`));
    return match ? decodeURIComponent(match.slice(NAME.length + 1)) : null;
}

function writeCookie(id: string): void {
    const secure = window.location.protocol === 'https:' ? '; secure' : '';
    document.cookie = `${NAME}=${id}; path=/; max-age=${LIFETIME_SECONDS}; samesite=lax${secure}`;
}

export function keepDeviceId(): void {
    try {
        const cookie = readCookie();
        const stored = window.localStorage.getItem(NAME);

        if (valid(stored) && stored !== cookie) {
            // The cookie was cleared (the server then issued a new one): the older id wins.
            writeCookie(stored);
            fetch('/session/device-check', { credentials: 'same-origin', headers: { 'X-MV-Device': stored } })
                .then((r) => {
                    if (r.status === 403) window.location.reload();
                })
                .catch(() => undefined);
        } else if (valid(cookie) && !valid(stored)) {
            window.localStorage.setItem(NAME, cookie);
        }
    } catch {
        // No storage (private mode) or cookies off: the cookie alone still works.
    }
}
