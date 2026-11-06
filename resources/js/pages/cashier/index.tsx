import { Head, router, usePage } from '@inertiajs/react';
import { CalendarDays, CheckCircle2, Clock, CreditCard, Package, Play, Plus, Printer, Search, ShieldCheck, Trash2, Users, X } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import CashierLayout from '@/layouts/cashier-layout';
import { TankArt } from '@/components/tank-art';
import { GcashReceiptUpload } from '@/components/gcash-receipt-upload';
import { showAlert } from '@/lib/toast';
import { SelfieCapture } from '@/components/selfie-capture';
import { storageUrl } from '@/utils/storage';
import { nameOnly } from '@/lib/utils';
import { ReceiptPaper, ReceiptRow, ReceiptRule } from '@/components/cashier/receipt-paper';
import { CounterRefill, type RecentRefill, type RefillReceipt, type RefillType } from '@/components/cashier/counter-refill';

/**
 * Cashier Rental Checkout.
 *
 * The till releases rentals, not sales: the customer's name, specific Tank IDs, a
 * start and due date, and a payment recorded on the cashier's shift. Payment
 * sits below the summary so the amount due is settled before it is taken.
 */

interface Cylinder { id: number; tank_id: string }
/** terms: content / refill and tank deposit per cylinder, as Request a Rental prices it; null prices by rental rate per 7 days. */
interface TankLine { id: number; tank_type: string; quantity: number; price: number; rate_label: string; image: string | null; artwork_url: string | null; cylinders: Cylinder[]; terms?: { content: number; deposit: number } | null }
interface DepositTerms { minimum: number; maximum: number; deduction: number; every_days: number }
interface Shift { code: string; cashier: string; started_at: string; opening_cash: number; start_selfie?: string | null; cash_taken: number; gcash_taken: number; expected_cash: number }
interface Recent { id: number; number: string; time: string; customer: string; tanks: number; total: number; paid: number; method: string }
interface Receipt { number: string; tracking: string; customer: string; contact: string | null; tanks: { tank_id: string; tank_type: string }[]; start: string; due: string; total: number; vat?: number; payment_type?: string; content?: number; deposit?: number; deposit_terms?: DepositTerms | null; paid: number; change: number; method: string; reference: string | null; cashier: string; issued_at: string }
interface ShiftReport {
    code: string; cashier: string; started_at: string; ended_at: string; opening_cash: number; start_selfie?: string | null; cash_taken: number; gcash_taken: number; expected_cash: number; counted_cash: number; difference: number; notes: string | null; rentals: number; tanks: number; charged: number; rows: { number: string; customer: string; tanks: string; total: number; paid: number; method: string }[];
    /** Walk-in refills taken on the shift. */
    refills?: number; refill_tanks?: number; refill_total?: number; refill_rows?: { number: string; customer: string; tanks: number; total: number; method: string }[];
}

interface Props {
    tanks: TankLine[];
    shift: Shift | null;
    recent: Recent[];
    receipt: Receipt | null;
    durations: number[];
    rateBasisDays: number;
    /** VAT added on top of the rental charge (app/Services/Vat.php). */
    vatRate?: number;
    /** VAT on the tank deposit too (config tanks.vat.on_deposit). */
    vatOnDeposit?: boolean;
    /** The Deposit way of paying, as on Request a Rental. */
    depositTerms?: DepositTerms;
    /** The deposit of a type with no price list, paid in full. */
    minimumDeposit?: number;
    today: string;
    endShiftReport?: ShiftReport;
    /** Walk-in Refill tab. */
    refillTypes?: RefillType[];
    recentRefills?: RecentRefill[];
    refillReceipt?: RefillReceipt | null;
}

interface Line { key: number; typeId: number; tankId: number | null }

const peso = (n: number) => '₱' + Number(n || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/**
 * The XSRF-TOKEN cookie, which Laravel refreshes on every response. The
 * <meta> token is the one printed when the page first loaded; after signing
 * in (which changes the token without a full reload) it is stale and the
 * request fails with 419.
 */
const addDays = (date: string, days: number) => {
    const d = new Date(date + 'T00:00:00');
    d.setDate(d.getDate() + days);
    return d.toISOString().slice(0, 10);
};
const fmtDate = (date: string) => new Date(date + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

const input = 'h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-gray-100 disabled:text-gray-500 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100';

function Panel({ icon, title, action, children }: { icon: ReactNode; title: string; action?: ReactNode; children: ReactNode }) {
    return (
        <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800">
            <div className="mb-4 flex items-center justify-between gap-3">
                <h2 className="flex items-center gap-2 font-semibold text-gray-900 dark:text-gray-100">
                    <span className="text-blue-600 dark:text-blue-400">{icon}</span>
                    {title}
                </h2>
                {action}
            </div>
            {children}
        </section>
    );
}

function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
            <div className={`max-h-[92vh] w-full overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl dark:bg-gray-800 ${wide ? 'max-w-2xl' : 'max-w-md'}`}>
                <div className="mb-4 flex items-start justify-between gap-3">
                    <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">{title}</h3>
                    <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-600" aria-label="Close">
                        <X className="h-5 w-5" />
                    </button>
                </div>
                {children}
            </div>
        </div>
    );
}

export default function CashierIndex({ tanks, shift, recent, receipt, durations, rateBasisDays, vatRate, vatOnDeposit = false, depositTerms = { minimum: 3000, maximum: 7000, deduction: 100, every_days: 30 }, minimumDeposit = 0, today, endShiftReport, refillTypes = [], recentRefills = [], refillReceipt = null }: Props) {
    // Rental checkout, or a walk-in refill. A refill just recorded opens on its tab.
    const [tab, setTab] = useState<'rental' | 'refill'>(refillReceipt ? 'refill' : 'rental');
    const { flash, errors } = usePage<{ flash?: { success?: string; error?: string }; errors: Record<string, string> }>().props;
    useEffect(() => {
        if (flash?.success) showAlert('Done', flash.success, 'success');
        if (flash?.error) showAlert('Could not continue', flash.error, 'error');
    }, [flash?.success, flash?.error]);

    // ------------------------------------------------------------ rental --
    const [lines, setLines] = useState<Line[]>([]);
    const [nextKey, setNextKey] = useState(1);
    const [search, setSearch] = useState('');
    const [startDate, setStartDate] = useState(today);
    const [days, setDays] = useState(durations[0] ?? 7);
    const dueDate = addDays(startDate, days);
    // Rate blocks for a type with no price list: 1–7 days is one, 8–14 two.
    const blocks = Math.max(Math.ceil(days / rateBasisDays), 1);

    const typeById = useMemo(() => Object.fromEntries(tanks.map((t) => [t.id, t])), [tanks]);
    const used = (typeId: number) => lines.filter((l) => l.typeId === typeId).length;
    const visibleTanks = tanks.filter((t) => t.tank_type.toLowerCase().includes(search.toLowerCase()));

    const addLine = (t: TankLine) => {
        setLines((ls) => [...ls, { key: nextKey, typeId: t.id, tankId: null }]);
        setNextKey((k) => k + 1);
    };

    // ---------------------------------------------------- payment type --
    // The same two ways to pay as Request a Rental (app/Services/RentalQuote.php).
    const [paymentType, setPaymentType] = useState<'full' | 'deposit'>('full');
    const [depositAmount, setDepositAmount] = useState('');
    const byDeposit = paymentType === 'deposit';
    // Only a type with no deposit price of its own asks for the deposit amount.
    const needsDepositAmount = byDeposit && lines.some((l) => !typeById[l.typeId]?.terms);

    // Priced one tank type at a time, as the server does (CounterCheckout::quote).
    const quote = useMemo(() => {
        const rate = vatRate ?? 0;
        const r2 = (n: number) => Math.round(n * 100) / 100;
        const sum = { content: 0, deposit: 0, vat: 0, total: 0, due: 0 };
        const counts = lines.reduce<Record<number, number>>((c, l) => ({ ...c, [l.typeId]: (c[l.typeId] ?? 0) + 1 }), {});
        for (const [id, qty] of Object.entries(counts)) {
            const t = typeById[Number(id)];
            if (!t) continue;
            const content = r2(t.terms ? t.terms.content * qty : t.price * qty * blocks);
            const deposit = r2(t.terms ? t.terms.deposit * qty : byDeposit ? Number(depositAmount || 0) : minimumDeposit);
            const upfrontVat = vatOnDeposit ? r2(deposit * rate) : 0;
            const vat = r2(r2(content * rate) + upfrontVat);
            const total = r2(content + deposit + vat);
            sum.content = r2(sum.content + content);
            sum.deposit = r2(sum.deposit + deposit);
            sum.vat = r2(sum.vat + vat);
            sum.total = r2(sum.total + total);
            sum.due = r2(sum.due + (byDeposit ? r2(deposit + upfrontVat) : total));
        }
        return sum;
    }, [lines, typeById, blocks, byDeposit, depositAmount, minimumDeposit, vatRate, vatOnDeposit]);
    const amountDue = quote.due;
    const lineContent = (t?: TankLine) => (t ? (t.terms ? t.terms.content : t.price * blocks) : 0);

    // --------------------------------------------------------- customer --
    // The customer is the name typed at the till: no search, no registration.
    const [walkInName, setWalkInName] = useState('');
    const hasCustomer = walkInName.trim().length >= 2;

    // ---------------------------------------------------------- payment --
    const [method, setMethod] = useState<'cash' | 'gcash'>('cash');
    const [cashTendered, setCashTendered] = useState('');
    const [gcashReference, setGcashReference] = useState('');
    const [gcashConfirmed, setGcashConfirmed] = useState(false);
    const [showGcash, setShowGcash] = useState(false);
    const [busy, setBusy] = useState(false);

    // The whole amount due now: the total (Full Payment) or the tank deposit (Deposit).
    const amountPaid = amountDue;
    // By Deposit, the content charge stays as the balance, paid later.
    const remaining = Math.max(Math.round((quote.total - amountPaid) * 100) / 100, 0);
    const change = method === 'cash' && cashTendered ? Math.max(Number(cashTendered) - amountPaid, 0) : 0;

    const paymentProblem = (() => {
        if (!shift) return 'Start your shift first.';
        if (!hasCustomer) return 'Type the customer\'s name.';
        if (lines.length === 0) return 'Add at least one tank.';
        if (needsDepositAmount && (Number(depositAmount) < depositTerms.minimum || Number(depositAmount) > depositTerms.maximum))
            return `Enter a deposit from ${peso(depositTerms.minimum)} to ${peso(depositTerms.maximum)}.`;
        if (amountPaid <= 0) return 'Enter the amount paid.';
        if (method === 'cash' && cashTendered && Number(cashTendered) < amountPaid) return 'Cash received is less than the amount paid.';
        if (method === 'gcash' && (!gcashReference.trim() || !gcashConfirmed)) return 'Verify the GCash payment first.';
        return null;
    })();

    const reset = () => {
        setLines([]);
        setWalkInName('');
        setCashTendered('');
        setGcashReference('');
        setGcashConfirmed(false);
        setPaymentType('full');
        setDepositAmount('');
        setStartDate(today);
        setDays(durations[0] ?? 7);
    };

    const checkout = () => {
        if (paymentProblem || !hasCustomer) return;
        setBusy(true);
        router.post(
            '/cashier/checkout',
            {
                customer_name: walkInName.trim(),
                lines: lines.map((l) => ({ tank_type_id: l.typeId, tank_id: l.tankId })),
                start_date: startDate,
                days,
                payment_method: method,
                payment_type: paymentType,
                deposit_amount: needsDepositAmount ? Number(depositAmount) : null,
                amount_paid: Number(amountPaid.toFixed(2)),
                cash_tendered: method === 'cash' && cashTendered ? Number(cashTendered) : null,
                gcash_reference: method === 'gcash' ? gcashReference.trim() : null,
                confirmed: method === 'gcash' ? gcashConfirmed : null,
            },
            {
                preserveScroll: true,
                onSuccess: (page) => {
                    if (!(page.props as { flash?: { error?: string } }).flash?.error) reset();
                },
                onError: (errs) => showAlert('Please check', Object.values(errs)[0] as string, 'error'),
                onFinish: () => setBusy(false),
            },
        );
    };

    // ------------------------------------------------------------ shift --
    const [showStart, setShowStart] = useState(false);
    // "End Shift Now" on the logout warning opens here with ?end_shift=1.
    const [showEnd, setShowEnd] = useState(() => !!shift && typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('end_shift'));
    const [openingCash, setOpeningCash] = useState('');
    const [selfie, setSelfie] = useState<File | null>(null);
    const [countedCash, setCountedCash] = useState('');
    const [endNotes, setEndNotes] = useState('');
    const [showReceipt, setShowReceipt] = useState(!!receipt);
    const [showReport, setShowReport] = useState(!!endShiftReport);
    useEffect(() => setShowReceipt(!!receipt), [receipt]);
    useEffect(() => setShowReport(!!endShiftReport), [endShiftReport]);

    const startShift = () => {
        if (!selfie) {
            showAlert('Selfie required', 'Take your time-in selfie before starting the shift.', 'warning');
            return;
        }
        router.post('/cashier/start-shift', { opening_cash: Number(openingCash || 0), selfie }, {
            forceFormData: true,
            preserveScroll: true,
            onSuccess: () => { setShowStart(false); setOpeningCash(''); setSelfie(null); },
            onError: (errs) => showAlert('Please check', Object.values(errs)[0] as string, 'error'),
        });
    };

    const endShift = () =>
        router.post('/cashier/end-shift', { counted_cash: Number(countedCash || 0), notes: endNotes || null }, {
            preserveScroll: true,
            onSuccess: () => { setShowEnd(false); setCountedCash(''); setEndNotes(''); },
            onError: (errs) => showAlert('Please check', Object.values(errs)[0] as string, 'error'),
        });

    const difference = shift ? Number(countedCash || 0) - shift.expected_cash : 0;

    return (
        <CashierLayout>
            <Head title="Cashier Rental Checkout" />
            <div className="min-h-screen bg-gray-50 p-4 sm:p-6 dark:bg-gray-900">
                {/* Header + shift */}
                <div className="mb-6 flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
                    <div>
                        <h1 className="text-3xl font-bold text-gray-900 dark:text-gray-100">{tab === 'refill' ? 'Cashier Walk-in Refill' : 'Cashier Rental Checkout'}</h1>
                        <p className="mt-1 text-gray-600 dark:text-gray-400">
                            {!shift
                                ? 'Start your shift to begin processing rental transactions and payments.'
                                : tab === 'refill'
                                  ? "Refill customers' tanks at the counter: no approval, paid in full, with a refill receipt."
                                  : 'Process rentals, accept payments, and issue rental receipts.'}
                        </p>
                    </div>
                    {shift ? (
                        <div className="flex flex-wrap items-center gap-3">
                            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 dark:border-emerald-800 dark:bg-emerald-900/20">
                                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                                <div>
                                    <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-300">Shift Active</p>
                                    <p className="text-xs text-emerald-700 dark:text-emerald-400">Shift ID: {shift.code}</p>
                                </div>
                            </div>
                            <div className="flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2 dark:border-gray-700 dark:bg-gray-800">
                                {shift.start_selfie ? (
                                    <a href={storageUrl(shift.start_selfie)} target="_blank" rel="noreferrer" title="Time-in selfie">
                                        <img src={storageUrl(shift.start_selfie)} alt="Time-in selfie" className="h-9 w-9 rounded-full object-cover ring-2 ring-emerald-200" />
                                    </a>
                                ) : (
                                    <Clock className="h-4 w-4 text-gray-400" />
                                )}
                                <div className="text-xs text-gray-600 dark:text-gray-300">
                                    <p>Started: {shift.started_at}</p>
                                    <p>Cashier: {shift.cashier} · Opening cash {peso(shift.opening_cash)}</p>
                                </div>
                            </div>
                            <button type="button" onClick={() => setShowEnd(true)} className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-900/20 dark:text-rose-300">
                                End Shift
                            </button>
                        </div>
                    ) : (
                        <button type="button" onClick={() => setShowStart(true)} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700">
                            <Play className="h-4 w-4" /> Start Shift
                        </button>
                    )}
                </div>

                <div className="mb-6 inline-flex rounded-xl border border-gray-200 bg-white p-1 dark:border-gray-700 dark:bg-gray-800" role="tablist" aria-label="Cashier task">
                    {([
                        ['rental', 'Rental Checkout'],
                        ['refill', 'Walk-in Refill'],
                    ] as const).map(([key, text]) => (
                        <button
                            key={key}
                            type="button"
                            role="tab"
                            aria-selected={tab === key}
                            onClick={() => setTab(key)}
                            className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
                                tab === key ? 'bg-blue-600 text-white' : 'text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700'
                            }`}
                        >
                            {text}
                        </button>
                    ))}
                </div>

                {tab === 'refill' ? (
                    <CounterRefill types={refillTypes} recent={recentRefills} receipt={refillReceipt} shiftOpen={!!shift} />
                ) : (
                <div className={`grid gap-6 xl:grid-cols-[7fr_5fr] ${shift ? '' : 'pointer-events-none opacity-50'}`}>
                    {/* ------------------------------------------------ left -- */}
                    <div className="space-y-6">
                        <Panel icon={<Package className="h-5 w-5" />} title="Available Tanks">
                            <div className="relative mb-4">
                                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search tank type…" className={`${input} pl-9`} />
                            </div>
                            <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
                                {visibleTanks.map((t) => {
                                    const left = t.quantity - used(t.id);
                                    return (
                                        <div key={t.id} className="flex flex-col rounded-xl border border-gray-100 p-3 dark:border-gray-700">
                                            <div className="flex items-center gap-3">
                                                <div className="flex h-16 w-12 shrink-0 items-center justify-center">
                                                    <TankArt src={t.image} fallbackSrc={t.artwork_url} alt={t.tank_type} className="h-16" />
                                                </div>
                                                <div className="min-w-0">
                                                    <p className="truncate font-semibold text-gray-900 dark:text-gray-100">{t.tank_type}</p>
                                                    <span className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${left > 0 ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300' : 'bg-gray-100 text-gray-500 dark:bg-gray-700'}`}>
                                                        {left > 0 ? `${left} available` : 'None available'}
                                                    </span>
                                                    <p className="mt-1 text-sm font-medium text-gray-700 dark:text-gray-300">
                                                        {t.terms ? `Content ${peso(t.terms.content)} · Deposit ${peso(t.terms.deposit)}` : t.rate_label}
                                                    </p>
                                                </div>
                                            </div>
                                            <button
                                                type="button"
                                                disabled={left <= 0}
                                                onClick={() => addLine(t)}
                                                className="mt-3 inline-flex items-center justify-center gap-1 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-gray-300 dark:disabled:bg-gray-700"
                                            >
                                                <Plus className="h-4 w-4" /> Add to Rental
                                            </button>
                                        </div>
                                    );
                                })}
                                {visibleTanks.length === 0 && <p className="col-span-full py-6 text-center text-sm text-gray-500">No tank types match.</p>}
                            </div>
                        </Panel>

                        <Panel
                            icon={<CreditCard className="h-5 w-5" />}
                            title="Rental Summary"
                            action={lines.length > 0 && (
                                <button type="button" onClick={() => setLines([])} className="inline-flex items-center gap-1 text-sm font-medium text-rose-600 hover:underline">
                                    <Trash2 className="h-4 w-4" /> Clear All
                                </button>
                            )}
                        >
                            {lines.length === 0 ? (
                                <p className="py-8 text-center text-sm text-gray-500">No tanks yet — use Add to Rental above.</p>
                            ) : (
                                <div className="overflow-x-auto">
                                    <table className="w-full min-w-max text-sm">
                                        <thead>
                                            <tr className="border-b border-gray-100 text-left text-xs uppercase tracking-wide text-gray-500 dark:border-gray-700">
                                                <th className="px-2 py-2">#</th>
                                                <th className="px-2 py-2">Tank ID</th>
                                                <th className="px-2 py-2">Tank Type</th>
                                                <th className="px-2 py-2">Period</th>
                                                <th className="px-2 py-2 text-right">Days</th>
                                                <th className="px-2 py-2 text-right">Content</th>
                                                <th className="px-2 py-2 text-right">Tank Deposit</th>
                                                <th className="px-2 py-2" />
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {lines.map((l, i) => {
                                                const t = typeById[l.typeId];
                                                const takenElsewhere = lines.filter((o) => o.key !== l.key && o.tankId).map((o) => o.tankId);
                                                return (
                                                    <tr key={l.key} className="border-b border-gray-50 dark:border-gray-700/50">
                                                        <td className="px-2 py-2 text-gray-500">{i + 1}</td>
                                                        <td className="px-2 py-2">
                                                            <select
                                                                value={l.tankId ?? ''}
                                                                onChange={(e) => setLines((ls) => ls.map((x) => (x.key === l.key ? { ...x, tankId: e.target.value ? Number(e.target.value) : null } : x)))}
                                                                className="h-8 rounded-md border border-gray-300 bg-white px-2 font-mono text-xs dark:border-gray-600 dark:bg-gray-900"
                                                                aria-label="Tank ID"
                                                            >
                                                                <option value="">Auto (oldest refill)</option>
                                                                {t?.cylinders.filter((c) => !takenElsewhere.includes(c.id)).map((c) => (
                                                                    <option key={c.id} value={c.id}>{c.tank_id}</option>
                                                                ))}
                                                            </select>
                                                        </td>
                                                        <td className="px-2 py-2 font-medium text-gray-900 dark:text-gray-100">{t?.tank_type}</td>
                                                        <td className="px-2 py-2 text-gray-600 dark:text-gray-300">{fmtDate(startDate).replace(/, \d{4}$/, '')} – {fmtDate(dueDate)}</td>
                                                        <td className="px-2 py-2 text-right">{days}</td>
                                                        <td className="px-2 py-2 text-right font-medium">{peso(lineContent(t))}</td>
                                                        <td className="px-2 py-2 text-right">{t?.terms ? peso(t.terms.deposit) : '—'}</td>
                                                        <td className="px-2 py-2 text-right">
                                                            <button type="button" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} className="text-rose-500 hover:text-rose-700" aria-label="Remove">
                                                                <Trash2 className="h-4 w-4" />
                                                            </button>
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                    <div className="mt-4 ml-auto max-w-xs space-y-1 text-sm">
                                        <div className="flex justify-between text-gray-600 dark:text-gray-300"><span>Content / Refill</span><span>{peso(quote.content)}</span></div>
                                        <div className="flex justify-between text-gray-600 dark:text-gray-300"><span>Tank Deposit</span><span>{peso(quote.deposit)}</span></div>
                                        {(vatRate ?? 0) > 0 && (
                                            <div className="flex justify-between text-gray-600 dark:text-gray-300"><span>VAT ({Math.round((vatRate ?? 0) * 100)}%)</span><span>{peso(quote.vat)}</span></div>
                                        )}
                                        <div className="flex justify-between border-t border-gray-100 pt-1 font-semibold text-gray-800 dark:border-gray-700 dark:text-gray-100"><span>Total</span><span>{peso(quote.total)}</span></div>
                                        <div className="flex justify-between rounded-lg bg-blue-50 px-3 py-2 text-base font-bold text-blue-900 dark:bg-blue-900/30 dark:text-blue-200"><span>{byDeposit ? 'Pay Now (Deposit)' : 'Amount Due'}</span><span>{peso(amountDue)}</span></div>
                                        {byDeposit && <div className="flex justify-between text-amber-700 dark:text-amber-300"><span>Balance (content, paid later)</span><span>{peso(remaining)}</span></div>}
                                        <p className="text-xs text-gray-400">Priced as Request a Rental: content and tank deposit per cylinder. The Tank ID is set on each line; "Auto" takes the one refilled longest ago.</p>
                                    </div>
                                </div>
                            )}
                        </Panel>

                        <Panel icon={<Clock className="h-5 w-5" />} title="Recent Transactions (this shift)">
                            {recent.length === 0 ? (
                                <p className="py-6 text-center text-sm text-gray-500">No rentals checked out yet this shift.</p>
                            ) : (
                                <div className="overflow-x-auto">
                                    <table className="w-full min-w-max text-sm">
                                        <thead>
                                            <tr className="border-b border-gray-100 text-left text-xs uppercase tracking-wide text-gray-500 dark:border-gray-700">
                                                <th className="px-2 py-2">Rental No.</th><th className="px-2 py-2">Time</th><th className="px-2 py-2">Customer</th>
                                                <th className="px-2 py-2 text-right">Tanks</th><th className="px-2 py-2 text-right">Total</th><th className="px-2 py-2 text-right">Paid</th><th className="px-2 py-2">Method</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {recent.map((r) => (
                                                <tr key={r.id} className="border-b border-gray-50 dark:border-gray-700/50">
                                                    <td className="px-2 py-2"><a href={`/rentals/${r.id}`} className="font-medium text-blue-600 hover:underline dark:text-blue-400">{r.number}</a></td>
                                                    <td className="px-2 py-2 text-gray-600">{r.time}</td>
                                                    <td className="px-2 py-2">{r.customer}</td>
                                                    <td className="px-2 py-2 text-right">{r.tanks}</td>
                                                    <td className="px-2 py-2 text-right">{peso(r.total)}</td>
                                                    <td className="px-2 py-2 text-right">{peso(r.paid)}</td>
                                                    <td className="px-2 py-2">{r.method}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </Panel>
                    </div>

                    {/* ----------------------------------------------- right -- */}
                    <div className="space-y-6">
                        <Panel
                            icon={<Users className="h-5 w-5" />}
                            title="Customer Information"
                        >
                            <label className="block text-sm">
                                <span className="mb-1 block text-xs font-medium text-gray-500">Customer Name</span>
                                <input
                                    value={walkInName}
                                    onChange={(e) => setWalkInName(nameOnly(e.target.value))}
                                    placeholder="Type the name, e.g. Juan Dela Cruz"
                                    className={input}
                                />
                            </label>
                            {hasCustomer && <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-400">This rental will be under “{walkInName.trim()}”.</p>}
                        </Panel>

                        <Panel icon={<CalendarDays className="h-5 w-5" />} title="Rental Details">
                            <div className="grid gap-3 sm:grid-cols-3">
                                <label className="text-sm">
                                    <span className="mb-1 block text-xs font-medium text-gray-500">Rental Start Date</span>
                                    <input type="date" min={today} value={startDate} onChange={(e) => e.target.value && setStartDate(e.target.value)} className={input} />
                                </label>
                                <label className="text-sm">
                                    <span className="mb-1 block text-xs font-medium text-gray-500">Rental Duration</span>
                                    <select value={days} onChange={(e) => setDays(Number(e.target.value))} className={input}>
                                        {durations.map((d) => <option key={d} value={d}>{d} days</option>)}
                                    </select>
                                </label>
                                <label className="text-sm">
                                    <span className="mb-1 block text-xs font-medium text-gray-500">Due Date</span>
                                    <input value={fmtDate(dueDate)} disabled className={input} />
                                </label>
                            </div>
                        </Panel>

                        <Panel icon={<CreditCard className="h-5 w-5" />} title="Payment Information">
                            <div className="grid gap-4 sm:grid-cols-2">
                                <label className="text-sm">
                                    <span className="mb-1 block text-xs font-medium text-gray-500">Payment Method</span>
                                    <select value={method} onChange={(e) => { setMethod(e.target.value as 'cash' | 'gcash'); setGcashConfirmed(false); }} className={input}>
                                        <option value="cash">Cash</option>
                                        <option value="gcash">GCash</option>
                                    </select>
                                </label>
                                <label className="text-sm">
                                    <span className="mb-1 block text-xs font-medium text-gray-500">Payment Type</span>
                                    <select value={paymentType} onChange={(e) => { setPaymentType(e.target.value as 'full' | 'deposit'); setGcashConfirmed(false); }} className={input}>
                                        <option value="full">Full Payment</option>
                                        <option value="deposit">Deposit</option>
                                    </select>
                                </label>
                            </div>

                            {byDeposit && (
                                <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-200">
                                    The customer pays the tank deposit now; the content charge stays as the balance, paid later. {peso(depositTerms.deduction)} is taken from the deposit every {depositTerms.every_days} days the tank is out, and what is left is refunded on return.
                                </div>
                            )}
                            {needsDepositAmount && (
                                <label className="mt-3 block text-sm">
                                    <span className="mb-1 block text-xs font-medium text-gray-500">Deposit Amount ({peso(depositTerms.minimum)} – {peso(depositTerms.maximum)})</span>
                                    <input type="number" min={depositTerms.minimum} max={depositTerms.maximum} step="0.01" value={depositAmount} onChange={(e) => { setDepositAmount(e.target.value); setGcashConfirmed(false); }} placeholder={depositTerms.minimum.toFixed(2)} className={input} />
                                </label>
                            )}

                            <div className="mt-4 grid grid-cols-3 gap-3">
                                <div className="rounded-xl bg-gray-50 p-3 dark:bg-gray-900/40">
                                    <p className="text-xs text-gray-500">{byDeposit ? 'Pay Now' : 'Amount Due'}</p>
                                    <p className="mt-1 text-lg font-bold text-gray-900 dark:text-gray-100">{peso(amountDue)}</p>
                                </div>
                                <div className="rounded-xl bg-gray-50 p-3 dark:bg-gray-900/40">
                                    <p className="text-xs text-gray-500">Amount Paid</p>
                                    <p className="mt-1 text-lg font-bold text-gray-900 dark:text-gray-100">{peso(amountPaid)}</p>
                                </div>
                                <div className={`rounded-xl p-3 ${remaining > 0 ? 'bg-amber-50 dark:bg-amber-900/20' : 'bg-emerald-50 dark:bg-emerald-900/20'}`}>
                                    <p className="text-xs text-gray-500">Remaining Balance</p>
                                    <p className={`mt-1 text-lg font-bold ${remaining > 0 ? 'text-amber-700 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-300'}`}>{peso(remaining)}</p>
                                </div>
                            </div>

                            {method === 'cash' ? (
                                <div className="mt-4 grid grid-cols-2 gap-3">
                                    <label className="text-sm">
                                        <span className="mb-1 block text-xs font-medium text-gray-500">Cash Received</span>
                                        <input type="number" min="0" step="0.01" value={cashTendered} onChange={(e) => setCashTendered(e.target.value)} placeholder={amountPaid.toFixed(2)} className={input} />
                                    </label>
                                    <div className="text-sm">
                                        <span className="mb-1 block text-xs font-medium text-gray-500">Change</span>
                                        <p className="flex h-10 items-center text-lg font-semibold text-gray-900 dark:text-gray-100">{peso(change)}</p>
                                    </div>
                                </div>
                            ) : (
                                <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-blue-100 bg-blue-50/60 p-3 dark:border-blue-900 dark:bg-blue-900/20">
                                    <div className="text-sm">
                                        <p className="font-medium text-blue-900 dark:text-blue-200">GCash Payment Verification</p>
                                        <p className="text-xs text-blue-800/80 dark:text-blue-300">
                                            {gcashConfirmed && gcashReference ? `Verified · reference ${gcashReference}` : 'Enter the GCash reference and confirm the payment.'}
                                        </p>
                                    </div>
                                    <button type="button" disabled={!hasCustomer || amountPaid <= 0} onClick={() => setShowGcash(true)} className="rounded-lg border border-blue-300 bg-white px-3 py-2 text-sm font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-40 dark:border-blue-800 dark:bg-gray-800 dark:text-blue-300">
                                        {gcashConfirmed ? 'Edit' : 'Open GCash Verification'}
                                    </button>
                                </div>
                            )}

                            <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row">
                                <button type="button" onClick={reset} className="rounded-xl border border-gray-300 px-5 py-3 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-200">
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={checkout}
                                    disabled={!!paymentProblem || busy}
                                    title={paymentProblem ?? ''}
                                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-gray-300 dark:disabled:bg-gray-700"
                                >
                                    <CheckCircle2 className="h-5 w-5" />
                                    {busy ? 'Saving…' : 'Confirm Payment & Complete Rental Checkout'}
                                </button>
                            </div>
                            {paymentProblem && shift && <p className="mt-2 text-center text-xs text-gray-500">{paymentProblem}</p>}
                        </Panel>
                    </div>
                </div>
                )}
            </div>

            {/* ------------------------------------------------ modals -- */}
            {showStart && (
                <Modal title="Start Shift" onClose={() => { setShowStart(false); setSelfie(null); }}>
                    <p className="mb-4 text-sm text-gray-600 dark:text-gray-300">Take a selfie to time in, then count the cash in the drawer before the first customer. The cash is checked against at the end of the shift.</p>
                    <div className="mb-4">
                        <SelfieCapture value={selfie} onChange={setSelfie} />
                    </div>
                    <label className="block text-sm">
                        <span className="mb-1 block text-xs font-medium text-gray-500">Opening Cash</span>
                        <input type="number" min="0" step="0.01" autoFocus value={openingCash} onChange={(e) => setOpeningCash(e.target.value)} placeholder="0.00" className={input} />
                    </label>
                    <button type="button" onClick={startShift} disabled={!selfie} className="mt-5 w-full rounded-xl bg-emerald-600 py-3 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-gray-300 dark:disabled:bg-gray-700">Start Shift</button>
                </Modal>
            )}

            {showEnd && shift && (
                <Modal title={`End Shift ${shift.code}`} onClose={() => setShowEnd(false)}>
                    <p className="mb-4 text-sm text-gray-600 dark:text-gray-300">Count the cash in the drawer and enter it below.</p>
                    <div className="space-y-1 rounded-xl bg-gray-50 p-4 text-sm dark:bg-gray-900/40">
                        <div className="flex justify-between"><span className="text-gray-500">Opening cash</span><span>{peso(shift.opening_cash)}</span></div>
                        <div className="flex justify-between"><span className="text-gray-500">Cash taken this shift</span><span>+ {peso(shift.cash_taken)}</span></div>
                        <div className="flex justify-between border-t pt-1 font-semibold dark:border-gray-700"><span>Expected cash</span><span>{peso(shift.expected_cash)}</span></div>
                        <div className="flex justify-between text-xs text-gray-400"><span>GCash taken (not in the drawer)</span><span>{peso(shift.gcash_taken)}</span></div>
                    </div>
                    <label className="mt-4 block text-sm">
                        <span className="mb-1 block text-xs font-medium text-gray-500">Counted Cash</span>
                        <input type="number" min="0" step="0.01" autoFocus value={countedCash} onChange={(e) => setCountedCash(e.target.value)} placeholder="0.00" className={input} />
                    </label>
                    {countedCash !== '' && (
                        <p className={`mt-2 text-sm font-semibold ${Math.abs(difference) < 0.01 ? 'text-emerald-600' : difference > 0 ? 'text-amber-600' : 'text-rose-600'}`}>
                            {Math.abs(difference) < 0.01 ? 'Balanced' : difference > 0 ? `Over ${peso(difference)}` : `Short ${peso(-difference)}`}
                        </p>
                    )}
                    <label className="mt-3 block text-sm">
                        <span className="mb-1 block text-xs font-medium text-gray-500">Notes (optional)</span>
                        <textarea value={endNotes} onChange={(e) => setEndNotes(e.target.value)} rows={2} className="w-full rounded-lg border border-gray-300 p-2 text-sm dark:border-gray-600 dark:bg-gray-900" />
                    </label>
                    <button type="button" disabled={countedCash === ''} onClick={endShift} className="mt-5 w-full rounded-xl bg-rose-600 py-3 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-40">End Shift & Print Report</button>
                </Modal>
            )}

            {showGcash && hasCustomer && (
                <Modal title="GCash Payment Verification" onClose={() => setShowGcash(false)}>
                    <div className="space-y-4 text-sm">
                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <p className="text-xs text-gray-500">Amount</p>
                                <p className="font-semibold">{peso(amountPaid)}</p>
                            </div>
                            <div>
                                <p className="text-xs text-gray-500">Customer</p>
                                <p className="font-semibold">{walkInName.trim()}</p>
                            </div>
                        </div>
                        <p className="rounded-lg bg-gray-50 p-2 text-xs text-gray-500 dark:bg-gray-900/40">Payment time is recorded by the server when you confirm — nothing to type.</p>
                        <label className="block">
                            <span className="mb-1 block text-xs font-medium text-gray-500">GCash Reference Number</span>
                            <input value={gcashReference} onChange={(e) => setGcashReference(e.target.value)} placeholder="e.g. 1234 567 890123" className={input} />
                            <span className="mt-1 block text-xs text-gray-500">Enter the GCash reference number shown on the verified transaction.</span>
                        </label>
                        <div>
                            <p className="mb-1 text-xs font-medium text-gray-500">Optional: scan the customer's receipt screenshot to fill it — check it matches.</p>
                            <GcashReceiptUpload onReferenceDetected={(ref) => ref && setGcashReference(ref)} expectedAmount={amountPaid} />
                        </div>
                        <label className="flex items-start gap-2 rounded-lg border border-gray-200 p-3 dark:border-gray-700">
                            <input type="checkbox" checked={gcashConfirmed} onChange={(e) => setGcashConfirmed(e.target.checked)} className="mt-0.5" />
                            <span>I confirm that I verified the payment details.</span>
                        </label>
                        <button
                            type="button"
                            disabled={!gcashReference.trim() || !gcashConfirmed}
                            onClick={() => setShowGcash(false)}
                            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 py-3 font-semibold text-white hover:bg-blue-700 disabled:opacity-40"
                        >
                            <ShieldCheck className="h-4 w-4" /> Use this GCash payment
                        </button>
                    </div>
                </Modal>
            )}


            {showReceipt && receipt && (
                <ReceiptPaper title="Rental Receipt" number={receipt.number} issuedAt={receipt.issued_at} cashier={receipt.cashier} onClose={() => setShowReceipt(false)}>
                    <ReceiptRow label="Tracking" value={receipt.tracking} />
                    <ReceiptRow label="Customer" value={receipt.customer} />
                    {receipt.contact && <ReceiptRow label="Contact" value={receipt.contact} />}
                    <ReceiptRule />
                    {receipt.tanks.map((t) => (
                        <ReceiptRow key={t.tank_id} label={t.tank_type} value={<span className="font-mono">{t.tank_id}</span>} />
                    ))}
                    <ReceiptRule />
                    <ReceiptRow label="Rental period" value={`${receipt.start} – ${receipt.due}`} />
                    <ReceiptRow label="Return by" value={receipt.due} strong />
                    <ReceiptRule />
                    {receipt.payment_type && <ReceiptRow label="Payment type" value={receipt.payment_type} />}
                    {receipt.content !== undefined ? (
                        <>
                            <ReceiptRow label="Content / refill" value={peso(receipt.content)} />
                            <ReceiptRow label="Tank deposit" value={peso(receipt.deposit ?? 0)} />
                        </>
                    ) : (
                        <ReceiptRow label="Rental charge" value={peso(receipt.total - (receipt.vat ?? 0))} />
                    )}
                    {(receipt.vat ?? 0) > 0 && <ReceiptRow label="VAT" value={peso(receipt.vat ?? 0)} />}
                    <ReceiptRow label="Total" value={peso(receipt.total)} strong />
                    <ReceiptRow label={`Paid (${receipt.method})`} value={peso(receipt.paid)} />
                    {receipt.change > 0 && <ReceiptRow label="Change" value={peso(receipt.change)} />}
                    <ReceiptRow label="Balance" value={peso(Math.max(receipt.total - receipt.paid, 0))} strong />
                    {receipt.deposit_terms && (
                        <p className="mt-2 text-[11px] leading-snug text-gray-600">
                            {peso(receipt.deposit_terms.deduction)} is deducted from the tank deposit every {receipt.deposit_terms.every_days} days the tank is out. The rest is refunded when the tank is returned.
                        </p>
                    )}
                    {receipt.reference && <ReceiptRow label="GCash ref." value={receipt.reference} />}
                </ReceiptPaper>
            )}

            {showReport && endShiftReport && (
                <Modal title={`Shift ${endShiftReport.code} — End of Shift`} onClose={() => setShowReport(false)} wide>
                    <div id="report-print-area" className="space-y-4 text-sm">
                        <div className="flex items-center gap-3">
                            {endShiftReport.start_selfie && (
                                <img src={storageUrl(endShiftReport.start_selfie)} alt="Time-in selfie" className="h-14 w-14 rounded-xl object-cover" />
                            )}
                            <p className="text-gray-600 dark:text-gray-300">
                                {endShiftReport.cashier} · {endShiftReport.started_at} to {endShiftReport.ended_at}
                                {endShiftReport.start_selfie && <span className="block text-xs text-gray-400">Time-in selfie taken at shift start</span>}
                            </p>
                        </div>
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                            {[
                                ['Opening cash', peso(endShiftReport.opening_cash)],
                                ['Cash taken', peso(endShiftReport.cash_taken)],
                                ['Expected cash', peso(endShiftReport.expected_cash)],
                                ['Counted cash', peso(endShiftReport.counted_cash)],
                            ].map(([k, v]) => (
                                <div key={k} className="rounded-xl bg-gray-50 p-3 dark:bg-gray-900/40"><p className="text-xs text-gray-500">{k}</p><p className="font-bold">{v}</p></div>
                            ))}
                        </div>
                        <p className={`rounded-xl p-3 text-center font-semibold ${Math.abs(endShiftReport.difference) < 0.01 ? 'bg-emerald-50 text-emerald-700' : endShiftReport.difference > 0 ? 'bg-amber-50 text-amber-700' : 'bg-rose-50 text-rose-700'}`}>
                            {Math.abs(endShiftReport.difference) < 0.01 ? 'Cash balanced' : endShiftReport.difference > 0 ? `Over by ${peso(endShiftReport.difference)}` : `Short by ${peso(-endShiftReport.difference)}`}
                        </p>
                        <p className="text-gray-600 dark:text-gray-300">
                            {endShiftReport.rentals} rental{endShiftReport.rentals === 1 ? '' : 's'} · {endShiftReport.tanks} tank{endShiftReport.tanks === 1 ? '' : 's'} released · charged {peso(endShiftReport.charged)} · GCash {peso(endShiftReport.gcash_taken)}
                        </p>
                        {endShiftReport.rows.length > 0 && (
                            <table className="w-full text-xs">
                                <thead><tr className="border-b text-left text-gray-500"><th className="py-1">Rental No.</th><th>Customer</th><th>Tank IDs</th><th className="text-right">Total</th><th className="text-right">Paid</th><th>Method</th></tr></thead>
                                <tbody>
                                    {endShiftReport.rows.map((r) => (
                                        <tr key={r.number} className="border-b last:border-0"><td className="py-1">{r.number}</td><td>{r.customer}</td><td className="font-mono">{r.tanks}</td><td className="text-right">{peso(r.total)}</td><td className="text-right">{peso(r.paid)}</td><td>{r.method}</td></tr>
                                    ))}
                                </tbody>
                            </table>
                        )}
                        {(endShiftReport.refills ?? 0) > 0 && (
                            <>
                                <p className="text-gray-600 dark:text-gray-300">
                                    {endShiftReport.refills} walk-in refill{endShiftReport.refills === 1 ? '' : 's'} · {endShiftReport.refill_tanks} tank{endShiftReport.refill_tanks === 1 ? '' : 's'} · {peso(endShiftReport.refill_total ?? 0)}
                                </p>
                                <table className="w-full text-xs">
                                    <thead><tr className="border-b text-left text-gray-500"><th className="py-1">Refill No.</th><th>Customer</th><th className="text-right">Tanks</th><th className="text-right">Total</th><th>Method</th></tr></thead>
                                    <tbody>
                                        {(endShiftReport.refill_rows ?? []).map((r) => (
                                            <tr key={r.number} className="border-b last:border-0"><td className="py-1">{r.number}</td><td>{r.customer}</td><td className="text-right">{r.tanks}</td><td className="text-right">{peso(r.total)}</td><td>{r.method}</td></tr>
                                        ))}
                                    </tbody>
                                </table>
                            </>
                        )}
                        {endShiftReport.notes && <p className="text-gray-600">Notes: {endShiftReport.notes}</p>}
                    </div>
                    <button type="button" onClick={() => window.print()} className="no-print mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 py-3 text-sm font-semibold text-white hover:bg-blue-700">
                        <Printer className="h-4 w-4" /> Print Report
                    </button>
                </Modal>
            )}

            {errors && Object.keys(errors).length > 0 && null}
        </CashierLayout>
    );
}
