import { type SharedData } from '@/types';
import { TankArt } from '@/components/tank-art';
import { AllTanksModal, type TankOption } from '@/components/all-tanks-modal';
import { TankDetailsDialog } from '@/components/tank-details-dialog';
import { Head, Link, usePage } from '@inertiajs/react';
import { SiteFooter } from '@/components/site-footer';
import { SiteHeader } from '@/components/site-header';
import { useRef, useState } from 'react';

export default function Welcome({ tanks = [], tankSizes = [], lowStockThreshold = 10 }: { tanks?: TankOption[]; tankSizes?: string[]; lowStockThreshold?: number }) {
    const { props: { auth } } = usePage<SharedData>();
    const [showAllTanks, setShowAllTanks] = useState(false);
    // Feature card tapped on a touch screen; stays lit until tapped again or
    // another card is tapped. A mouse only ever gets the hover highlight.
    const [selectedFeature, setSelectedFeature] = useState<string | null>(null);
    const lastPointer = useRef<string>('mouse');
    // The tank whose details are open: description, content, Rent Now.
    const [selectedTank, setSelectedTank] = useState<TankOption | null>(null);



    return (
        <>
            <Head title="MV Oxygen Trading">
                <link rel="preconnect" href="https://fonts.bunny.net" />
                <link href="https://fonts.bunny.net/css?family=instrument-sans:400,500,600" rel="stylesheet" />
            </Head>
            <div className="flex flex-col items-center bg-[#f4f7fc] pt-20 pb-20 px-6 text-[#101828] lg:px-8 dark:bg-gray-900">
                <SiteHeader />
                <section id="home" className="w-full flex justify-center">
                    <div className="py-2 lg:py-3 w-full max-w-7xl">
                        <div className="flex flex-col lg:flex-row items-center gap-8 lg:gap-10">
                            {/* Left Content */}
                            <section className="flex-1 order-2 lg:order-1 animate-fadeInUp">
                                <header>
                                    <h1
                                        className="font-bold mb-4 leading-[1.15] text-[#1b1b18] dark:text-[#EDEDEC]"
                                        style={{ fontSize: 'clamp(2rem, 5vw, 3rem)' }}
                                    >
                                        Oxygen Tank Rental Services
                                    </h1>
                                    <p
                                        className="text-[#706f6c] dark:text-[#A1A09A] mb-4 max-w-xl"
                                        style={{ fontSize: 'clamp(1rem, 2vw, 1.125rem)' }}
                                    >
                                        MV Oxygen Tank Trading provides a wide variety of gas cylinders, including medical
                                        oxygen, industrial oxygen, argon, nitrogen, and acetylene, offering reliable rental
                                        and refill services.
                                    </p>
                                    <ul className="mb-6 max-w-xl space-y-1.5 text-sm sm:text-base text-[#706f6c] dark:text-[#A1A09A]">
                                        {[
                                            ['📍', 'Location', 'Poblacion East, General Tinio, Nueva Ecija'],
                                            ['📅', 'Operating Days', 'Monday – Sunday (Daily)'],
                                            ['🕒', 'Operating Hours', '7:00 AM – 4:00 PM'],
                                            ['🌐', 'Online Access', 'Available 24/7'],
                                        ].map(([icon, label, value]) => (
                                            <li key={label} className="flex gap-2">
                                                <span aria-hidden="true">{icon}</span>
                                                <span>
                                                    <span className="font-semibold text-[#1b1b18] dark:text-[#EDEDEC]">{label}:</span> {value}
                                                </span>
                                            </li>
                                        ))}
                                    </ul>
                                </header>

                                <div
                                    className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 animate-fadeInUp"
                                    style={{ animationDelay: '0.2s' }}
                                >
                                    <button
                                        type="button"
                                        onClick={() => setShowAllTanks(true)}
                                        className="inline-flex items-center justify-center gap-2 rounded-lg px-5 py-3 text-white font-semibold whitespace-nowrap transition-all duration-300 hover:scale-105"
                                        style={{ backgroundColor: '#2563EB' }}
                                    >
                                        View Available Tanks
                                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 8l4 4m0 0l-4 4m4-4H3" />
                                        </svg>
                                    </button>
                                    {/* Phone: Log in and Sign up right under it; Call Us moves to the menu. */}
                                    {!auth.user && (
                                        <div className="grid grid-cols-2 gap-3 sm:hidden">
                                            <Link
                                                href={route('login')}
                                                className="inline-flex items-center justify-center rounded-lg border border-blue-600 bg-white px-4 py-3 font-semibold text-blue-600 transition-colors hover:bg-blue-50 dark:border-blue-500 dark:bg-transparent dark:text-blue-400 dark:hover:bg-blue-950"
                                            >
                                                Log in
                                            </Link>
                                            <Link
                                                href={route('register')}
                                                className="inline-flex items-center justify-center rounded-lg border border-blue-600 bg-blue-600 px-4 py-3 font-semibold text-white transition-colors hover:bg-blue-700"
                                            >
                                                Sign up
                                            </Link>
                                        </div>
                                    )}
                                    {/* One tap to the store: oxygen is often needed now. On a phone it is in the menu instead. */}
                                    <a
                                        href="tel:+639773305640"
                                        title="Call 0977-330-5640"
                                        className="hidden sm:inline-flex items-center justify-center gap-2 rounded-lg border border-blue-600 dark:border-blue-500 bg-white dark:bg-transparent px-6 py-3 font-semibold whitespace-nowrap text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950 transition-all duration-300 hover:scale-105"
                                    >
                                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                                        </svg>
                                        Call Us
                                    </a>
                                </div>
                            </section>

                            {/* Right Image: the oxygen cylinder, regulator and tagline, cut out of their watercolor background */}
                            <aside
                                className="flex-1 order-1 lg:order-2 flex items-center justify-center animate-fadeInUp"
                                style={{ animationDelay: '0.3s' }}
                            >
                                <div className="relative w-full max-w-md lg:max-w-lg flex items-center justify-center">
                                    {/* Soft disc sitting behind the cylinders, so the artwork reads as
                                        part of the page rather than a pasted-on cutout. */}
                                    <div
                                        aria-hidden="true"
                                        className="absolute right-0 top-1/2 -translate-y-1/2 w-[88%] aspect-square rounded-full bg-blue-100/70 dark:bg-blue-900/25"
                                    />
                                    {/* Transparent cutout with the tagline in the artwork; in dark
                                        mode a copy with light lettering keeps the tagline readable.
                                        Capping the height keeps the hero from towering over the
                                        short text column beside it. */}
                                    <img
                                        src="images/hero-oxygen.webp"
                                        alt="Oxygen cylinder with regulator and flowmeter — Breathing Support for a Healthier Tomorrow"
                                        className="relative w-full h-auto max-h-[440px] object-contain dark:hidden"
                                    />
                                    <img
                                        src="images/hero-oxygen-dark.webp"
                                        alt="Oxygen cylinder with regulator and flowmeter — Breathing Support for a Healthier Tomorrow"
                                        className="relative hidden w-full h-auto max-h-[440px] object-contain dark:block"
                                    />
                                </div>
                            </aside>
                        </div>

                        {/* What the service does, in customer terms. From lg up this row
                            overlaps the bottom of the hero artwork rather than sitting under it. */}
                        <section className="relative z-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mt-10 lg:-mt-12">
                            {[
                                {
                                    title: 'Flexible Tank Rental',
                                    desc: 'Choose an available oxygen tank and select the rental period that fits your needs.',
                                    icon: 'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z',
                                    delay: '0.4s',
                                },
                                {
                                    title: 'Tank Availability',
                                    desc: 'View the real-time availability of gas tanks, including the number of available, rented, empty, and for-refill tanks.',
                                    icon: 'M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4',
                                    delay: '0.5s',
                                },
                                {
                                    title: 'Rental Tracking',
                                    desc: 'Monitor your confirmed rental, due date, and return status from your account.',
                                    icon: 'M17.657 16.657L13.414 20.9a2 2 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0zM15 11a3 3 0 11-6 0 3 3 0 016 0z',
                                    delay: '0.6s',
                                },
                            ].map((card) => (
                                <article
                                    key={card.title}
                                    tabIndex={0}
                                    data-selected={selectedFeature === card.title}
                                    onPointerDown={(e) => (lastPointer.current = e.pointerType)}
                                    onClick={() => {
                                        if (lastPointer.current === 'mouse') return;
                                        setSelectedFeature((current) => (current === card.title ? null : card.title));
                                    }}
                                    className="flex items-start gap-4 rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-5 shadow-sm transition-[background-color,border-color,box-shadow] duration-250 ease-out animate-fadeInUp cursor-default select-none [-webkit-tap-highlight-color:transparent] outline-none hover-fine:border-blue-400 hover-fine:bg-blue-50 hover-fine:shadow-lg hover-fine:shadow-blue-500/15 dark:hover-fine:border-blue-500 dark:hover-fine:bg-blue-950/60 data-[selected=true]:border-blue-400 data-[selected=true]:bg-blue-50 data-[selected=true]:shadow-lg data-[selected=true]:shadow-blue-500/15 dark:data-[selected=true]:border-blue-500 dark:data-[selected=true]:bg-blue-950/60 focus-visible:border-blue-400 focus-visible:bg-blue-50 focus-visible:ring-2 focus-visible:ring-blue-500/60 dark:focus-visible:border-blue-500 dark:focus-visible:bg-blue-950/60"
                                    style={{ animationDelay: card.delay }}
                                >
                                    <span className="flex-none w-12 h-12 rounded-xl bg-blue-50 dark:bg-blue-900/40 flex items-center justify-center">
                                        <svg
                                            className="w-6 h-6 text-blue-600 dark:text-blue-400"
                                            fill="none"
                                            stroke="currentColor"
                                            strokeWidth={1.8}
                                            viewBox="0 0 24 24"
                                        >
                                            <path strokeLinecap="round" strokeLinejoin="round" d={card.icon} />
                                        </svg>
                                    </span>
                                    <div className="min-w-0">
                                        <h2 className="font-semibold text-base text-gray-900 dark:text-gray-100">
                                            {card.title}
                                        </h2>
                                        <p className="mt-1.5 text-sm leading-relaxed text-[#706f6c] dark:text-gray-400">
                                            {card.desc}
                                        </p>
                                    </div>
                                </article>
                            ))}
                        </section>
                    </div>
                </section>
            </div>


            {/* Available Tanks — built from real inventory, so the public page can
                never advertise stock or a price the system does not actually hold */}
            {tanks.length > 0 && (
                <section id="rental-options" className="w-full bg-white dark:bg-gray-900 py-16 px-6 lg:px-8">
                    <div className="max-w-6xl mx-auto">
                        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-8">
                            <div>
                                <h2 className="text-3xl font-bold text-gray-900 dark:text-gray-100 mb-2">
                                    Available Tanks / Rental Options
                                </h2>
                                <p className="text-gray-500 dark:text-gray-400 max-w-2xl">
                                    Choose from our available tanks. You pick the size when you send a request
                                    {tankSizes.length > 0 ? ` (${tankSizes.join(', ')})` : ''} — every size is
                                    charged at the same rate.
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowAllTanks(true)}
                                className="flex-none inline-flex items-center justify-center gap-2 rounded-lg border border-blue-600 px-4 py-3 sm:py-2 text-sm font-semibold text-blue-600 hover:bg-blue-600 hover:text-white transition-colors dark:border-blue-500 dark:text-blue-400 dark:hover:bg-blue-600 dark:hover:text-white"
                            >
                                View All Tanks
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 8l4 4m0 0l-4 4m4-4H3" />
                                </svg>
                            </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                            {tanks.slice(0, 4).map((tank) => {
                                const outOfStock = tank.quantity <= 0;
                                const lowStock = tank.quantity > 0 && tank.quantity <= lowStockThreshold;

                                return (
                                    <article
                                        key={tank.tank_type}
                                        onClick={() => setSelectedTank(tank)}
                                        className="flex cursor-pointer flex-col rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-5 shadow-sm hover:shadow-md hover:border-blue-300 dark:hover:border-blue-700 transition-shadow"
                                    >
                                        {/* Artwork sits beside the details, so the card stays compact
                                            enough for four to sit in a row without towering. */}
                                        <div className="flex items-start gap-4">
                                            <div className="flex-none w-16 flex items-center justify-center">
                                                <TankArt src={tank.image} fallbackSrc={tank.artwork_url} alt={tank.tank_type + ' tank'} className="h-24" />
                                            </div>

                                            <div className="min-w-0 flex-1">
                                                <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100 leading-snug">
                                                    {tank.tank_type}
                                                </h3>
                                                {tank.contents && <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{tank.contents}</p>}

                                                <p className="mt-2 text-xl font-bold text-gray-900 dark:text-gray-100">
                                                    ₱{tank.price.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                </p>
                                                <p className="text-xs text-gray-500 dark:text-gray-400">content per cylinder</p>
                                                {tank.deposit != null && (
                                                    <p className="text-xs text-gray-500 dark:text-gray-400">
                                                        + ₱{tank.deposit.toLocaleString('en-PH')} refundable deposit
                                                    </p>
                                                )}

                                                <div className="mt-3">
                                                    {outOfStock ? (
                                                        <span className="inline-block rounded-lg px-2.5 py-1 text-xs font-semibold bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300">
                                                            Out of stock
                                                        </span>
                                                    ) : lowStock ? (
                                                        <span className="inline-block rounded-lg px-2.5 py-1 text-xs font-semibold bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">
                                                            Low stock — {tank.quantity} left
                                                        </span>
                                                    ) : (
                                                        <span className="inline-block rounded-lg px-2.5 py-1 text-xs font-semibold bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300">
                                                            Available — {tank.quantity} in stock
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        </div>

                                        <button
                                            type="button"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                setSelectedTank(tank);
                                            }}
                                            className="mt-5 block w-full rounded-lg border border-blue-600 px-4 py-3 sm:py-2.5 text-center text-sm font-semibold text-blue-600 transition-colors hover:bg-blue-600 hover:text-white dark:border-blue-500 dark:text-blue-400 dark:hover:bg-blue-600 dark:hover:text-white"
                                        >
                                            {outOfStock ? 'View details' : 'View details & Rent'}
                                        </button>
                                    </article>
                                );
                            })}
                        </div>
                    </div>
                </section>
            )}

            {/* Opened from the hero and from the tanks section, so it sits outside both */}
            <AllTanksModal
                open={showAllTanks}
                onOpenChange={setShowAllTanks}
                tanks={tanks}
                tankSizes={tankSizes}
                isSignedIn={Boolean(auth?.user)}
                lowStockThreshold={lowStockThreshold}
                onSelect={(tank) => {
                    setShowAllTanks(false);
                    setSelectedTank(tank);
                }}
            />

            <TankDetailsDialog
                tank={selectedTank}
                onOpenChange={(open) => !open && setSelectedTank(null)}
                isSignedIn={Boolean(auth?.user)}
                lowStockThreshold={lowStockThreshold}
            />

            {/* How It Works Section */}
            <section id="how-it-works" className="w-full bg-white dark:bg-gray-900 py-16 px-6 lg:px-8">
                <div className="max-w-6xl mx-auto">
                    <h2 className="text-3xl font-bold text-gray-900 dark:text-gray-100 mb-2">How It Works</h2>
                    <p className="text-gray-500 dark:text-gray-400 mb-12 max-w-2xl">Get your oxygen tank in six simple steps.</p>

                    <div className="flex flex-col lg:flex-row items-center lg:items-start justify-center gap-10 lg:gap-0">
                        {[
                            {
                                step: 1,
                                title: 'Create & Verify Account',
                                desc: 'Create an account or log in, then verify your details before requesting a rental.',
                                icon: 'M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z',
                            },
                            {
                                step: 2,
                                title: 'Choose Tank & Submit Rental Request',
                                desc: 'Select your tank, choose the rental period, and submit your request.',
                                icon: 'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z',
                            },
                            {
                                step: 3,
                                title: 'Request Review & Confirmation',
                                desc: 'MV Oxygen Trading reviews your rental request. Once confirmed, you will receive your rental details and pickup or delivery instructions.',
                                icon: 'M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z',
                            },
                            {
                                step: 4,
                                title: 'Pick Up or Receive Tank',
                                desc: 'Pick up at our store or have it delivered (if available in your area).',
                                icon: 'M13 16V6a1 1 0 00-1-1H4a1 1 0 00-1 1v10a1 1 0 001 1h1m8-1a1 1 0 01-1 1H9m4-1V8a1 1 0 011-1h2.586a1 1 0 01.707.293l3.414 3.414a1 1 0 01.293.707V16a1 1 0 01-1 1h-1m-6-1a1 1 0 001 1h1M5 17a2 2 0 104 0m-4 0a2 2 0 114 0m6 0a2 2 0 104 0m-4 0a2 2 0 114 0',
                            },
                            {
                                step: 5,
                                title: 'Track & Return Tank',
                                desc: 'Track your rental status and due date through your account, then return the tank on or before the agreed return date.',
                                icon: 'M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z',
                            },
                            {
                                step: 6,
                                title: 'Refill Your Tank',
                                desc: 'Running low while renting? Request a refill under My Rentals > Refills: content price only, no new deposit.',
                                icon: 'M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15',
                            },
                        ].map((item, idx) => (
                            <div key={idx} className="flex flex-col lg:flex-row items-center lg:items-start w-full lg:w-auto">
                                <div className="flex flex-col items-center lg:w-[128px] xl:w-[150px]">
                                    <div className="w-14 h-14 rounded-full bg-blue-50 dark:bg-blue-900/40 flex items-center justify-center">
                                        <svg className="w-7 h-7 text-blue-600 dark:text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.7} d={item.icon} />
                                        </svg>
                                    </div>
                                    <h3 className="mt-4 text-base font-semibold text-gray-900 dark:text-gray-100 text-center">
                                        {item.step}. {item.title}
                                    </h3>
                                    <p className="mt-2 text-sm text-gray-500 dark:text-gray-400 max-w-[180px] lg:max-w-none text-center">{item.desc}</p>
                                </div>
                                {idx < 5 && (
                                    <div className="hidden lg:flex items-start justify-center w-8 pt-4">
                                        <svg className="w-6 h-6 text-blue-500" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                                            <path strokeLinecap="round" strokeLinejoin="round" d="M17 8l4 4m0 0l-4 4m4-4H3" />
                                        </svg>
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>

                    <div className="mt-12 flex justify-center">
                        <Link
                            href={route('register')}
                            className="inline-flex items-center gap-2 px-8 py-4 bg-blue-600 text-white font-semibold rounded-xl hover:bg-blue-700 transition-all duration-300 hover:scale-105 shadow-lg shadow-blue-200 dark:shadow-none"
                        >
                            Get Started Now
                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7l5 5m0 0l-5 5m5-5H6" />
                            </svg>
                        </Link>
                    </div>
                </div>
            </section>

            {/* Delivery and safety, side by side after How It Works */}
            <section className="w-full bg-white dark:bg-gray-900 pb-16 px-6 lg:px-8">
                <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-6">
                    {/* Delivery / Pickup */}
                    <article className="relative overflow-hidden rounded-2xl bg-blue-50 dark:bg-blue-950/30 p-7">
                        {/* Oversized watermark, decorative only */}
                        <svg
                            aria-hidden="true"
                            className="pointer-events-none absolute -bottom-6 -right-4 w-48 h-48 text-blue-200/50 dark:text-blue-900/30"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth={1.2}
                            viewBox="0 0 24 24"
                        >
                            <path strokeLinecap="round" strokeLinejoin="round" d="M13 16V6a1 1 0 00-1-1H4a1 1 0 00-1 1v10a1 1 0 001 1h1m8-1a1 1 0 01-1 1H9m4-1V8a1 1 0 011-1h2.586a1 1 0 01.707.293l3.414 3.414a1 1 0 01.293.707V16a1 1 0 01-1 1h-1m-6-1a1 1 0 001 1h1M5 17a2 2 0 104 0m-4 0a2 2 0 114 0m6 0a2 2 0 104 0m-4 0a2 2 0 114 0" />
                        </svg>

                        <div className="relative flex items-start gap-4">
                            <span className="flex-none w-12 h-12 rounded-xl bg-blue-100 dark:bg-blue-900/50 flex items-center justify-center">
                                <svg className="w-6 h-6 text-blue-600 dark:text-blue-400" fill="none" stroke="currentColor" strokeWidth={1.7} viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M13 16V6a1 1 0 00-1-1H4a1 1 0 00-1 1v10a1 1 0 001 1h1m8-1a1 1 0 01-1 1H9m4-1V8a1 1 0 011-1h2.586a1 1 0 01.707.293l3.414 3.414a1 1 0 01.293.707V16a1 1 0 01-1 1h-1m-6-1a1 1 0 001 1h1M5 17a2 2 0 104 0m-4 0a2 2 0 114 0m6 0a2 2 0 104 0m-4 0a2 2 0 114 0" />
                                </svg>
                            </span>
                            <div className="min-w-0">
                                <h3 className="text-xl font-bold text-gray-900 dark:text-gray-100">
                                    Delivery / Pickup Information
                                </h3>
                                <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
                                    We offer both pickup and delivery options for your convenience.
                                </p>
                            </div>
                        </div>

                        <ul className="relative mt-5 space-y-2.5">
                            {[
                                'Delivery available within selected areas',
                                'Pickup at our physical store',
                                'Delivery fees may apply',
                                'Please check availability during checkout',
                            ].map((line) => (
                                <li key={line} className="flex items-start gap-2.5">
                                    <svg className="flex-none w-[18px] h-[18px] mt-0.5 text-blue-600 dark:text-blue-400" fill="currentColor" viewBox="0 0 20 20">
                                        <path fillRule="evenodd" clipRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" />
                                    </svg>
                                    <span className="text-sm text-gray-700 dark:text-gray-300">{line}</span>
                                </li>
                            ))}
                        </ul>

                        <Link
                            href="/faq?open=3"
                            className="relative mt-6 inline-block rounded-lg border border-blue-300 dark:border-blue-700 bg-white dark:bg-transparent px-5 py-2.5 text-sm font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-colors"
                        >
                            Learn More
                        </Link>
                    </article>

                    {/* Safety */}
                    <article className="relative overflow-hidden rounded-2xl bg-green-50 dark:bg-green-950/30 p-7">
                        <svg
                            aria-hidden="true"
                            className="pointer-events-none absolute -bottom-6 -right-4 w-48 h-48 text-green-200/50 dark:text-green-900/30"
                            fill="currentColor"
                            viewBox="0 0 24 24"
                        >
                            <path d="M12 2l8 3.5v6c0 5-3.4 9.3-8 10.5-4.6-1.2-8-5.5-8-10.5v-6L12 2z" />
                        </svg>

                        <div className="relative flex items-start gap-4">
                            <span className="flex-none w-12 h-12 rounded-xl bg-green-100 dark:bg-green-900/50 flex items-center justify-center">
                                <svg className="w-6 h-6 text-green-600 dark:text-green-400" fill="currentColor" viewBox="0 0 24 24">
                                    <path d="M12 2l8 3.5v6c0 5-3.4 9.3-8 10.5-4.6-1.2-8-5.5-8-10.5v-6L12 2z" />
                                </svg>
                            </span>
                            <div className="min-w-0">
                                <h3 className="text-xl font-bold text-gray-900 dark:text-gray-100">
                                    Safety First
                                </h3>
                                <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
                                    Keep cylinders upright and secured, away from heat/flame, and follow the handling
                                    instructions provided by MV Oxygen Trading.
                                </p>
                            </div>
                        </div>

                        <ul className="relative mt-5 space-y-2.5">
                            {[
                                'Keep cylinders upright and secured',
                                'Avoid heat, fire, and smoking near oxygen tanks',
                                'Use only prescribed equipment',
                                'Follow handling and storage instructions',
                            ].map((line) => (
                                <li key={line} className="flex items-start gap-2.5">
                                    <svg className="flex-none w-[18px] h-[18px] mt-0.5 text-green-600 dark:text-green-400" fill="currentColor" viewBox="0 0 20 20">
                                        <path fillRule="evenodd" clipRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" />
                                    </svg>
                                    <span className="text-sm text-gray-700 dark:text-gray-300">{line}</span>
                                </li>
                            ))}
                        </ul>

                        <Link
                            href="/faq?open=4"
                            className="relative mt-6 inline-block rounded-lg border border-green-300 dark:border-green-700 bg-white dark:bg-transparent px-5 py-2.5 text-sm font-semibold text-green-700 dark:text-green-300 hover:bg-green-100 dark:hover:bg-green-900/40 transition-colors"
                        >
                            View Full Safety Guidelines
                        </Link>
                    </article>
                </div>
            </section>

            <SiteFooter />
        </>
    );
}