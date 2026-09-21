import { Link } from '@inertiajs/react';
import { useEffect, useRef, useState } from 'react';

/**
 * The public site footer.
 *
 * Shared by every public page so the Quick Links set, contact details and
 * business hours cannot drift apart again — they had already diverged three
 * ways before this was extracted.
 *
 * Customer-facing links only; no internal or admin pages belong here.
 */
export function SiteFooter() {
    const [visible, setVisible] = useState(false);
    const ref = useRef<HTMLElement | null>(null);

    useEffect(() => {
        const node = ref.current;
        if (!node) return;

        const observer = new IntersectionObserver(
            (entries) => {
                entries.forEach((entry) => {
                    if (entry.isIntersecting) setVisible(true);
                });
            },
            { threshold: 0.1, rootMargin: '0px 0px -50px 0px' },
        );

        observer.observe(node);
        return () => observer.unobserve(node);
    }, []);

    return (
        <footer
            ref={ref}
            data-footer="true"
            className={`bg-gray-900 text-white py-12 w-full transition-all duration-700 ${visible ? 'animate-fadeInUp' : 'opacity-0'}`}
        >
            <div className="px-6 lg:px-8">
                <div className="max-w-7xl mx-auto">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mb-8">
                        {/* Company Info */}
                        <div>
                            <div className="flex items-center gap-3 mb-4">
                                <img src="/images/mv-oxygen-logo.png" alt="MV Oxygen Trading Logo" className="w-8 h-8" />
                                <span className="text-lg font-semibold">MV Oxygen Trading</span>
                            </div>
                            <p className="text-gray-400 text-sm mb-4">Oxygen Tank Rental Management System</p>
                            <div className="flex items-center gap-4 mt-6">
                                <a
                                    href="https://www.facebook.com/mvoxygentrading"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-gray-400 hover:text-[#1877F2] transition-colors"
                                    aria-label="Facebook"
                                >
                                    <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
                                        <path fillRule="evenodd" d="M22 12c0-5.523-4.477-10-10-10S2 6.477 2 12c0 4.991 3.657 9.128 8.438 9.878v-6.987h-2.54V12h2.54V9.797c0-2.506 1.492-3.89 3.777-3.89 1.094 0 2.238.195 2.238.195v2.46h-1.26c-1.243 0-1.63.771-1.63 1.562V12h2.773l-.443 2.89h-2.33v6.988C18.343 21.128 22 16.991 22 12z" clipRule="evenodd" />
                                    </svg>
                                </a>
                                <a
                                    href="mailto:michael121617@yahoo.com"
                                    className="text-gray-400 hover:text-white transition-colors"
                                    aria-label="Email"
                                >
                                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                                    </svg>
                                </a>
                            </div>
                        </div>

                        {/* Customer Information / Quick Links */}
                        <div>
                            <h4 className="text-lg font-semibold mb-4 text-gray-200">Quick Links</h4>
                            <ul className="space-y-2 text-sm text-gray-400">
                                <li>
                                    <a href="/#rental-options" className="hover:text-white transition-colors">Rental Options</a>
                                </li>
                                <li>
                                    <a href="/#how-it-works" className="hover:text-white transition-colors">How It Works</a>
                                </li>
                                <li>
                                    <Link href="/faq?open=4" className="hover:text-white transition-colors">Safety Guidelines</Link>
                                </li>
                                <li>
                                    <Link href="/terms" className="hover:text-white transition-colors">Rental Terms &amp; Conditions</Link>
                                </li>
                                <li>
                                    <Link href="/privacy" className="hover:text-white transition-colors">Privacy Notice</Link>
                                </li>
                                <li>
                                    <Link href="/faq" className="hover:text-white transition-colors">FAQ</Link>
                                </li>
                                <li>
                                    <Link href="/contact" className="hover:text-white transition-colors">Contact</Link>
                                </li>
                            </ul>
                        </div>

                        {/* Contact Info */}
                        <div>
                            <h4 className="text-lg font-semibold mb-4 text-gray-200">Contact Info</h4>
                            <ul className="space-y-3 text-sm text-gray-400">
                                <li className="flex items-start gap-3">
                                    <svg className="w-5 h-5 mt-0.5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                                    </svg>
                                    <span>0075 Rizal St. Conception General Tinio, Nueva Ecija</span>
                                </li>
                                <li className="flex items-center gap-3">
                                    <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                                    </svg>
                                    <a href="mailto:michael121617@yahoo.com" className="hover:text-white transition-colors">
                                        michael121617@yahoo.com
                                    </a>
                                </li>
                                <li className="flex items-center gap-3">
                                    <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                                    </svg>
                                    <span>0977-330-5640</span>
                                </li>
                                <li className="flex items-start gap-3">
                                    <svg className="w-5 h-5 mt-0.5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                                    </svg>
                                    <span>Business Hours: Monday–Saturday, 8:00 AM–5:00 PM</span>
                                </li>
                            </ul>
                        </div>
                    </div>

                    <div className="pt-8 border-t border-gray-800 text-center text-gray-500 text-sm">
                        © {new Date().getFullYear()} MV Oxygen Trading. All rights reserved.
                    </div>
                </div>
            </div>
        </footer>
    );
}

export default SiteFooter;
