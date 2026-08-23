import { type SharedData } from '@/types';
import { Head, Link, usePage } from '@inertiajs/react';
import { useState, useEffect, useRef } from 'react';
import { Search, Package, MapPin, CheckCircle, Truck, ClipboardList, Clock, XCircle, Hash, X, Loader, User, CreditCard, ShoppingCart } from 'lucide-react';

export default function Welcome() {
    const { url, props: { auth } } = usePage<SharedData>();
    const [isMenuOpen, setIsMenuOpen] = useState(false);
    const [footerVisible, setFooterVisible] = useState(false);
    const footerRef = useRef<HTMLElement | null>(null);
    const [trackInput, setTrackInput] = useState('');
    const [trackResult, setTrackResult] = useState<any>(null);
    const [trackLoading, setTrackLoading] = useState(false);
    const [trackError, setTrackError] = useState('');
    const [showModal, setShowModal] = useState(false);

    const handleTrack = async (e: React.FormEvent) => {
        e.preventDefault();
        const q = trackInput.trim();
        if (!q) return;
        setTrackLoading(true);
        setTrackError('');
        setTrackResult(null);
        try {
            const res = await fetch(`/track/lookup?q=${encodeURIComponent(q)}`);
            const data = await res.json();
            setTrackResult(data);
            setShowModal(true);
        } catch {
            setTrackError('Failed to look up tracking number.');
        } finally {
            setTrackLoading(false);
        }
    };

    const currentPath = url || '';

    useEffect(() => {
        const observer = new IntersectionObserver(
            (entries) => {
                entries.forEach((entry) => {
                    if (entry.target.getAttribute('data-footer')) {
                        if (entry.isIntersecting) {
                            setFooterVisible(true);
                        }
                    }
                });
            },
            {
                threshold: 0.1,
                rootMargin: '0px 0px -50px 0px'
            }
        );

        // Observe footer
        if (footerRef.current) {
            observer.observe(footerRef.current);
        }

        return () => {
            if (footerRef.current) {
                observer.unobserve(footerRef.current);
            }
        };
    }, []);

    return (
        <>
            <Head title="MV Oxygen Trading">
                <link rel="preconnect" href="https://fonts.bunny.net" />
                <link href="https://fonts.bunny.net/css?family=instrument-sans:400,500,600" rel="stylesheet" />
            </Head>
            <div className="flex flex-col items-center bg-[#FDFDFC] pt-20 pb-20 px-6 text-[#1b1b18] lg:px-8 dark:bg-[#0a0a0a]">
                <header className="fixed top-0 left-0 right-0 z-50 w-full px-6 pt-4 pb-3 text-sm bg-white/95 backdrop-blur-sm border-b border-gray-200 dark:bg-[#0a0a0a]/95 dark:border-gray-800 transition-all duration-300 ease-in-out">
                    <nav className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                            <img
                                src="images/mv-oxygen-logo.png"
                                alt="MV Oxygen Trading Logo"
                                className="w-10 h-10"
                            />
                            <span className="text-lg font-semibold text-[#1b1b18] dark:text-[#EDEDEC]">MV Oxygen Trading</span>
                        </div>

                        {/* Desktop Navigation */}
                        <div className="hidden lg:flex items-center gap-3 flex-1 justify-center">
                            <a
                                href="/"
                                className={`inline-block px-5 py-1.5 text-sm leading-normal transition-colors ${
                                    currentPath === '/'
                                        ? 'text-blue-600 border-b-2 border-blue-600 dark:text-blue-400 dark:border-blue-400'
                                        : 'text-[#1b1b18] hover:text-blue-600 dark:text-[#EDEDEC] dark:hover:text-blue-400'
                                }`}
                            >
                                Home
                            </a>
                            <Link
                                href="/faq"
                                className={`inline-block px-5 py-1.5 text-sm leading-normal transition-colors ${
                                    currentPath === '/faq'
                                        ? 'text-blue-600 border-b-2 border-blue-600 dark:text-blue-400 dark:border-blue-400'
                                        : 'text-[#1b1b18] hover:text-blue-600 dark:text-[#EDEDEC] dark:hover:text-blue-400'
                                }`}
                            >
                                FAQ
                            </Link>
                            <Link
                                href="/contact"
                                className={`inline-block px-5 py-1.5 text-sm leading-normal transition-colors ${
                                    currentPath === '/contact'
                                        ? 'text-blue-600 border-b-2 border-blue-600 dark:text-blue-400 dark:border-blue-400'
                                        : 'text-[#1b1b18] hover:text-blue-600 dark:text-[#EDEDEC] dark:hover:text-blue-400'
                                }`}
                            >
                                Contact
                            </Link>
                            {auth.user ? (
                                <Link
                                    href={route('dashboard')}
                                    className={`inline-block px-5 py-1.5 text-sm leading-normal transition-colors ${
                                        currentPath === '/dashboard'
                                            ? 'text-blue-600 border-b-2 border-blue-600 dark:text-blue-400 dark:border-blue-400'
                                            : 'text-[#1b1b18] border border-[#19140035] hover:border-[#1915014a] dark:border-[#3E3E3A] dark:text-[#EDEDEC] dark:hover:border-[#62605b]'
                                    }`}
                                >
                                    Dashboard
                                </Link>
                            ) : null}
                        </div>

                        {/* Auth Buttons */}
                        {auth.user ? null : (
                            <div className="hidden lg:flex items-center gap-3">
                                <Link
                                    href={route('login')}
                                    className="inline-block rounded-sm bg-blue-600 px-5 py-2 text-sm leading-normal text-white hover:bg-blue-700 transition-colors"
                                >
                                    Log in
                                </Link>
                                <Link
                                    href={route('register')}
                                    className="inline-block rounded-sm border border-blue-600 bg-white px-5 py-2 text-sm leading-normal text-blue-600 hover:bg-blue-50 transition-colors"
                                >
                                    Register
                                </Link>
                            </div>
                        )}

                        {/* Mobile Menu Button */}
                        <button
                            onClick={() => setIsMenuOpen(!isMenuOpen)}
                            className="lg:hidden p-2 rounded-md text-[#1b1b18] dark:text-[#EDEDEC] hover:bg-gray-100 dark:hover:bg-gray-800 transition-all duration-200 ease-in-out transform hover:scale-110 active:scale-95"
                        >
                            <svg className="w-6 h-6 transition-all duration-300 ease-in-out" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                {isMenuOpen ? (
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" className="text-[#1b1b18] dark:text-[#EDEDEC]" />
                                ) : (
                                    <>
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16" className={isMenuOpen ? "rotate-45 translate-y-2.5" : ""} />
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 12h16" className={isMenuOpen ? "opacity-0" : ""} />
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 18h16" className={isMenuOpen ? "-rotate-45 -translate-y-2.5" : ""} />
                                    </>
                                )}
                            </svg>
                        </button>
                    </nav>

                    {/* Mobile Menu */}
                    <div className={`lg:hidden overflow-hidden transition-all duration-300 ease-in-out ${isMenuOpen ? 'max-h-96 opacity-100' : 'max-h-0 opacity-0'}`}>
                        <div className="mt-4 pt-4 border-t border-gray-200 dark:border-gray-700">
                            <div className="flex flex-col space-y-3 animate-fadeIn">
                                <a
                                    href="/"
                                    className="inline-block px-5 py-2 text-sm leading-normal text-[#1b1b18] hover:text-blue-600 dark:text-[#EDEDEC] dark:hover:text-blue-400 transition-colors"
                                >
                                    Home
                                </a>
                                <Link
                                    href="/faq"
                                    className="inline-block px-5 py-2 text-sm leading-normal text-[#1b1b18] hover:text-blue-600 dark:text-[#EDEDEC] dark:hover:text-blue-400 transition-colors"
                                >
                                    FAQ
                                </Link>
                                <Link
                                    href="/contact"
                                    className="inline-block px-5 py-2 text-sm leading-normal text-[#1b1b18] hover:text-blue-600 dark:text-[#EDEDEC] dark:hover:text-blue-400 transition-colors"
                                >
                                    Contact
                                </Link>
                                {auth.user ? (
                                    <Link
                                        href={route('dashboard')}
                                        className="inline-block rounded-sm border border-[#19140035] px-5 py-2 text-sm leading-normal text-[#1b1b18] hover:border-[#1915014a] dark:border-[#3E3E3A] dark:text-[#EDEDEC] dark:hover:border-[#62605b]"
                                    >
                                        Dashboard
                                    </Link>
                                ) : (
                                    <>
                                        <Link
                                            href={route('login')}
                                            className="inline-block rounded-sm bg-blue-600 px-5 py-2 text-sm leading-normal text-white hover:bg-blue-700 transition-all duration-200 ease-in-out transform hover:scale-105 active:scale-95"
                                        >
                                            Log in
                                        </Link>
                                        <Link
                                            href={route('register')}
                                            className="inline-block rounded-sm border border-blue-600 bg-white px-5 py-2 text-sm leading-normal text-blue-600 hover:bg-blue-50 transition-all duration-200 ease-in-out transform hover:scale-105 active:scale-95"
                                        >
                                            Register
                                        </Link>
                                    </>
                                )}
                            </div>
                        </div>
                    </div>
                </header>
                <section id="home" className="w-full flex justify-center">
                    <div className="py-2 lg:py-3 w-full max-w-7xl">
                        <div className="flex flex-col lg:flex-row items-center gap-6 lg:gap-8">
                            {/* Left Content */}
                            <section className="flex-1 order-2 lg:order-1 animate-fadeInUp">
                                <header>
                                    <h1 className="font-bold mb-3 text-[#1b1b18] dark:text-[#EDEDEC]" style={{ fontSize: 'clamp(1.75rem, 5vw, 2.5rem)' }}>
                                        <span>Oxygen Tank Rental &</span><br />
                                        <span className="text-blue-600 italic" style={{ color: '#2563EB' }}>Refill management system</span>
                                    </h1>
                                    <p className="text-[#706f6c] dark:text-[#A1A09A] mb-4" style={{ fontSize: 'clamp(1rem, 2.5vw, 1.25rem)' }}>
                                        Manage rentals, track refills, monitor inventory in real-time
                                    </p>
                                </header>
                                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 animate-fadeInUp" style={{ animationDelay: '0.2s' }}>
                                    <Link
                                        href={route('register')}
                                        className="inline-block rounded px-4 py-3 text-white font-medium text-center whitespace-nowrap transition-all duration-300 hover:scale-105"
                                        style={{ backgroundColor: '#2563EB' }}
                                    >
                                        Get Started
                                    </Link>
                                    <div className="flex items-center gap-2 w-full sm:w-auto">
                                        <div className="relative flex-1 sm:flex-initial">
                                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                                            <input
                                                type="text"
                                                value={trackInput}
                                                onChange={(e) => setTrackInput(e.target.value)}
                                                onKeyDown={(e) => e.key === 'Enter' && handleTrack(e as any)}
                                                placeholder="Enter tracking number (e.g. MV-O2X7K9L3)"
                                                className="w-full sm:w-72 md:w-80 pl-9 pr-3 py-3 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                                            />
                                        </div>
                                        <button
                                            onClick={handleTrack}
                                            disabled={trackLoading}
                                            className="px-4 py-3 bg-gray-800 text-white text-sm font-medium rounded-lg hover:bg-gray-700 transition-colors disabled:opacity-50 whitespace-nowrap"
                                        >
                                            {trackLoading ? <Loader className="w-4 h-4 animate-spin" /> : 'Track'}
                                        </button>
                                    </div>
                                </div>
                                {trackError && (
                                    <p className="text-red-500 text-sm mt-2">{trackError}</p>
                                )}

                                {/* Feature Cards */}
                                <section className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4 lg:mt-5">
                                    <article className="bg-white border-0 shadow-sm rounded-lg p-3 text-center animate-fadeInUp hover:shadow-lg transition-all duration-300" style={{ animationDelay: '0.4s' }}>
                                        <div className="mx-auto mb-2 flex items-center justify-center rounded-full" style={{ width: '48px', height: '48px', backgroundColor: '#E3F2FD' }}>
                                            <svg className="w-6 h-6" style={{ color: '#2563EB' }} fill="currentColor" viewBox="0 0 20 20">
                                                <path d="M9 6a3 3 0 11-6 0 3 3 0 016 0zM17 6a3 3 0 11-6 0 3 3 0 016 0zM12.93 17c.046-.327.07-.66.07-1a6.97 6.97 0 00-1.5-4.33A5 5 0 0119 16v1h-6.07zM6 11a5 5 0 015 5v1H1v-1a5 5 0 015-5z" />
                                            </svg>
                                        </div>
                                        <h6 className="font-semibold mb-1" style={{ color: '#2563EB' }}>Tank Rental</h6>
                                        <small className="text-[#706f6c]" style={{ fontSize: '0.75rem' }}>Manage and track oxygen tank rentals easily.</small>
                                    </article>
                                    <article className="bg-white border-0 shadow-sm rounded-lg p-3 text-center animate-fadeInUp hover:shadow-lg transition-all duration-300" style={{ animationDelay: '0.6s' }}>
                                        <div className="mx-auto mb-2 flex items-center justify-center rounded-full" style={{ width: '48px', height: '48px', backgroundColor: '#E3F2FD' }}>
                                            <svg className="w-6 h-6" style={{ color: '#2563EB' }} fill="currentColor" viewBox="0 0 20 20">
                                                <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-12a1 1 0 10-2 0v4a1 1 0 00.293.707l2.828 2.829a1 1 0 101.415-1.415L11 9.586V6z" clipRule="evenodd" />
                                            </svg>
                                        </div>
                                        <h6 className="font-semibold mb-1" style={{ color: '#2563EB' }}>Refill Tracking</h6>
                                        <small className="text-[#706f6c]" style={{ fontSize: '0.75rem' }}>Monitor refill requests and tank status in real-time.</small>
                                    </article>
                                    <article className="bg-white border-0 shadow-sm rounded-lg p-3 text-center animate-fadeInUp hover:shadow-lg transition-all duration-300" style={{ animationDelay: '0.8s' }}>
                                        <div className="mx-auto mb-2 flex items-center justify-center rounded-full" style={{ width: '48px', height: '48px', backgroundColor: '#E8F5E9' }}>
                                            <svg className="w-6 h-6 text-green-600" fill="currentColor" viewBox="0 0 20 20">
                                                <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                                            </svg>
                                        </div>
                                        <h6 className="font-semibold mb-1" style={{ color: '#2563EB' }}>
                                            Inventory<br className="hidden sm:inline" />Management
                                        </h6>
                                        <small className="text-[#706f6c]" style={{ fontSize: '0.75rem' }}>Keep accurate records of all oxygen tank inventory.</small>
                                    </article>
                                </section>
                            </section>

                            {/* Right Image */}
                            <aside className="flex-1 text-center order-1 lg:order-2 flex items-center justify-center animate-fadeInUp" style={{ animationDelay: '0.3s' }}>
                                <img
                                    src="images/hero-image.png"
                                    alt="Oxygen Tanks"
                                    className="w-full h-auto max-w-md lg:max-w-lg rounded-lg shadow-lg hover:shadow-xl transition-all duration-300"
                                    style={{ maxWidth: 'min(100%, 500px)' }}
                                />
                            </aside>
                        </div>
                    </div>
                </section>
            </div>

            {/* How It Works Section */}
            <section className="w-full bg-white py-16 px-6 lg:px-8">
                <div className="max-w-5xl mx-auto text-center">
                    <h2 className="text-3xl font-bold text-gray-900 mb-2">How It Works</h2>
                    <p className="text-gray-500 mb-12 max-w-2xl mx-auto">Get your oxygen tank in four simple steps</p>

                    <div className="flex flex-col md:flex-row items-center justify-center gap-0">
                        {[
                            {
                                step: 1,
                                title: 'Register & Verify Email',
                                desc: 'Create your account and verify your email via OTP code sent to your inbox.',
                                icon: 'M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z',
                            },
                            {
                                step: 2,
                                title: 'Submit Request',
                                desc: 'Choose your tank type, fill in details, and submit a rental or refill request.',
                                icon: 'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z',
                            },
                            {
                                step: 3,
                                title: 'Admin Approves',
                                desc: 'Wait for admin approval. You\'ll receive an email notification once your order is confirmed.',
                                icon: 'M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z',
                            },
                            {
                                step: 4,
                                title: 'Receive & Track',
                                desc: 'Get your tank delivered or pick it up. Track your order in real-time using your tracking number.',
                                icon: 'M13 16V6a1 1 0 00-1-1H4a1 1 0 00-1 1v10a1 1 0 001 1h1m8-1a1 1 0 01-1 1H9m4-1V8a1 1 0 011-1h2.586a1 1 0 01.707.293l3.414 3.414a1 1 0 01.293.707V16a1 1 0 01-1 1h-1m-6-1a1 1 0 001 1h1M5 17a2 2 0 104 0m-4 0a2 2 0 114 0m6 0a2 2 0 104 0m-4 0a2 2 0 114 0',
                            },
                        ].map((item, idx) => (
                            <div key={idx} className="flex flex-col md:flex-row items-center w-full md:w-auto">
                                <div className="flex flex-col items-center">
                                    <div className="w-16 h-16 rounded-full bg-blue-100 flex items-center justify-center relative">
                                        <svg className="w-8 h-8 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d={item.icon} />
                                        </svg>
                                        <span className="absolute -top-1 -right-1 w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center">
                                            {item.step}
                                        </span>
                                    </div>
                                    <h3 className="mt-4 text-lg font-semibold text-gray-900">{item.title}</h3>
                                    <p className="mt-2 text-sm text-gray-500 max-w-[200px] text-center">{item.desc}</p>
                                </div>
                                {idx < 3 && (
                                    <div className="hidden md:flex items-center justify-center w-28 lg:w-36">
                                        <div className="w-full flex items-center gap-1">
                                            <div className="flex-1 flex items-center">
                                                <div className="w-full h-0.5 bg-gradient-to-r from-blue-300 via-blue-400 to-blue-300" />
                                            </div>
                                            <svg className="w-5 h-5 text-blue-500 shrink-0 -ml-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                                                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                                            </svg>
                                        </div>
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>

                    <div className="mt-12">
                        <Link
                            href={route('register')}
                            className="inline-flex items-center gap-2 px-8 py-4 bg-blue-600 text-white font-semibold rounded-xl hover:bg-blue-700 transition-all duration-300 hover:scale-105 shadow-lg shadow-blue-200"
                        >
                            Get Started Now
                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7l5 5m0 0l-5 5m5-5H6" />
                            </svg>
                        </Link>
                    </div>
                </div>
            </section>

            {/* Tracking Result Modal */}
            {showModal && trackResult && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50" onClick={() => setShowModal(false)}>
                    <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
                        <div className="sticky top-0 bg-white border-b px-6 py-4 flex items-center justify-between rounded-t-2xl">
                            <h2 className="text-lg font-bold text-gray-800 flex items-center gap-2">
                                <Package className="w-5 h-5 text-blue-600" />
                                Track Order
                            </h2>
                            <button onClick={() => setShowModal(false)} className="p-1 hover:bg-gray-100 rounded-full transition-colors">
                                <X className="w-5 h-5 text-gray-500" />
                            </button>
                        </div>

                        <div className="p-6">
                            {trackResult.not_found ? (
                                <div className="text-center py-8">
                                    <XCircle className="w-16 h-16 text-red-400 mx-auto mb-3" />
                                    <h3 className="text-xl font-semibold text-gray-800 mb-1">Order Not Found</h3>
                                    <p className="text-gray-500">No order found with tracking number <strong>{trackResult.tracking_number}</strong></p>
                                </div>
                            ) : trackResult.order?.order_type === 'rental' ? (
                                <>
                                    {/* Tracking Number */}
                                    <div className="bg-gradient-to-r from-blue-500 to-blue-600 rounded-xl p-4 mb-6">
                                        <div className="flex items-center justify-between">
                                            <span className="text-white/80 text-sm">Tracking Number</span>
                                            <span className="text-white font-bold tracking-wider">{trackResult.order.tracking_number}</span>
                                        </div>
                                    </div>

                                    {/* Progress Steps */}
                                    <div className="mb-6 overflow-x-auto pb-2">
                                        <div className="flex items-center justify-center min-w-[400px]">
                                            {[
                                                { key: 'ordered', label: 'Ordered', icon: CheckCircle },
                                                { key: 'packed', label: 'Packed', icon: ClipboardList },
                                                { key: 'in_transit', label: 'In Transit', icon: Truck },
                                                { key: 'delivered', label: 'Delivered', icon: MapPin },
                                            ].map((step, i) => {
                                                const s = trackResult.order.status;
                                                const isActive = step.key === 'ordered' ? ['pending','approved','in_transit','delivered'].includes(s)
                                                    : step.key === 'packed' ? ['approved','in_transit','delivered'].includes(s)
                                                    : step.key === 'in_transit' ? ['in_transit','delivered'].includes(s)
                                                    : s === 'delivered';
                                                const isCompleted = step.key === 'ordered' ? ['approved','in_transit','delivered'].includes(s)
                                                    : step.key === 'packed' ? ['in_transit','delivered'].includes(s)
                                                    : step.key === 'in_transit' ? s === 'delivered'
                                                    : s === 'delivered';
                                                return (
                                                    <div key={step.key} className="flex items-center">
                                                        <div className="flex flex-col items-center">
                                                            <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                                                                isCompleted ? 'bg-green-500 text-white' : isActive ? 'bg-orange-500 text-white' : 'bg-gray-200 text-gray-400'
                                                            }`}>
                                                                <step.icon className="w-5 h-5" />
                                                            </div>
                                                            <span className={`mt-1 text-xs font-semibold ${isCompleted || isActive ? 'text-gray-900' : 'text-gray-400'}`}>
                                                                {step.label}
                                                            </span>
                                                        </div>
                                                        {i < 3 && (
                                                            <div className={`w-12 h-1 mx-1 rounded ${
                                                                i === 0 ? (['approved','in_transit','delivered'].includes(s) ? 'bg-green-500' : 'bg-gray-300')
                                                                : i === 1 ? (['in_transit','delivered'].includes(s) ? 'bg-green-500' : 'bg-gray-300')
                                                                : (s === 'delivered' ? 'bg-green-500' : 'bg-gray-300')
                                                            }`} />
                                                        )}
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>

                                    {/* Details */}
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
                                        {trackResult.order.delivery_location && (
                                            <div className="bg-gray-50 rounded-xl p-4">
                                                <h4 className="text-sm font-semibold text-gray-700 mb-1 flex items-center gap-1.5">
                                                    <MapPin className="w-4 h-4 text-green-500" /> Delivery Address
                                                </h4>
                                                <p className="text-sm text-gray-600">{trackResult.order.delivery_location.address}</p>
                                            </div>
                                        )}
                                        <div className="bg-gray-50 rounded-xl p-4">
                                            <h4 className="text-sm font-semibold text-gray-700 mb-1 flex items-center gap-1.5">
                                                <Package className="w-4 h-4 text-blue-500" /> Tank Details
                                            </h4>
                                            <p className="text-sm text-gray-600">{trackResult.order.tank_type}</p>
                                            <p className="text-xs text-gray-500 mt-0.5">
                                                {trackResult.order.pickup_type === 'delivery' ? 'Delivery' : 'Pickup'}
                                            </p>
                                        </div>
                                    </div>

                                    {/* Activity Timeline */}
                                    {trackResult.order.activities?.length > 0 && (
                                        <div>
                                            <h4 className="text-sm font-semibold text-gray-700 mb-4 flex items-center gap-1.5">
                                                <Clock className="w-4 h-4 text-blue-500" /> Activity Timeline
                                            </h4>
                                            <div className="relative">
                                                {trackResult.order.activities.map((act: any, i: number) => {
                                                    const Icon = act.action === 'rental_request' || act.action === 'rental_approved' ? CheckCircle
                                                        : act.action === 'rental_dispatched' ? Truck
                                                        : act.action === 'rental_rejected' ? XCircle
                                                        : act.action === 'rental_completed' ? MapPin : Clock;
                                                    const color = act.action === 'rental_request' ? 'bg-blue-500'
                                                        : act.action === 'rental_approved' ? 'bg-green-500'
                                                        : act.action === 'rental_dispatched' ? 'bg-orange-500'
                                                        : act.action === 'rental_rejected' ? 'bg-red-500'
                                                        : act.action === 'rental_completed' ? 'bg-green-500' : 'bg-gray-500';
                                                    return (
                                                        <div key={i} className="flex items-start mb-4 last:mb-0">
                                                            {i < trackResult.order.activities.length - 1 && (
                                                                <div className="absolute left-[19px] w-0.5 h-10 bg-gray-300" style={{ marginTop: '40px' }} />
                                                            )}
                                                            <div className={`relative z-10 w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${color} text-white`}>
                                                                <Icon className="w-4 h-4" />
                                                            </div>
                                                            <div className="ml-3 flex-1">
                                                                <p className="text-sm text-gray-800">{act.description}</p>
                                                                <p className="text-xs text-gray-500 mt-0.5">
                                                                    {new Date(act.created_at).toLocaleDateString('en-PH', {
                                                                        year: 'numeric', month: 'long', day: 'numeric',
                                                                        hour: '2-digit', minute: '2-digit'
                                                                    })}
                                                                </p>
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    )}
                                </>
                            ) : trackResult.order?.order_type === 'sale' ? (
                                <>
                                    <div className="bg-gradient-to-r from-blue-500 to-blue-600 rounded-xl p-4 mb-6">
                                        <div className="flex items-center justify-between">
                                            <span className="text-white/80 text-sm">Tracking Number</span>
                                            <span className="text-white font-bold tracking-wider">{trackResult.order.tracking_number}</span>
                                        </div>
                                    </div>
                                    <div className="flex items-center justify-center mb-6">
                                        <div className="flex flex-col items-center">
                                            <div className="flex items-center justify-center w-12 h-12 rounded-full bg-green-500 text-white">
                                                <CheckCircle className="w-6 h-6" />
                                            </div>
                                            <span className="mt-2 text-sm font-semibold text-gray-900">Completed</span>
                                        </div>
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
                                        <div className="bg-gray-50 rounded-xl p-4">
                                            <h4 className="text-sm font-semibold text-gray-700 mb-1 flex items-center gap-1.5">
                                                <User className="w-4 h-4 text-blue-500" /> Customer
                                            </h4>
                                            <p className="text-sm text-gray-600">{trackResult.order.customer_name}</p>
                                        </div>
                                        <div className="bg-gray-50 rounded-xl p-4">
                                            <h4 className="text-sm font-semibold text-gray-700 mb-1 flex items-center gap-1.5">
                                                <CreditCard className="w-4 h-4 text-green-500" /> Payment
                                            </h4>
                                            <p className="text-sm text-gray-600 capitalize">{trackResult.order.payment_method}</p>
                                        </div>
                                    </div>
                                    <div className="bg-gray-50 rounded-xl p-4 mb-4">
                                        <h4 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-1.5">
                                            <ShoppingCart className="w-4 h-4 text-blue-500" /> Items
                                        </h4>
                                        <div className="overflow-x-auto">
                                            <table className="min-w-max w-full text-sm">
                                                <thead>
                                                <tr className="border-b border-gray-200">
                                                    <th className="text-left py-1.5 text-gray-600 font-medium">Item</th>
                                                    <th className="text-center py-1.5 text-gray-600 font-medium">Qty</th>
                                                    <th className="text-right py-1.5 text-gray-600 font-medium">Total</th>
                                                </tr>
                                                </thead>
                                                <tbody>
                                                {(trackResult.order.items || []).map((item: any, idx: number) => (
                                                    <tr key={idx} className="border-b border-gray-100">
                                                        <td className="py-1.5 text-gray-800">{item.tank_type || item.product_name || `Item ${idx + 1}`}</td>
                                                        <td className="py-1.5 text-center text-gray-600">{item.quantity}</td>
                                                        <td className="py-1.5 text-right text-gray-800 font-medium">
                                                            {new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format((item.price || 0) * item.quantity)}
                                                        </td>
                                                    </tr>
                                                ))}
                                                </tbody>
                                                <tfoot>
                                                <tr>
                                                    <td colSpan={2} className="text-right py-2 text-gray-700 font-semibold">Total</td>
                                                    <td className="text-right py-2 text-gray-900 font-bold">
                                                        {new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(trackResult.order.total_amount || 0)}
                                                    </td>
                                                </tr>
                                                </tfoot>
                                            </table>
                                        </div>
                                    </div>
                                </>
                            ) : null}
                        </div>
                    </div>
                </div>
            )}

            <footer
                ref={footerRef}
                data-footer="true"
                className={`bg-gray-900 text-white py-12 w-full transition-all duration-700 ${footerVisible ? 'animate-fadeInUp' : 'opacity-0'
                    }`}
            >
                <div className="px-6 lg:px-8">
                    <div className="max-w-7xl mx-auto">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mb-8">
                            {/* Company Info */}
                            <div>
                                <div className="flex items-center gap-3 mb-4">
                                    <img
                                        src="images/mv-oxygen-logo.png"
                                        alt="MV Oxygen Trading Logo"
                                        className="w-8 h-8"
                                    />
                                    <span className="text-lg font-semibold">MV Oxygen Trading</span>
                                </div>
                                <p className="text-gray-400 text-sm mb-4">
                                    Oxygen Tank Rental & Refill Management System
                                </p>
                                <div className="flex items-center gap-4 mt-6">
                                    <a href="https://www.facebook.com/mvoxygentrading" target="_blank" rel="noopener noreferrer" className="text-gray-400 hover:text-[#1877F2] transition-colors" aria-label="Facebook">
                                        <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
                                            <path fillRule="evenodd" d="M22 12c0-5.523-4.477-10-10-10S2 6.477 2 12c0 4.991 3.657 9.128 8.438 9.878v-6.987h-2.54V12h2.54V9.797c0-2.506 1.492-3.89 3.777-3.89 1.094 0 2.238.195 2.238.195v2.46h-1.26c-1.243 0-1.63.771-1.63 1.562V12h2.773l-.443 2.89h-2.33v6.988C18.343 21.128 22 16.991 22 12z" clipRule="evenodd" />
                                        </svg>
                                    </a>
                                    <a href="mailto:michael121617@yahoo.com" className="text-gray-400 hover:text-white transition-colors" aria-label="Email">
                                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                                        </svg>
                                    </a>
                                </div>
                            </div>

                            {/* Quick Links */}
                            <div>
                                <h4 className="text-lg font-semibold mb-4 text-gray-200">Quick Links</h4>
                                <ul className="space-y-2 text-sm text-gray-400">
                                    <li>
                                        <a href="/" className="hover:text-white transition-colors">Home</a>
                                    </li>
                                    <li>
                                        <Link href="/faq" className="hover:text-white transition-colors">FAQ</Link>
                                    </li>
                                    <li>
                                        <Link href="/contact" className="hover:text-white transition-colors">Contact</Link>
                                    </li>
                                    {!auth.user ? (
                                        <>
                                            <li>
                                                <Link href={route('login')} className="hover:text-white transition-colors">Log in</Link>
                                            </li>
                                            <li>
                                                <Link href={route('register')} className="hover:text-white transition-colors">Register</Link>
                                            </li>
                                        </>
                                    ) : (
                                        <li>
                                            <Link href={route('dashboard')} className="hover:text-white transition-colors">Dashboard</Link>
                                        </li>
                                    )}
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
                                        <span>michael121617@yahoo.com</span>
                                    </li>
                                    <li className="flex items-center gap-3">
                                        <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                                        </svg>
                                        <span>0977-330-5640</span>
                                    </li>
                                </ul>
                            </div>
                        </div>

                        <div className="pt-8 border-t border-gray-800 text-center text-gray-500 text-sm">
                            © 2026 MV Oxygen Trading. All rights reserved.
                        </div>
                    </div>
                </div>
            </footer>
        </>
    );
}
