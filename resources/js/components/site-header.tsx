import { Link, usePage } from '@inertiajs/react';
import { useState } from 'react';
import { ThemeToggle } from '@/components/theme-toggle';
import { type SharedData } from '@/types';

/**
 * The public site's top bar — Home, FAQ and Contact all render this one, so
 * the links, Log in / Sign up and the light/dark switch cannot drift apart
 * between pages. Log in and Sign up sit side by side at every width: on a
 * tablet Log in also stays in the bar, and on a phone or tablet both are at
 * the top of the menu.
 *
 * The logo takes the visitor back to the top of whatever page they are on.
 */
export function SiteHeader() {
    const { url, props: { auth } } = usePage<SharedData>();
    const [isMenuOpen, setIsMenuOpen] = useState(false);
    const currentPath = (url || '').split('?')[0];

    const backToTop = () => {
        setIsMenuOpen(false);
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const navLink = (path: string) =>
        `inline-block px-5 py-1.5 text-sm leading-normal transition-colors ${
            currentPath === path
                ? 'text-blue-600 border-b-2 border-blue-600 dark:text-blue-400 dark:border-blue-400'
                : 'text-[#1b1b18] hover:text-blue-600 dark:text-[#EDEDEC] dark:hover:text-blue-400'
        }`;
    const mobileLink = 'inline-block px-5 py-2 text-sm leading-normal text-[#1b1b18] hover:text-blue-600 dark:text-[#EDEDEC] dark:hover:text-blue-400 transition-colors';
    const loginBtn = 'inline-flex whitespace-nowrap items-center justify-center rounded-md border border-blue-600 bg-white px-4 py-2 text-sm font-semibold leading-normal text-blue-600 hover:bg-blue-50 dark:border-blue-500 dark:bg-transparent dark:text-blue-400 dark:hover:bg-blue-950 transition-colors';
    const signUpBtn = 'inline-flex whitespace-nowrap items-center justify-center rounded-md border border-blue-600 bg-blue-600 px-4 py-2 text-sm font-semibold leading-normal text-white hover:bg-blue-700 dark:border-blue-500 transition-colors';

    return (
        <header className="fixed top-0 left-0 right-0 z-50 w-full px-6 pt-4 pb-3 text-sm bg-white/95 backdrop-blur-sm border-b border-gray-200 dark:bg-gray-950/95 dark:border-gray-800 transition-all duration-300 ease-in-out">
            <nav className="flex items-center justify-between">
                <button
                    type="button"
                    onClick={backToTop}
                    className="flex items-center gap-3 rounded-lg text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                    aria-label="Back to top"
                    title="Back to top"
                >
                    <img src="/images/mv-oxygen-logo.png" alt="MV Oxygen Trading Logo" className="w-10 h-10" />
                    <span className="text-lg font-semibold text-[#1b1b18] dark:text-[#EDEDEC]">MV Oxygen Trading</span>
                </button>

                {/* Desktop Navigation */}
                <div className="hidden lg:flex items-center gap-3 flex-1 justify-center">
                    <a href="/" className={navLink('/')}>Home</a>
                    <Link href="/faq" className={navLink('/faq')}>FAQ</Link>
                    <Link href="/contact" className={navLink('/contact')}>Contact</Link>
                    {auth.user && (
                        <Link href={route('dashboard')} className={navLink('/dashboard')}>Dashboard</Link>
                    )}
                </div>

                {/* Theme + Log in / Sign up */}
                <div className="hidden lg:flex items-center gap-2">
                    <ThemeToggle />
                    {!auth.user && (
                        <>
                            <Link href={route('login')} className={loginBtn}>Log in</Link>
                            <Link href={route('register')} className={signUpBtn}>Sign up</Link>
                        </>
                    )}
                </div>

                {/* Phone / tablet: theme, Log in, menu button */}
                <div className="flex items-center gap-1 lg:hidden">
                    <ThemeToggle />
                    {!auth.user && (
                        <Link href={route('login')} className={`${loginBtn.replace('inline-flex', 'hidden sm:inline-flex')} ml-2 mr-1 px-3 py-1.5`}>Log in</Link>
                    )}
                    <button
                        type="button"
                        onClick={() => setIsMenuOpen(!isMenuOpen)}
                        aria-label={isMenuOpen ? 'Close menu' : 'Open menu'}
                        className="p-2 rounded-md text-[#1b1b18] dark:text-[#EDEDEC] hover:bg-gray-100 dark:hover:bg-gray-800 transition-all duration-200 ease-in-out"
                    >
                        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            {isMenuOpen ? (
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                            ) : (
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                            )}
                        </svg>
                    </button>
                </div>
            </nav>

            {/* Mobile Menu */}
            <div className={`lg:hidden overflow-hidden transition-all duration-300 ease-in-out ${isMenuOpen ? 'max-h-96 opacity-100' : 'max-h-0 opacity-0'}`}>
                <div className="mt-4 pt-4 border-t border-gray-200 dark:border-gray-700">
                    <div className="flex flex-col space-y-3">
                        {!auth.user && (
                            <div className="grid grid-cols-2 gap-2 px-5 pb-1">
                                <Link href={route('login')} className={loginBtn}>Log in</Link>
                                <Link href={route('register')} className={signUpBtn}>Sign up</Link>
                            </div>
                        )}
                        <a href="/" className={mobileLink}>Home</a>
                        <Link href="/faq" className={mobileLink}>FAQ</Link>
                        <Link href="/contact" className={mobileLink}>Contact</Link>
                        {/* The hero's Call Us lives here on a phone. */}
                        <a href="tel:+639773305640" title="Call 0977-330-5640" className={mobileLink}>Call Us</a>
                        {auth.user && <Link href={route('dashboard')} className={mobileLink}>Dashboard</Link>}
                    </div>
                </div>
            </div>
        </header>
    );
}

export default SiteHeader;
