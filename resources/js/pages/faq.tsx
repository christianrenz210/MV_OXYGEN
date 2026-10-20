import { Head, Link, usePage } from '@inertiajs/react';
import { SiteFooter } from '@/components/site-footer';
import { SiteHeader } from '@/components/site-header';
import { useState, useEffect } from 'react';

/**
 * The questions, kept as data so the markup below stays one accordion instead
 * of eight hand-written copies.
 *
 * `id` is what /faq?open=N points at, so these numbers are a public contract —
 * the home page links to 3 (delivery) and the site footer to 4 (safety).
 */
const FAQS: { id: number; question: string; answer: string }[] = [
    {
        id: 1,
        question: 'How do I rent an oxygen tank?',
        answer:
            'Simply register for an account, browse our available tanks, and select the rental period that suits your needs. We offer flexible rental options from daily to monthly plans.',
    },
    {
        id: 2,
        question: 'What types of oxygen tanks do you offer?',
        answer:
            'We offer medical and industrial oxygen, acetylene, argon and nitrogen, in sizes from portable cylinders to larger stationary tanks. Availability is shown live on the home page.',
    },
    {
        id: 3,
        question: 'Is delivery available?',
        answer:
            'Yes, we offer delivery services within Metro Manila and surrounding areas. Delivery fees may apply depending on your location. Same-day delivery is available for emergency requests.',
    },
    {
        id: 4,
        question: 'What safety measures should I follow?',
        answer:
            'Keep tanks upright, away from heat sources and open flames. Ensure proper ventilation in the usage area. Our team provides comprehensive safety guidelines with every rental.',
    },
    {
        id: 5,
        question: 'How do I track my rental?',
        answer:
            'Each rental comes with a unique tracking number (e.g. MV-O2X7K9L3). You can track it in real time by entering the number on our home page or the track page, and you can also view the status and activity timeline from your dashboard under "My Rentals".',
    },
    {
        id: 6,
        question: 'Why do I need to verify my email with OTP?',
        answer:
            'OTP (One-Time Password) email verification keeps your account secure. After registering, a code is sent to your email. Enter it on the verification page to activate your account before you can log in and submit rental requests.',
    },
    {
        id: 7,
        question: 'What payment methods do you accept?',
        answer:
            'We accept cash, GCash, and card payments. For GCash transactions, you will need to provide the reference number and payment details for verification. A security deposit may be required for tank rentals.',
    },
    {
        id: 8,
        question: 'Can I cancel or modify my rental request?',
        answer:
            'Yes, you can cancel pending requests from your dashboard. Once a request is confirmed or the tank is in transit, cancellation may not be possible. For modifications, please contact our support team or visit the store.',
    },
];

export default function FAQ() {

    // A link may point at one question (/faq?open=3), so it opens on arrival
    // instead of landing the reader on a wall of collapsed rows. Read from
    // Inertia's url, not window.location once: following "Safety Guidelines"
    // in the footer while already on this page reuses the component, so a
    // one-time read left the question shut and nothing showed where to look.
    const { url } = usePage();
    const requestedFaq = (() => {
        const raw = new URLSearchParams(url.split('?')[1] ?? '').get('open');
        const n = raw ? parseInt(raw, 10) : NaN;
        return Number.isFinite(n) ? n : null;
    })();
    const [openFaq, setOpenFaq] = useState<number | null>(requestedFaq);
    // The question a link brought the reader to, highlighted for a moment.
    const [arrivedAt, setArrivedAt] = useState<number | null>(null);

    useEffect(() => {
        if (requestedFaq === null) return;
        setOpenFaq(requestedFaq);
        setArrivedAt(requestedFaq);
        const scroll = setTimeout(() => {
            document
                .querySelector(`[data-faq-id="${requestedFaq}"]`)
                ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 200);
        const fade = setTimeout(() => setArrivedAt(null), 4000);
        return () => {
            clearTimeout(scroll);
            clearTimeout(fade);
        };
    }, [requestedFaq, url]);

    return (
        <>
            <Head title="FAQ - MV Oxygen Trading">
                <link rel="preconnect" href="https://fonts.bunny.net" />
                <link href="https://fonts.bunny.net/css?family=instrument-sans:400,500,600" rel="stylesheet" />
            </Head>
            <div className="flex flex-col items-center bg-[#f4f7fc] pt-20 pb-16 px-6 text-[#101828] lg:px-8 dark:bg-[#0a0f1c]">
                <SiteHeader />

                {/* Hero */}
                <header className="max-w-3xl mx-auto text-center pt-14 pb-8 animate-fadeInUp">
                    <span className="inline-flex items-center gap-2 text-[0.72rem] font-semibold uppercase tracking-[0.09em] text-teal-700 dark:text-teal-400 mb-3.5">
                        <span className="h-1.5 w-1.5 rounded-full bg-teal-600 dark:bg-teal-400" />
                        Support
                    </span>
                    <h1 className="text-[clamp(1.9rem,4.5vw,2.6rem)] font-extrabold tracking-tight text-gray-900 dark:text-gray-100 mb-3">
                        Frequently Asked Questions
                    </h1>
                    <p className="mx-auto max-w-[46ch] text-[1.02rem] leading-relaxed text-gray-600 dark:text-gray-400">
                        Everything you need to know about our oxygen tank rental services.
                    </p>
                </header>

                {/* Accordion */}
                <div className="w-full max-w-3xl mx-auto flex flex-col gap-2.5">
                    {FAQS.map((faq, index) => {
                        const isOpen = openFaq === faq.id;
                        const isArrival = arrivedAt === faq.id;

                        return (
                            <div
                                key={faq.id}
                                data-faq-id={faq.id}
                                className={`scroll-mt-28 overflow-hidden rounded-xl border bg-white transition-all duration-500 dark:bg-gray-800 ${
                                    isArrival
                                        ? 'border-blue-600 ring-4 ring-blue-400/40 shadow-lg shadow-blue-500/20 dark:border-blue-400 dark:ring-blue-400/30'
                                        : isOpen
                                          ? 'border-blue-600 dark:border-blue-500'
                                          : 'border-gray-200 dark:border-gray-700'
                                }`}
                            >
                                {isArrival && (
                                    <div className="flex items-center gap-2 bg-blue-600 px-5 py-1.5 text-xs font-semibold text-white dark:bg-blue-500">
                                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
                                        You're here: the answer you were looking for
                                    </div>
                                )}
                                <button
                                    type="button"
                                    aria-expanded={isOpen}
                                    onClick={() => setOpenFaq(isOpen ? null : faq.id)}
                                    className={`flex w-full items-center justify-between gap-4 px-5 py-[18px] text-left transition-colors ${
                                        isOpen
                                            ? 'bg-gray-50 dark:bg-gray-700/50'
                                            : 'hover:bg-gray-50 dark:hover:bg-gray-700/40'
                                    }`}
                                >
                                    <span className="flex-1 font-bold text-gray-900 dark:text-gray-100">
                                        <span className="mr-3 hidden text-[0.72rem] font-medium tabular-nums text-gray-400 dark:text-gray-500 sm:inline">
                                            {String(index + 1).padStart(2, '0')}
                                        </span>
                                        {faq.question}
                                    </span>
                                    <svg
                                        aria-hidden="true"
                                        viewBox="0 0 20 20"
                                        fill="none"
                                        className={`h-5 w-5 flex-none transition-transform duration-200 ${
                                            isOpen ? 'rotate-180 text-blue-600 dark:text-blue-400' : 'text-gray-500 dark:text-gray-400'
                                        }`}
                                    >
                                        <path d="M5 7.5 10 12.5 15 7.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                                    </svg>
                                </button>

                                {/* Grid-rows trick: animates open/closed without a fixed max-height. */}
                                <div
                                    className={`grid transition-[grid-template-rows] duration-200 ease-out ${
                                        isOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
                                    }`}
                                >
                                    <div className="overflow-hidden">
                                        <p className="max-w-[60ch] px-5 pb-5 text-[0.94rem] leading-relaxed text-gray-600 dark:text-gray-400 sm:pl-[52px]">
                                            {faq.answer}
                                        </p>
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>

                {/* Still stuck? */}
                <div className="w-full max-w-3xl mx-auto mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-gray-200 pt-6 dark:border-gray-700">
                    <p className="text-[0.92rem] text-gray-600 dark:text-gray-400">
                        Can&rsquo;t find what you&rsquo;re looking for?
                    </p>
                    <Link
                        href="/contact"
                        className="inline-block rounded-lg bg-blue-600 px-5 py-2.5 text-[0.88rem] font-semibold text-white transition-colors hover:bg-blue-700"
                    >
                        Contact support
                    </Link>
                </div>
            </div>

            <SiteFooter />
        </>
    );
}
