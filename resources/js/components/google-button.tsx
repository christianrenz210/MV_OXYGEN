/**
 * "Continue with Google" in Google's own white style, under an "or" divider;
 * it sits at the bottom of the Login and Register pages. A plain link, not an
 * Inertia visit: the browser has to leave for Google's sign-in page.
 * Customers only — staff accounts are refused there.
 *
 * `themed` follows the light/dark theme (Login); without it the button stays
 * white, for pages that are light only.
 */
export function GoogleButton({ label = 'Continue with Google', intent = 'login', themed = false }: { label?: string; intent?: 'login' | 'register'; themed?: boolean }) {
    const dark = themed;
    return (
        <div className="mt-4">
            <div className={`mb-4 flex items-center gap-3 text-xs uppercase tracking-wide text-gray-400 ${dark ? 'dark:text-[#8FA6E0]' : ''}`}>
                <span className={`h-px flex-1 bg-gray-200 ${dark ? 'dark:bg-[#1F3277]' : ''}`} />
                or
                <span className={`h-px flex-1 bg-gray-200 ${dark ? 'dark:bg-[#1F3277]' : ''}`} />
            </div>
            <a
                href={`/auth/google/redirect?intent=${intent}`}
                className={`flex w-full items-center justify-center gap-3 rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm font-medium text-gray-800 shadow-sm transition-colors hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                    dark ? 'dark:border-[#1F3277] dark:bg-[#122463] dark:text-[#EAF3FE] dark:hover:bg-[#1B2A6E] dark:focus:ring-[#7692FF]' : ''
                }`}
            >
                <GoogleLogo />
                {label}
            </a>
        </div>
    );
}

function GoogleLogo() {
    return (
        <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
            <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
            <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
            <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
            <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
        </svg>
    );
}
