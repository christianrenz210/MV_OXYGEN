import { GcashPaymentField } from '@/components/gcash-payment-field';
import TermsModal from '@/components/terms-modal';
import { addressPartError } from '@/lib/address';
import { nameOnly } from '@/lib/utils';
import { formatPhoneNumber, isValidPhilippinePhone, sanitizePhoneDigits, stripCountryCode } from '@/utils/phone';
import { Link, router } from '@inertiajs/react';
import { AlertTriangle, MapPin, Package, Phone, Search, User } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';

/**
 * Request a Rental (Section L), shared by submitting a new request and
 * editing one still pending. Editing leaves out Payment and the terms
 * checkbox: both were settled when the request was first submitted.
 */

export interface TankOption {
    type: string;
    price: number;
    deposit?: number | null;
    rate_label?: string;
    quantity: number;
    /** The name without its size word: Argon Small and Argon Big are both "Argon". */
    group?: string;
    /** The size word in the name ("Small", "Big", "Medium"), or null. */
    size?: string | null;
    /** Fill amounts (litres) this size can take; empty for a tank with no size. */
    fills?: number[];
    image?: string | null;
}

/** One card on Select Tank: the tank types that share a name, one per size. */
interface TankGroup {
    name: string;
    variants: TankOption[];
    quantity: number;
    image?: string | null;
}

const litres = (n: number) => `${n.toLocaleString('en-PH')} L`;

export interface RentalFormProfile {
    name: string;
    contact_number: string | null;
    saved_address: string | null;
    saved_barangay?: string | null;
}

export interface RentalFormPricing {
    rate_basis_days: number;
    security_deposit: number;
    delivery_fee_rate: number;
    delivery_fee_minimum: number;
    delivery_fee_maximum: number;
    /** Flat delivery fee per barangay; others pay the rate. */
    delivery_fees?: Record<string, number>;
    /** Paying by Deposit: its limits, and what is taken from it and how often. */
    deposit_plan?: { minimum: number; maximum: number; deduction: number; every_days: number };
    deposit_contract_rates: { tank_type: string; deposit: number; contract: number }[];
    /** VAT added on top (app/Services/Vat.php): its rate, and whether the deposit is taxed. */
    vat?: { rate: number; on_deposit: boolean };
}

/** A pending request being edited. */
export interface EditableRequest {
    id: number;
    recipient_name?: string | null;
    tank_type: string;
    tank_size?: string | null;
    tank_size_key?: string | null;
    tank_fill_litres?: number | null;
    quantity: number;
    start_date?: string | null;
    end_date?: string | null;
    purpose?: string | null;
    contact_number?: string | null;
    alternate_contact_number?: string | null;
    address?: string | null;
    fulfillment_method?: 'delivery' | 'pickup' | null;
    landmark?: string | null;
    preferred_delivery_at?: string | null;
    amount_paid?: number | string | null;
    payment_type?: string | null;
    security_deposit?: number | string | null;
}

interface Props {
    tankTypes: TankOption[];
    profile: RentalFormProfile;
    pricing: RentalFormPricing;
    today: string;
    /** Present when editing a pending request. */
    request?: EditableRequest;
    onSubmitted?: () => void;
    /** A new request opened from "Rent Now" starts on this tank. */
    initialTank?: string | null;
}

const BARANGAYS = [
    'Padolina',
    'Concepcion',
    'Rio Chico',
    'Pias',
    'Nazareth',
    'San Pedro',
    'Poblacion West',
    'Poblacion Central',
    'Sampaguita',
    'Bago',
    'Poblacion East',
    'Pulong Matong',
    'Palale',
];

const PURPOSES = ['Medical Use', 'Industrial Use', 'Construction', 'Welding', 'Laboratory', 'Emergency', 'Others'];

/** Dates travel as YYYY-MM-DD; working in UTC keeps a day a day whatever the browser's zone. */
const addDays = (date: string, days: number) => {
    const d = new Date(`${date}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
};
const daysBetween = (start: string, end: string) =>
    start && end ? Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86400000) : 0;
const peso = (n: number) => `₱${n.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** "₱7,000" for whole amounts (the tank cards' small price boxes), else as peso(). */
const pesoShort = (n: number) => (Number.isInteger(n) ? `₱${n.toLocaleString('en-PH')}` : peso(n));

const autoPurpose = (tankType: string) => {
    const t = tankType.toLowerCase();
    if (t.includes('medical') || t.includes('oxygen')) return 'Medical Use';
    if (t.includes('industrial')) return 'Industrial Use';
    if (t.includes('welding') || t.includes('argon') || t.includes('acetylene')) return 'Welding';
    if (t.includes('construction')) return 'Construction';
    if (t.includes('laboratory') || t.includes('nitro')) return 'Laboratory';
    return 'Others';
};

const input = (error?: string) =>
    `w-full px-3 py-2.5 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 dark:bg-gray-900 dark:text-gray-100 ${
        error ? 'border-red-500' : 'border-gray-300 dark:border-gray-600'
    }`;

/** The tank's picture, or a plain icon when there is none or it fails to load (uploads do not survive on Vercel). */
function TankPicture({ src }: { src?: string | null }) {
    const [failed, setFailed] = useState(false);
    return src && !failed ? (
        <img src={src} alt="" className="h-full w-full object-contain" onError={() => setFailed(true)} />
    ) : (
        <Package className="h-10 w-10 text-gray-400" />
    );
}

function Section({ n, title, hint, children }: { n: number; title: string; hint?: string; children: ReactNode }) {
    return (
        <section className="rounded-xl border border-gray-200 p-3 sm:p-4 dark:border-gray-700">
            <h2 className="flex items-center gap-2 text-base font-semibold text-gray-800 dark:text-gray-100">
                <span className="flex h-6 w-6 flex-none items-center justify-center rounded-full bg-blue-600 text-xs text-white">{n}</span>
                {title}
            </h2>
            {hint && <p className="mt-1 ml-8 text-xs text-gray-500 dark:text-gray-400">{hint}</p>}
            <div className="mt-3 space-y-3">{children}</div>
        </section>
    );
}

function Label({ children, htmlFor }: { children: ReactNode; htmlFor?: string }) {
    return (
        <label htmlFor={htmlFor} className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">
            {children}
        </label>
    );
}

function FieldError({ message }: { message?: string }) {
    return message ? <p className="mt-1 text-sm text-red-600 dark:text-red-400">{message}</p> : null;
}

function PhoneInput({
    id,
    value,
    onChange,
    error,
    required,
}: {
    id: string;
    value: string;
    onChange: (v: string) => void;
    error?: string;
    required?: boolean;
}) {
    return (
        <div className="relative">
            <div className="absolute top-1/2 left-3 -translate-y-1/2 font-medium text-gray-600 dark:text-gray-400">+63</div>
            <Phone className="absolute top-1/2 left-14 h-4 w-4 -translate-y-1/2 text-gray-400 dark:text-gray-500" />
            <input
                id={id}
                type="tel"
                inputMode="numeric"
                value={stripCountryCode(value)}
                onChange={(e) => onChange(formatPhoneNumber(sanitizePhoneDigits(e.target.value)))}
                className={`${input(error)} pl-20`}
                placeholder="9XXXXXXXXX"
                maxLength={10}
                required={required}
            />
        </div>
    );
}

/**
 * Store Pickup: a day and time within the rental period, while the store is
 * open (Monday–Saturday, 8:00 AM–5:00 PM). The server checks the same.
 */
const pickupScheduleProblem = (value: string, start: string, end: string): string => {
    if (!value) return 'Choose when you will pick up the tank at the store.';
    const [day, time] = value.split('T');
    if ((start && day < start) || (end && day > end)) return 'Pick a pickup date within your rental period.';
    const sunday = new Date(`${day}T00:00:00Z`).getUTCDay() === 0;
    if (sunday || !time || time < '08:00' || time > '17:00') {
        return 'The store is open Monday to Saturday, 8:00 AM to 5:00 PM. Pick a time within those hours.';
    }
    return '';
};

/** "12 Rizal St, Bago (Near: church)" → "12 Rizal St, Bago": the landmark has its own field. */
const withoutLandmark = (address: string) => address.replace(/\s*\(Near: [^)]*\)\s*$/, '');

/** A stored UTC timestamp as the Manila wall-clock value a datetime-local input expects. */
const toManilaInput = (iso?: string | null) => {
    if (!iso) return '';
    const d = new Date(new Date(iso).getTime() + 8 * 3600 * 1000);
    return d.toISOString().slice(0, 16);
};

type AddressSource = 'saved' | 'other' | 'current';

export function RentalRequestForm({ tankTypes, profile, pricing, today, request, onSubmitted, initialTank }: Props) {
    const editing = Boolean(request);
    const profilePhone = formatPhoneNumber(profile.contact_number ?? '');
    const profilePhoneOk = isValidPhilippinePhone(profilePhone);

    // When editing, the request's own address is offered as it stands.
    const currentAddress =
        request && request.fulfillment_method !== 'pickup' && request.address && request.address !== 'Pickup at Store'
            ? withoutLandmark(request.address)
            : null;
    const initialSource: AddressSource =
        currentAddress && currentAddress !== profile.saved_address ? 'current' : profile.saved_address ? 'saved' : 'other';
    const initialRecipient = request?.recipient_name ?? profile.name;
    const initialContact = formatPhoneNumber(request?.contact_number ?? profile.contact_number ?? '');
    const startTank = request ? request.tank_type.split(',')[0].trim() : (initialTank ?? '');
    const initialPurpose = request?.purpose ?? (startTank ? autoPurpose(startTank) : '');
    const knownPurpose = PURPOSES.includes(initialPurpose) || initialPurpose === '';

    // Argon Small and Argon Big share one card ("Argon"); its Size dropdown picks the type.
    const groupOf = (type: string) => tankTypes.find((t) => t.type === type)?.group ?? type;
    const groups = useMemo<TankGroup[]>(() => {
        const byName = new Map<string, TankOption[]>();
        tankTypes.forEach((t) => {
            const name = t.group ?? t.type;
            byName.set(name, [...(byName.get(name) ?? []), t]);
        });
        return [...byName.entries()].map(([name, variants]) => {
            // Smallest size first.
            const sorted = [...variants].sort((a, b) => Math.max(0, ...(a.fills ?? [])) - Math.max(0, ...(b.fills ?? [])));
            return { name, variants: sorted, quantity: sorted.reduce((n, t) => n + t.quantity, 0), image: sorted.find((t) => t.image)?.image };
        });
    }, [tankTypes]);
    const fullFill = (t?: TankOption) => (t?.fills?.length ? String(Math.max(...t.fills)) : '');
    const startOption = tankTypes.find((t) => t.type === startTank);
    // A card with only one size picks that type straight away.
    const startGroup = startTank ? groupOf(startTank) : '';

    const [form, setForm] = useState({
        tank_group: startGroup,
        tank_type: startTank,
        // How much the tank is filled with, up to its size's capacity.
        tank_fill: request?.tank_fill_litres ? String(request.tank_fill_litres) : fullFill(startOption),
        quantity: String(request?.quantity ?? 1),
        start_date: request?.start_date?.slice(0, 10) ?? today,
        end_date: request?.end_date?.slice(0, 10) ?? addDays(today, pricing.rate_basis_days),
        fulfillment_method: (request?.fulfillment_method ?? 'delivery') as 'delivery' | 'pickup',
        recipient_different: Boolean(request) && (initialRecipient !== profile.name || initialContact !== profilePhone),
        recipient_name: initialRecipient,
        contact_number: initialContact,
        alternate_contact_number: formatPhoneNumber(request?.alternate_contact_number ?? ''),
        address_source: initialSource,
        barangay: '',
        street: '',
        house_number: '',
        // No saved address yet: keep the first one typed, so the next order is quicker.
        save_address: !editing && !profile.saved_address,
        landmark: request?.landmark ?? '',
        preferred_delivery_at: toManilaInput(request?.preferred_delivery_at),
        purpose: knownPurpose ? initialPurpose : 'Others',
        purpose_other: knownPurpose ? '' : initialPurpose,
        payment_type: 'full' as 'full' | 'deposit',
        deposit_amount: String(pricing.deposit_plan?.minimum ?? ''),
        // Nothing chosen until the customer picks Cash or GCash, so no cash or
        // reference field shows before then.
        payment_method: '' as '' | 'cash' | 'gcash',
        cash_amount: '',
        reference_number: '',
        terms_accepted: false,
    });
    const [errors, setErrors] = useState<Record<string, string>>({});
    // The GCash receipt screenshot, sent with the order so staff can check it.
    const [receiptFile, setReceiptFile] = useState<File | null>(null);
    const [processing, setProcessing] = useState(false);
    const [submitError, setSubmitError] = useState('');
    const [showTerms, setShowTerms] = useState(false);

    const set = <K extends keyof typeof form>(field: K, value: (typeof form)[K]) => {
        setForm((prev) => ({ ...prev, [field]: value }));
        if (errors[field as string]) setErrors((prev) => ({ ...prev, [field as string]: '' }));
    };

    const tank = tankTypes.find((t) => t.type === form.tank_type);
    const group = groups.find((g) => g.name === form.tank_group);
    const hasSizes = (group?.variants.length ?? 0) > 1;
    // Select Tank's search box (shown when there are more than three cards).
    const [tankSearch, setTankSearch] = useState('');
    const needle = tankSearch.trim().toLowerCase();
    const visibleGroups = groups.filter(
        (g) => g.name === form.tank_group || g.name.toLowerCase().includes(needle) || g.variants.some((t) => t.type.toLowerCase().includes(needle)),
    );
    const quantity = Math.max(parseInt(form.quantity, 10) || 0, 0);
    const available = tank?.quantity ?? 0;
    const notEnoughStock = Boolean(tank) && quantity > available;
    const delivery = form.fulfillment_method === 'delivery';

    // Where the tank goes, for the delivery fee: the typed barangay, else the saved one (as the server reads it).
    const feeBarangay = form.address_source === 'other' ? form.barangay : (profile.saved_barangay ?? '');

    // Paying by Deposit (a request being edited keeps how it was paid).
    const plan = pricing.deposit_plan;
    const byDeposit = editing ? request?.payment_type === 'deposit' : form.payment_type === 'deposit';
    const fixedDeposit = tank?.deposit != null;
    const depositAmount = fixedDeposit
        ? tank.deposit! * Math.max(quantity, 1)
        : editing
          ? Number(request?.security_deposit ?? 0)
          : parseFloat(form.deposit_amount) || 0;
    const depositOutOfRange = !fixedDeposit && !editing && byDeposit && !!plan && (depositAmount < plan.minimum || depositAmount > plan.maximum);
    // GCash needs a reference read off the receipt (or confirmed by GCash);
    // until there is one the request cannot go in, terms ticked or not.
    const gcashUnverified = !editing && form.payment_method === 'gcash' && !form.reference_number;

    // A preview of what the server will charge (RentalQuote); the server recalculates on submit.
    const quote = useMemo(() => {
        const days = daysBetween(form.start_date, form.end_date);
        const blocks = Math.max(Math.ceil(days / pricing.rate_basis_days), 1);
        // Listed content prices buy the gas in each cylinder, once per request.
        const charge = (tank?.price ?? 0) * Math.max(quantity, 1) * (fixedDeposit ? 1 : blocks);
        const flat = feeBarangay ? pricing.delivery_fees?.[feeBarangay] : undefined;
        const calculatedFee = Math.round((flat ?? charge * pricing.delivery_fee_rate) * 100) / 100;
        const deliveryFee = delivery ? Math.min(pricing.delivery_fee_maximum, Math.max(pricing.delivery_fee_minimum, calculatedFee)) : 0;
        // Both types are charged content, tank deposit and delivery fee. By Deposit,
        // the deposit and delivery fee are paid now and the content is the balance.
        const rental = charge;
        const deposit = fixedDeposit || byDeposit ? depositAmount : pricing.security_deposit;
        // VAT on top, each part rounded on its own as the server does. By Deposit
        // the content's VAT is paid later with it.
        const vatRate = pricing.vat?.rate ?? 0;
        const vatOf = (n: number) => Math.round(n * vatRate * 100) / 100;
        const contentVat = vatOf(rental);
        const upfrontVat = vatOf(deliveryFee) + (pricing.vat?.on_deposit ? vatOf(deposit) : 0);
        const vat = Math.round((contentVat + upfrontVat) * 100) / 100;
        const total = Math.round((rental + deposit + deliveryFee + vat) * 100) / 100;
        const due = byDeposit ? Math.round((deposit + deliveryFee + upfrontVat) * 100) / 100 : total;
        return { days, blocks, rental, deliveryFee, deposit, vat, contentVat, upfrontVat, total, due };
    }, [form.start_date, form.end_date, tank, quantity, delivery, pricing, feeBarangay, byDeposit, depositAmount, fixedDeposit]);

    // Display and submit the same calculated amount immediately when the quote changes.
    const amountPaid = quote.due;

    const changePaymentType = (type: 'full' | 'deposit') => {
        setForm((prev) => ({ ...prev, payment_type: type }));
        setErrors((prev) => ({ ...prev, payment_type: '', amount_paid: '', deposit_amount: '' }));
    };

    const datesOk = quote.days > 0;

    // A size starts filled to its own capacity; the smaller amounts stay in the list.
    const chooseSize = (type: string) => {
        const next = tankTypes.find((t) => t.type === type);
        setForm((prev) => ({ ...prev, tank_type: type, tank_fill: fullFill(next) }));
        setErrors((prev) => ({ ...prev, tank_type: '', tank_size: '', tank_fill: '', quantity: '' }));
    };

    const chooseTank = (name: string) => {
        const variants = groups.find((g) => g.name === name)?.variants ?? [];
        // One size: that is the tank. Several: the customer picks the size next.
        const only = variants.length === 1 ? variants[0] : undefined;
        setForm((prev) => ({
            ...prev,
            tank_group: name,
            tank_type: only?.type ?? '',
            tank_fill: fullFill(only),
            purpose: autoPurpose(name),
            purpose_other: '',
        }));
        setErrors((prev) => ({ ...prev, tank_type: '', tank_size: '', tank_fill: '', quantity: '' }));
    };

    const changeStart = (value: string) => {
        // Keep the period: moving the start moves the return date with it.
        const length = Math.max(quote.days, 1);
        setForm((prev) => ({ ...prev, start_date: value, end_date: value ? addDays(value, length) : prev.end_date }));
        setErrors((prev) => ({ ...prev, start_date: '', end_date: '' }));
    };

    const toggleRecipient = (different: boolean) => {
        setForm((prev) => ({
            ...prev,
            recipient_different: different,
            // Back to the account holder: put the profile values back.
            recipient_name: different ? '' : profile.name,
            contact_number: different ? '' : profilePhone,
        }));
    };

    const changePaymentMethod = (method: 'cash' | 'gcash') => {
        setForm((prev) => ({
            ...prev,
            payment_method: method,
            cash_amount: method === 'gcash' ? '' : prev.cash_amount,
            reference_number: method === 'gcash' ? prev.reference_number : '',
        }));
        setErrors((prev) => ({ ...prev, payment_method: '', cash_amount: '', reference_number: '' }));
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();

        const pickupProblem = !delivery ? pickupScheduleProblem(form.preferred_delivery_at, form.start_date, form.end_date) : '';
        if (pickupProblem) {
            setErrors((prev) => ({ ...prev, preferred_delivery_at: pickupProblem }));
            setSubmitError('Some details need your attention below. Please review and try again.');
            return;
        }
        if (delivery && form.address_source === 'other') {
            const street = addressPartError(form.street, 'street');
            const house = addressPartError(form.house_number, 'house');
            if (street || house) {
                setErrors((prev) => ({ ...prev, street, house_no: house }));
                setSubmitError('Some details need your attention below. Please review and try again.');
                return;
            }
        }
        if (group && !tank) {
            setErrors((prev) => ({ ...prev, tank_size: 'Choose a size.' }));
            setSubmitError('Some details need your attention below. Please review and try again.');
            return;
        }
        if (notEnoughStock) {
            setErrors((prev) => ({ ...prev, quantity: `Only ${available} of this tank are available.` }));
            setSubmitError('There is not enough stock for the quantity you selected.');
            return;
        }
        if (!editing && !form.terms_accepted) {
            setErrors((prev) => ({ ...prev, terms_accepted: 'Please acknowledge the safety guidelines and rental terms.' }));
            return;
        }
        if (!editing && !form.payment_method) {
            setErrors((prev) => ({ ...prev, payment_method: 'Choose how you will pay: Cash or GCash.' }));
            setSubmitError('Some details need your attention below. Please review and try again.');
            return;
        }
        if (depositOutOfRange && plan) {
            setErrors((prev) => ({ ...prev, deposit_amount: `The deposit must be between ${peso(plan.minimum)} and ${peso(plan.maximum)}.` }));
            setSubmitError('Some details need your attention below. Please review and try again.');
            return;
        }
        if (!editing && form.payment_method === 'gcash' && !form.reference_number) {
            setErrors((prev) => ({ ...prev, reference_number: 'Upload a GCash receipt screenshot showing the reference number before submitting.' }));
            setSubmitError('Your GCash payment cannot be processed without a reference number.');
            return;
        }

        const data: Record<string, string | number | boolean | null | File> = {
            tank_type: form.tank_type,
            tank_fill: tank?.fills?.length ? form.tank_fill : null,
            quantity,
            start_date: form.start_date,
            end_date: form.end_date,
            fulfillment_method: form.fulfillment_method,
            recipient_name: form.recipient_name,
            contact_number: form.contact_number,
            alternate_contact_number: form.alternate_contact_number || null,
            // "Please specify" is optional: left blank, the purpose is just Others.
            purpose: form.purpose === 'Others' ? form.purpose_other.trim() || 'Others' : form.purpose,
        };
        if (delivery) {
            data.address_source = form.address_source;
            if (form.address_source === 'other') {
                data.address = [form.house_number, form.street, form.barangay, 'General Tinio, Nueva Ecija'].filter(Boolean).join(', ');
                // Sets the delivery fee; kept as the default address only when asked.
                data.barangay = form.barangay;
                // Each part goes too, so the server checks it (and saves it when asked).
                Object.assign(data, { street: form.street, house_no: form.house_number || null });
                if (form.save_address) data.save_address = true;
            }
            data.landmark = form.landmark || null;
            data.preferred_delivery_at = form.preferred_delivery_at || null;
        } else {
            // Store Pickup: when they will come for the tank.
            data.preferred_delivery_at = form.preferred_delivery_at || null;
        }
        if (!editing) {
            Object.assign(data, {
                terms_accepted: form.terms_accepted,
                payment_type: form.payment_type,
                payment_method: form.payment_method,
                amount_paid: amountPaid,
            });
            if (byDeposit) data.deposit_amount = depositAmount;
            // Cash on Delivery: paid to the rider (or at the counter), nothing typed in advance.
            if (form.payment_method !== 'cash') {
                data.reference_number = form.reference_number;
                if (receiptFile) data.payment_receipt = receiptFile;
            }
        }

        const options = {
            onError: (errs: Record<string, string>) => {
                setErrors(errs);
                setSubmitError('Some details need your attention below. Please review and try again.');
            },
            onSuccess: () => onSubmitted?.(),
            onFinish: () => setProcessing(false),
        };
        setSubmitError('');
        setProcessing(true);
        if (request) router.put(`/user/rentals/${request.id}`, data, options);
        else router.post('/user/rentals', data, { ...options, forceFormData: data.payment_receipt instanceof File });
    };

    const alreadyPaid = Number(request?.amount_paid ?? 0);

    return (
        <>
            <form onSubmit={handleSubmit} className="space-y-3 rounded-xl bg-white p-3 shadow-sm sm:p-4 dark:bg-gray-800">
                {/* 1. Select Tank: the "Select Tank" design (claude.ai artifact). A phone lists each
                        tank as a row (picture, name, deposit and refill); wider screens show a grid of
                        cards with the stock and the tick over the picture. */}
                <Section
                    n={1}
                    title="Select Tank"
                    hint="Deposit is refundable when the cylinder is returned. Content is the gas/refill inside the tank, charged per cylinder."
                >
                    {groups.length > 3 && (
                        <label className="hidden h-11 items-center gap-2 rounded-xl border border-gray-200 bg-white px-3.5 text-gray-500 sm:flex sm:max-w-xs dark:border-gray-700 dark:bg-gray-900 dark:text-gray-400">
                            <Search className="h-4 w-4 flex-none" aria-hidden="true" />
                            <span className="sr-only">Search tanks</span>
                            <input
                                type="search"
                                value={tankSearch}
                                onChange={(e) => setTankSearch(e.target.value)}
                                placeholder="Search tanks"
                                className="w-full min-w-0 border-0 bg-transparent text-sm text-gray-900 outline-none placeholder:text-gray-400 dark:text-gray-100"
                            />
                        </label>
                    )}
                    <div
                        className="grid grid-cols-1 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(240px,1fr))]"
                        role="radiogroup"
                        aria-label="Tank type"
                    >
                        {visibleGroups.map((g) => {
                            // Argon Small and Argon Big: one card, its sizes listed with their prices.
                            const t = g.variants[0];
                            const many = g.variants.length > 1;
                            const selected = form.tank_group === g.name;
                            const tick = (
                                <span
                                    className={`flex h-[22px] w-[22px] flex-none items-center justify-center rounded-full border-2 sm:h-6 sm:w-6 ${
                                        selected
                                            ? 'border-blue-600 bg-blue-600 dark:border-blue-500 dark:bg-blue-500'
                                            : 'border-gray-300 bg-white/80 dark:border-gray-600 dark:bg-gray-900/60'
                                    }`}
                                    aria-hidden="true"
                                >
                                    {selected && (
                                        <svg
                                            width="12"
                                            height="12"
                                            viewBox="0 0 24 24"
                                            fill="none"
                                            stroke="#FFFFFF"
                                            strokeWidth="3.5"
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                        >
                                            <path d="M5 12l5 5L20 7" />
                                        </svg>
                                    )}
                                </span>
                            );
                            const stock = (
                                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-[#7EE2B8]">
                                    <span className="h-2 w-2 rounded-full bg-emerald-500 dark:bg-[#3DD68C]" aria-hidden="true" />
                                    {g.quantity} available
                                </span>
                            );

                            return (
                                <button
                                    type="button"
                                    key={g.name}
                                    role="radio"
                                    aria-checked={selected}
                                    onClick={() => chooseTank(g.name)}
                                    className={`flex gap-3 rounded-xl border-2 bg-white p-3 text-left transition-all sm:flex-col dark:bg-gray-800 ${
                                        selected
                                            ? 'border-blue-600 shadow-[0_0_0_4px_rgba(29,91,240,0.15)] dark:border-blue-500 dark:shadow-[0_0_0_4px_rgba(59,91,255,0.18)]'
                                            : 'border-gray-200 hover:border-gray-300 dark:border-gray-700 dark:hover:border-gray-600'
                                    }`}
                                >
                                    {/* Compact picture tiles keep the tank choices easy to scan. */}
                                    <span className="relative flex w-[72px] flex-none items-end justify-center overflow-hidden rounded-xl bg-gray-100 pt-2 sm:h-[120px] sm:w-full sm:pt-0 dark:bg-[#1C2D72]">
                                        <span className="flex h-24 w-full items-end justify-center sm:h-[110px]">
                                            <TankPicture src={g.image} />
                                        </span>
                                        <span className="absolute top-2.5 left-2.5 hidden rounded-full bg-white/90 px-2.5 py-1 sm:inline-flex dark:bg-[#0B1440]">
                                            {stock}
                                        </span>
                                        <span className="absolute top-2.5 right-2.5 hidden sm:inline-flex">{tick}</span>
                                    </span>

                                    <span className="flex min-w-0 flex-1 flex-col gap-2 sm:gap-1.5">
                                        <span className="flex items-start justify-between gap-2">
                                            <span className="text-[17px] font-bold text-gray-900 dark:text-gray-100">{g.name}</span>
                                            <span className="sm:hidden">{tick}</span>
                                        </span>

                                        {many ? (
                                            // One line per size: its deposit and refill.
                                            <span className="flex flex-col gap-1.5 text-sm">
                                                {g.variants.map((v) => (
                                                    <span
                                                        key={v.type}
                                                        className="flex justify-between gap-2 rounded-[10px] bg-gray-50 px-2.5 py-1.5 dark:bg-[#0B1440]"
                                                    >
                                                        <span className="font-semibold text-gray-700 dark:text-gray-200">{v.size ?? v.type}</span>
                                                        <span className="text-gray-900 tabular-nums dark:text-gray-100">
                                                            {v.deposit != null ? (
                                                                <>
                                                                    <span className="text-gray-500 dark:text-[#9DB2FF]">Deposit </span>
                                                                    <span className="font-bold">{pesoShort(v.deposit)}</span>
                                                                    <span className="text-gray-500 dark:text-[#9DB2FF]"> · Refill </span>
                                                                    <span className="font-bold">{pesoShort(v.price)}</span>
                                                                </>
                                                            ) : (
                                                                <span className="font-bold">
                                                                    {peso(v.price)} / {pricing.rate_basis_days} days
                                                                </span>
                                                            )}
                                                        </span>
                                                    </span>
                                                ))}
                                            </span>
                                        ) : t.deposit != null ? (
                                            <>
                                                {/* Phone: two little boxes. */}
                                                <span className="grid grid-cols-2 gap-2 sm:hidden">
                                                    <span className="min-w-0 rounded-[10px] bg-gray-50 px-2.5 py-2 dark:bg-[#0B1440]">
                                                        <span className="block text-[11px] font-medium text-gray-500 dark:text-[#9DB2FF]">
                                                            Deposit
                                                        </span>
                                                        <span className="block truncate text-[15px] font-bold text-gray-900 tabular-nums dark:text-gray-100">
                                                            {pesoShort(t.deposit)}
                                                        </span>
                                                    </span>
                                                    <span className="min-w-0 rounded-[10px] bg-gray-50 px-2.5 py-2 dark:bg-[#0B1440]">
                                                        <span className="block text-[11px] font-medium text-gray-500 dark:text-[#9DB2FF]">
                                                            Refill
                                                        </span>
                                                        <span className="block truncate text-[15px] font-bold text-gray-900 tabular-nums dark:text-gray-100">
                                                            {pesoShort(t.price)}
                                                        </span>
                                                    </span>
                                                </span>
                                                {/* Wider: label and price rows. */}
                                                <span className="hidden flex-col gap-1.5 text-sm sm:flex">
                                                    <span className="flex justify-between gap-2">
                                                        <span className="text-gray-500 dark:text-[#9DB2FF]">Deposit</span>
                                                        <span className="font-bold text-gray-900 tabular-nums dark:text-gray-100">
                                                            {peso(t.deposit)}
                                                        </span>
                                                    </span>
                                                    <span className="flex justify-between gap-2">
                                                        <span className="text-gray-500 dark:text-[#9DB2FF]">Content / Refill</span>
                                                        <span className="font-bold text-gray-900 tabular-nums dark:text-gray-100">
                                                            {peso(t.price)}
                                                        </span>
                                                    </span>
                                                </span>
                                            </>
                                        ) : (
                                            <span className="flex justify-between gap-2 rounded-[10px] bg-gray-50 px-2.5 py-2 text-sm sm:bg-transparent sm:p-0 dark:bg-[#0B1440] sm:dark:bg-transparent">
                                                <span className="text-gray-500 dark:text-[#9DB2FF]">Rate</span>
                                                <span className="font-bold text-gray-900 tabular-nums dark:text-gray-100">
                                                    {peso(t.price)} / {pricing.rate_basis_days} days
                                                </span>
                                            </span>
                                        )}

                                        <span className="sm:hidden">{stock}</span>
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                    {groups.length > 0 && visibleGroups.length === 0 && (
                        <p className="text-sm text-gray-500 dark:text-gray-400">No tank matches "{tankSearch}".</p>
                    )}
                    {tankTypes.length === 0 && <p className="text-sm text-gray-500">No tanks are available right now.</p>}
                    <FieldError message={errors.tank_type} />

                    {group && (
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                            {hasSizes && (
                                <div>
                                    <Label htmlFor="tank_size">Tank Size *</Label>
                                    {/* Each size is its own tank type, with its own price and stock. */}
                                    <select
                                        id="tank_size"
                                        value={form.tank_type}
                                        onChange={(e) => chooseSize(e.target.value)}
                                        className={input(errors.tank_size)}
                                        required
                                    >
                                        <option value="">Select size</option>
                                        {group.variants.map((v) => (
                                            <option key={v.type} value={v.type}>
                                                {v.size ?? v.type} ·{' '}
                                                {v.deposit != null ? `Refill ${peso(v.price)}` : `${peso(v.price)} / ${pricing.rate_basis_days} days`}{' '}
                                                · {v.quantity} available
                                            </option>
                                        ))}
                                    </select>
                                    <FieldError message={errors.tank_size} />
                                </div>
                            )}
                            {(hasSizes || (tank?.fills?.length ?? 0) > 0) && (
                                <div>
                                    <Label htmlFor="tank_fill">Fill Amount *</Label>
                                    {/* Up to the size's own capacity: a Small only 10,000 L; a Standard also offers the Small's amount. */}
                                    <select
                                        id="tank_fill"
                                        value={form.tank_fill}
                                        onChange={(e) => set('tank_fill', e.target.value)}
                                        className={input(errors.tank_fill)}
                                        disabled={!tank?.fills?.length}
                                        required={(tank?.fills?.length ?? 0) > 0}
                                    >
                                        <option value="">
                                            {tank ? (tank.fills?.length ? 'Select fill amount' : 'Not needed for this tank') : 'Choose a size first'}
                                        </option>
                                        {tank?.fills?.map((l) => (
                                            <option key={l} value={String(l)}>
                                                {litres(l)}
                                                {l === Math.max(...(tank.fills ?? [])) ? ' (full)' : ''}
                                            </option>
                                        ))}
                                    </select>
                                    <FieldError message={errors.tank_fill} />
                                </div>
                            )}
                            <div>
                                <Label htmlFor="quantity">Quantity *</Label>
                                <input
                                    id="quantity"
                                    type="number"
                                    min={1}
                                    max={available}
                                    step={1}
                                    value={form.quantity}
                                    onChange={(e) => set('quantity', e.target.value)}
                                    className={input(errors.quantity)}
                                    required
                                />
                                {notEnoughStock ? (
                                    <div className="mt-2 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 dark:border-red-900 dark:bg-red-900/25">
                                        <AlertTriangle className="mt-0.5 h-4 w-4 flex-none text-red-600 dark:text-red-400" />
                                        <p className="text-xs text-red-700 dark:text-red-300">
                                            <span className="font-semibold">Not enough stock.</span> You asked for {quantity}, but only {available}{' '}
                                            {available === 1 ? 'tank is' : 'tanks are'} available.
                                        </p>
                                    </div>
                                ) : (
                                    <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                                        {tank ? `${available} available in stock` : 'Choose a size to see the stock'}
                                    </p>
                                )}
                                <FieldError message={errors.quantity} />
                            </div>
                        </div>
                    )}
                </Section>

                {/* 2. Rental Period */}
                <Section
                    n={2}
                    title="Rental Period"
                    hint={`The rate covers ${pricing.rate_basis_days} days; each started ${pricing.rate_basis_days} days is charged as one period.`}
                >
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div>
                            <Label htmlFor="start_date">Start Date *</Label>
                            <input
                                id="start_date"
                                type="date"
                                min={today}
                                value={form.start_date}
                                onChange={(e) => changeStart(e.target.value)}
                                className={input(errors.start_date)}
                                required
                            />
                            <FieldError message={errors.start_date} />
                        </div>
                        <div>
                            <Label htmlFor="end_date">Expected Return Date *</Label>
                            <input
                                id="end_date"
                                type="date"
                                min={form.start_date ? addDays(form.start_date, 1) : today}
                                value={form.end_date}
                                onChange={(e) => set('end_date', e.target.value)}
                                className={input(errors.end_date)}
                                required
                            />
                            <FieldError message={errors.end_date} />
                        </div>
                        <div>
                            <Label>Duration</Label>
                            <div className="rounded-lg bg-gray-100 px-3 py-2.5 font-medium text-gray-800 dark:bg-gray-900 dark:text-gray-200">
                                {datesOk ? `${quote.days} ${quote.days === 1 ? 'day' : 'days'}` : '—'}
                                {!fixedDeposit && datesOk && quote.blocks > 1 && (
                                    <span className="ml-1 text-xs font-normal text-gray-500">({quote.blocks} rate periods)</span>
                                )}
                            </div>
                            {!datesOk && form.end_date && <p className="mt-1 text-xs text-red-600">The return date must be after the start date.</p>}
                        </div>
                    </div>
                </Section>

                {/* 3. Fulfillment Method */}
                <Section n={3} title="Fulfillment Method">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Fulfillment Method">
                        {(
                            [
                                ['delivery', 'Delivery', 'We deliver the tank to your address.'],
                                ['pickup', 'Store Pickup', 'Pick it up at our store; no delivery fee.'],
                            ] as const
                        ).map(([value, label, help]) => (
                            <label
                                key={value}
                                className={`flex cursor-pointer items-start gap-3 rounded-lg border-2 p-3 ${
                                    form.fulfillment_method === value
                                        ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20'
                                        : 'border-gray-200 dark:border-gray-700'
                                }`}
                            >
                                <input
                                    type="radio"
                                    name="fulfillment_method"
                                    value={value}
                                    checked={form.fulfillment_method === value}
                                    onChange={() => set('fulfillment_method', value)}
                                    className="mt-1"
                                />
                                <span>
                                    <span className="block text-sm font-medium text-gray-800 dark:text-gray-100">{label}</span>
                                    <span className="block text-xs text-gray-500 dark:text-gray-400">{help}</span>
                                </span>
                            </label>
                        ))}
                    </div>
                    <FieldError message={errors.fulfillment_method} />
                </Section>

                {/* 4. Recipient & Contact */}
                <Section n={4} title="Recipient & Contact">
                    <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
                        <input type="checkbox" checked={form.recipient_different} onChange={(e) => toggleRecipient(e.target.checked)} />
                        Recipient is different from account holder
                    </label>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                            <Label htmlFor="recipient_name">Recipient Name *</Label>
                            <div className="relative">
                                <User className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-gray-400 dark:text-gray-500" />
                                <input
                                    id="recipient_name"
                                    type="text"
                                    value={form.recipient_name}
                                    onChange={(e) => set('recipient_name', nameOnly(e.target.value))}
                                    readOnly={!form.recipient_different}
                                    className={`${input(errors.recipient_name)} pl-10 ${!form.recipient_different ? 'bg-gray-100 dark:bg-gray-800' : ''}`}
                                    placeholder="Full name of the person receiving the tank"
                                    required
                                />
                            </div>
                            <FieldError message={errors.recipient_name} />
                        </div>
                        <div>
                            <Label htmlFor="contact_number">Contact Number *</Label>
                            {!form.recipient_different && profilePhoneOk ? (
                                <div className="relative">
                                    <Phone className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-gray-400 dark:text-gray-500" />
                                    <input
                                        id="contact_number"
                                        type="text"
                                        value={form.contact_number}
                                        readOnly
                                        className={`${input(errors.contact_number)} bg-gray-100 pl-10 dark:bg-gray-800`}
                                    />
                                </div>
                            ) : (
                                <PhoneInput
                                    id="contact_number"
                                    value={form.contact_number}
                                    onChange={(v) => set('contact_number', v)}
                                    error={errors.contact_number}
                                    required
                                />
                            )}
                            <FieldError message={errors.contact_number} />
                            {!form.recipient_different && !profilePhoneOk && (
                                <p className="mt-1 text-xs text-gray-500">Your profile has no mobile number yet; enter one here.</p>
                            )}
                        </div>
                    </div>
                    {!form.recipient_different && <p className="text-xs text-gray-500 dark:text-gray-400">Filled in from your profile.</p>}

                    <div className="sm:w-1/2">
                        <Label htmlFor="alternate_contact_number">Alternate Contact Number (optional)</Label>
                        <PhoneInput
                            id="alternate_contact_number"
                            value={form.alternate_contact_number}
                            onChange={(v) => set('alternate_contact_number', v)}
                            error={errors.alternate_contact_number}
                        />
                        <FieldError message={errors.alternate_contact_number} />
                    </div>
                </Section>

                {/* 5. Delivery Address — only for Delivery */}
                {delivery && (
                    <Section n={5} title="Delivery Address">
                        <div className="space-y-2" role="radiogroup" aria-label="Delivery address">
                            <label
                                className={`flex items-start gap-3 text-sm ${profile.saved_address ? 'cursor-pointer' : 'cursor-not-allowed opacity-50'}`}
                            >
                                <input
                                    type="radio"
                                    name="address_source"
                                    checked={form.address_source === 'saved'}
                                    disabled={!profile.saved_address}
                                    onChange={() => set('address_source', 'saved')}
                                    className="mt-1"
                                />
                                <span>
                                    <span className="block font-medium text-gray-800 dark:text-gray-100">Use Saved Address</span>
                                    <span className="flex items-center gap-1 text-gray-600 dark:text-gray-400">
                                        <MapPin className="h-3.5 w-3.5" />
                                        {profile.saved_address ?? 'No saved address on your profile yet'}
                                    </span>
                                </span>
                            </label>
                            {currentAddress && currentAddress !== profile.saved_address && (
                                <label className="flex cursor-pointer items-start gap-3 text-sm">
                                    <input
                                        type="radio"
                                        name="address_source"
                                        checked={form.address_source === 'current'}
                                        onChange={() => set('address_source', 'current')}
                                        className="mt-1"
                                    />
                                    <span>
                                        <span className="block font-medium text-gray-800 dark:text-gray-100">Keep This Request's Address</span>
                                        <span className="flex items-center gap-1 text-gray-600 dark:text-gray-400">
                                            <MapPin className="h-3.5 w-3.5" />
                                            {currentAddress}
                                        </span>
                                    </span>
                                </label>
                            )}
                            <label className="flex cursor-pointer items-center gap-3 text-sm">
                                <input
                                    type="radio"
                                    name="address_source"
                                    checked={form.address_source === 'other'}
                                    onChange={() => set('address_source', 'other')}
                                />
                                <span className="font-medium text-gray-800 dark:text-gray-100">Use Another Address</span>
                            </label>
                            <FieldError message={errors.address_source} />
                        </div>

                        {form.address_source === 'other' && (
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <div>
                                    <Label htmlFor="barangay">Barangay *</Label>
                                    <select
                                        id="barangay"
                                        value={form.barangay}
                                        onChange={(e) => set('barangay', e.target.value)}
                                        className={input(errors.address)}
                                        required
                                    >
                                        <option value="">Select Barangay</option>
                                        {BARANGAYS.map((b) => (
                                            <option key={b} value={b}>
                                                {b}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <Label htmlFor="municipality">Municipality</Label>
                                    <input
                                        id="municipality"
                                        type="text"
                                        value="General Tinio, Nueva Ecija"
                                        readOnly
                                        className={`${input()} bg-gray-100 dark:bg-gray-800`}
                                    />
                                </div>
                                <div>
                                    <Label htmlFor="street">Street *</Label>
                                    <input
                                        id="street"
                                        type="text"
                                        value={form.street}
                                        onChange={(e) => set('street', e.target.value)}
                                        onBlur={() => setErrors((prev) => ({ ...prev, street: addressPartError(form.street, 'street') }))}
                                        className={input(errors.street || errors.address)}
                                        placeholder="e.g., Rizal Street"
                                        required
                                    />
                                    <FieldError message={errors.street} />
                                </div>
                                <div>
                                    <Label htmlFor="house_number">House No. / Block / Lot (optional)</Label>
                                    <input
                                        id="house_number"
                                        type="text"
                                        value={form.house_number}
                                        onChange={(e) => {
                                            set('house_number', e.target.value);
                                            setErrors((prev) => ({ ...prev, house_no: '' }));
                                        }}
                                        onBlur={() => setErrors((prev) => ({ ...prev, house_no: addressPartError(form.house_number, 'house') }))}
                                        className={input(errors.house_no || errors.address)}
                                        placeholder="e.g., Block 1 Lot 23"
                                    />
                                    <FieldError message={errors.house_no} />
                                </div>
                                <div className="sm:col-span-2">
                                    <FieldError message={errors.address} />
                                </div>
                                {!editing && (
                                    <label className="flex cursor-pointer items-center gap-2 text-sm text-gray-700 sm:col-span-2 dark:text-gray-300">
                                        <input type="checkbox" checked={form.save_address} onChange={(e) => set('save_address', e.target.checked)} />
                                        {profile.saved_address
                                            ? 'Replace my saved address with this one'
                                            : 'Save as my default address for next orders'}
                                    </label>
                                )}
                            </div>
                        )}

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div>
                                <Label htmlFor="landmark">Landmark (optional)</Label>
                                <input
                                    id="landmark"
                                    type="text"
                                    value={form.landmark}
                                    onChange={(e) => set('landmark', e.target.value)}
                                    className={input(errors.landmark)}
                                    placeholder="e.g., beside the church"
                                />
                                <FieldError message={errors.landmark} />
                            </div>
                            <div>
                                <Label htmlFor="preferred_delivery_at">Preferred Delivery Date / Time (optional)</Label>
                                <input
                                    id="preferred_delivery_at"
                                    type="datetime-local"
                                    min={`${form.start_date || today}T00:00`}
                                    value={form.preferred_delivery_at}
                                    onChange={(e) => set('preferred_delivery_at', e.target.value)}
                                    className={input(errors.preferred_delivery_at)}
                                />
                                <FieldError message={errors.preferred_delivery_at} />
                            </div>
                        </div>
                    </Section>
                )}

                {/* 5. Pickup Schedule — Store Pickup takes the address's place */}
                {!delivery && (
                    <Section n={5} title="Pickup Schedule" hint="When you will come to our store for the tank.">
                        <div className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2.5 text-sm text-blue-900 dark:border-blue-800 dark:bg-blue-900/20 dark:text-blue-200">
                            <MapPin className="mt-0.5 h-4 w-4 flex-none" />
                            <p>
                                <span className="font-semibold">MV Oxygen Trading store</span>, General Tinio, Nueva Ecija
                                <span className="block text-xs">Open Monday to Saturday, 8:00 AM to 5:00 PM. Bring a valid ID.</span>
                            </p>
                        </div>
                        <div className="sm:w-1/2">
                            <Label htmlFor="pickup_at">Pickup Date / Time *</Label>
                            <input
                                id="pickup_at"
                                type="datetime-local"
                                min={`${form.start_date || today}T08:00`}
                                max={form.end_date ? `${form.end_date}T17:00` : undefined}
                                value={form.preferred_delivery_at}
                                onChange={(e) => set('preferred_delivery_at', e.target.value)}
                                className={input(errors.preferred_delivery_at)}
                                required
                            />
                            <FieldError message={errors.preferred_delivery_at} />
                        </div>
                    </Section>
                )}

                {/* 6. Purpose */}
                <Section n={6} title="Purpose">
                    <div>
                        <Label htmlFor="purpose">Purpose *</Label>
                        <select
                            id="purpose"
                            value={form.purpose}
                            onChange={(e) => set('purpose', e.target.value)}
                            className={input(errors.purpose)}
                            required
                        >
                            <option value="">Select Purpose</option>
                            {PURPOSES.map((p) => (
                                <option key={p} value={p}>
                                    {p}
                                </option>
                            ))}
                        </select>
                        <FieldError message={errors.purpose} />
                    </div>
                    {form.purpose === 'Others' && (
                        <div>
                            <Label htmlFor="purpose_other">Please Specify (optional)</Label>
                            <textarea
                                id="purpose_other"
                                rows={3}
                                value={form.purpose_other}
                                onChange={(e) => set('purpose_other', e.target.value)}
                                className={input()}
                                placeholder="e.g., backup oxygen for a home patient"
                            />
                        </div>
                    )}
                </Section>

                {/* 7. Payment */}
                {tank && !editing && (
                    <Section n={7} title="Payment">
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div>
                                <Label>Payment Type *</Label>
                                <div className="space-y-2 text-sm">
                                    <label className="flex items-center gap-2">
                                        <input
                                            type="radio"
                                            name="payment_type"
                                            checked={form.payment_type === 'full'}
                                            onChange={() => changePaymentType('full')}
                                        />
                                        Full Payment
                                    </label>
                                    {plan && (
                                        <label className="flex items-center gap-2">
                                            <input
                                                type="radio"
                                                name="payment_type"
                                                checked={form.payment_type === 'deposit'}
                                                onChange={() => changePaymentType('deposit')}
                                            />
                                            Deposit
                                        </label>
                                    )}
                                </div>
                                <FieldError message={errors.payment_type} />
                            </div>
                            <div>
                                <Label>Payment Method *</Label>
                                <div className="space-y-2 text-sm">
                                    <label className="flex items-center gap-2">
                                        <input
                                            type="radio"
                                            name="payment_method"
                                            checked={form.payment_method === 'cash'}
                                            onChange={() => changePaymentMethod('cash')}
                                        />
                                        {delivery ? 'Cash on Delivery' : 'Cash on Pickup'}
                                    </label>
                                    <label className="flex items-center gap-2">
                                        <input
                                            type="radio"
                                            name="payment_method"
                                            checked={form.payment_method === 'gcash'}
                                            onChange={() => changePaymentMethod('gcash')}
                                        />
                                        GCash
                                    </label>
                                </div>
                                <FieldError message={errors.payment_method} />
                            </div>
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            {byDeposit && plan && (
                                <div>
                                    <Label htmlFor="deposit_amount">Deposit Amount (₱) *</Label>
                                    <input
                                        id="deposit_amount"
                                        type="number"
                                        step="1"
                                        min={fixedDeposit ? undefined : plan.minimum}
                                        max={fixedDeposit ? undefined : plan.maximum}
                                        value={fixedDeposit ? depositAmount : form.deposit_amount}
                                        readOnly={fixedDeposit}
                                        onChange={(e) => set('deposit_amount', e.target.value)}
                                        className={input(errors.deposit_amount)}
                                        required
                                    />
                                    <FieldError message={errors.deposit_amount} />
                                    <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                                        {fixedDeposit
                                            ? `${peso(tank.deposit!)} × ${Math.max(quantity, 1)} ${quantity === 1 ? 'cylinder' : 'cylinders'}. Calculated automatically from the selected tank type. `
                                            : `Between ${peso(plan.minimum)} and ${peso(plan.maximum)} for the whole request. `}
                                        {peso(plan.deduction)} is taken from it every {plan.every_days} days the tank is out; the rest is refunded
                                        when you return it.
                                    </p>
                                </div>
                            )}
                            <div>
                                <Label htmlFor="amount_paid">Amount to Pay (₱)</Label>
                                <output
                                    id="amount_paid"
                                    aria-describedby="amount_paid_help"
                                    className={`block rounded-lg border bg-blue-50 px-3 py-2.5 text-2xl font-bold text-blue-700 tabular-nums dark:bg-blue-900/20 dark:text-blue-300 ${errors.amount_paid ? 'border-red-500' : 'border-blue-200 dark:border-blue-800'}`}
                                >
                                    {peso(amountPaid)}
                                </output>
                                <FieldError message={errors.amount_paid} />
                                <p id="amount_paid_help" className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                                    {byDeposit
                                        ? `${quote.deliveryFee > 0 ? 'Your deposit plus the delivery fee' : 'Your deposit'}${quote.upfrontVat > 0 ? ' and its VAT' : ''}.`
                                        : `Content, deposit${quote.deliveryFee > 0 ? ', delivery fee' : ''}${quote.vat > 0 ? ' and VAT' : ''}: the estimated total, paid in full.`}
                                </p>
                                {form.payment_method === 'cash' && (
                                    <p className="mt-2 rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-600 dark:bg-gray-900/40 dark:text-gray-300">
                                        {delivery
                                            ? `Pay ${peso(amountPaid)} in cash to the rider when the tank is delivered.`
                                            : `Pay ${peso(amountPaid)} in cash at the counter when you pick up the tank.`}
                                    </p>
                                )}
                            </div>
                        </div>

                        {form.payment_method === 'gcash' && (
                            <GcashPaymentField
                                amount={amountPaid}
                                value={form.reference_number}
                                onChange={(ref) => set('reference_number', ref)}
                                onReceiptFile={setReceiptFile}
                                error={errors.reference_number || errors.payment_receipt}
                            />
                        )}
                    </Section>
                )}

                {/* 8. Estimated Charges: the final amount after choosing payment. */}
                <Section n={editing ? 7 : 8} title="Estimated Charges">
                    {byDeposit ? (
                        <dl className="space-y-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm dark:border-blue-800 dark:bg-blue-900/20">
                            <div className="flex justify-between gap-3">
                                <dt className="text-gray-700 dark:text-gray-300">
                                    {fixedDeposit ? 'Tank Deposit' : 'Deposit'} <span className="text-xs text-gray-500">(refundable)</span>
                                    {fixedDeposit && tank && (
                                        <span className="block text-xs text-gray-500 dark:text-gray-400">
                                            {peso(tank.deposit!)} × {Math.max(quantity, 1)} {quantity === 1 ? 'cylinder' : 'cylinders'}
                                        </span>
                                    )}
                                </dt>
                                <dd className="shrink-0 font-semibold text-gray-800 dark:text-gray-100">{peso(quote.deposit)}</dd>
                            </div>
                            <div className="flex justify-between gap-3">
                                <dt className="text-gray-700 dark:text-gray-300">
                                    Delivery Fee
                                    <span className="block text-xs text-gray-500 dark:text-gray-400">
                                        {!delivery
                                            ? 'None for Store Pickup'
                                            : feeBarangay && pricing.delivery_fees?.[feeBarangay] !== undefined
                                              ? `Delivery to ${feeBarangay}`
                                              : `${Math.round(pricing.delivery_fee_rate * 100)}% of the rental rate for the period`}
                                        {delivery &&
                                            ` · Minimum ${peso(pricing.delivery_fee_minimum)}, maximum ${peso(pricing.delivery_fee_maximum)}`}
                                    </span>
                                </dt>
                                <dd className="shrink-0 font-semibold text-gray-800 dark:text-gray-100">{peso(quote.deliveryFee)}</dd>
                            </div>
                            {pricing.vat && pricing.vat.rate > 0 && quote.upfrontVat > 0 && (
                                <div className="flex justify-between gap-3">
                                    <dt className="text-gray-700 dark:text-gray-300">
                                        VAT ({Math.round(pricing.vat.rate * 100)}%)
                                        <span className="block text-xs text-gray-500 dark:text-gray-400">
                                            {pricing.vat.on_deposit
                                                ? `On the deposit${quote.deliveryFee > 0 ? ' and delivery fee' : ''}`
                                                : 'On the delivery fee'}
                                        </span>
                                    </dt>
                                    <dd className="shrink-0 font-semibold text-gray-800 dark:text-gray-100">{peso(quote.upfrontVat)}</dd>
                                </div>
                            )}
                            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-blue-300 pt-2 dark:border-blue-800">
                                <dt className="font-semibold text-gray-800 dark:text-gray-100">Amount to Pay Now</dt>
                                <dd className="text-2xl font-bold text-blue-700 tabular-nums dark:text-blue-300" aria-live="polite">
                                    {peso(amountPaid)}
                                </dd>
                            </div>
                            <div className="flex justify-between gap-2 text-sm">
                                <dt className="text-gray-700 dark:text-gray-300">Remaining Balance</dt>
                                <dd className="shrink-0 font-semibold text-emerald-700 dark:text-emerald-400">₱0.00</dd>
                            </div>
                            <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:bg-emerald-900/20 dark:text-emerald-300">
                                Paid in full — the deposit covers this rental.
                                {plan && ` ${peso(plan.deduction)} is taken from it every ${plan.every_days} days the tank is out, and the rest is refunded when you return it.`}
                            </p>
                        </dl>
                    ) : (
                        <dl className="space-y-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm dark:border-blue-800 dark:bg-blue-900/20">
                            <div className="flex justify-between gap-3">
                                <dt className="text-gray-700 dark:text-gray-300">
                                    {fixedDeposit ? 'Content Charge' : 'Rental Charge'}
                                    {tank && datesOk && (
                                        <span className="block text-xs text-gray-500 dark:text-gray-400">
                                            {peso(tank.price)} × {Math.max(quantity, 1)} {quantity === 1 ? 'tank' : 'tanks'}
                                            {!fixedDeposit && (
                                                <>
                                                    {' '}
                                                    × {quote.blocks} {quote.blocks === 1 ? 'period' : 'periods'} of {pricing.rate_basis_days} days
                                                </>
                                            )}
                                        </span>
                                    )}
                                </dt>
                                <dd className="shrink-0 font-semibold text-gray-800 dark:text-gray-100">{peso(quote.rental)}</dd>
                            </div>
                            {quote.deposit > 0 && (
                                <div className="flex justify-between gap-3">
                                    <dt className="text-gray-700 dark:text-gray-300">
                                        {fixedDeposit ? 'Tank Deposit' : byDeposit ? 'Deposit' : 'Security Deposit'}{' '}
                                        <span className="text-xs text-gray-500">(refundable)</span>
                                        <span className="block text-xs text-gray-500 dark:text-gray-400">
                                            {byDeposit && plan
                                                ? `For the cylinder: ${peso(plan.deduction)} is taken from it every ${plan.every_days} days the tank is out, and the rest is refunded when you return it.`
                                                : fixedDeposit
                                                  ? 'For the cylinder; returned when the tank comes back in good condition.'
                                                  : 'Returned when the tank comes back in good condition.'}
                                        </span>
                                    </dt>
                                    <dd className="shrink-0 font-semibold text-gray-800 dark:text-gray-100">{peso(quote.deposit)}</dd>
                                </div>
                            )}
                            <div className="flex justify-between gap-3">
                                <dt className="text-gray-700 dark:text-gray-300">
                                    Delivery Fee
                                    <span className="block text-xs text-gray-500 dark:text-gray-400">
                                        {!delivery
                                            ? 'None for Store Pickup'
                                            : feeBarangay && pricing.delivery_fees?.[feeBarangay] !== undefined
                                              ? `Delivery to ${feeBarangay}`
                                              : `${Math.round(pricing.delivery_fee_rate * 100)}% of the rental rate for the period`}
                                        {delivery &&
                                            ` · Minimum ${peso(pricing.delivery_fee_minimum)}, maximum ${peso(pricing.delivery_fee_maximum)}`}
                                    </span>
                                </dt>
                                <dd className="shrink-0 font-semibold text-gray-800 dark:text-gray-100">{peso(quote.deliveryFee)}</dd>
                            </div>
                            {pricing.vat && pricing.vat.rate > 0 && (
                                <div className="flex justify-between gap-3">
                                    <dt className="text-gray-700 dark:text-gray-300">
                                        VAT ({Math.round(pricing.vat.rate * 100)}%)
                                        <span className="block text-xs text-gray-500 dark:text-gray-400">
                                            {pricing.vat.on_deposit ? 'On the content, deposit and delivery fee' : 'On the content and delivery fee'}
                                        </span>
                                    </dt>
                                    <dd className="shrink-0 font-semibold text-gray-800 dark:text-gray-100">{peso(quote.vat)}</dd>
                                </div>
                            )}
                            <div className="flex flex-wrap justify-between gap-2 border-t border-blue-300 pt-2 dark:border-blue-800">
                                <dt className="text-base font-bold text-gray-800 dark:text-gray-100">Estimated Total</dt>
                                <dd className="text-xl font-bold text-blue-600 dark:text-blue-400">{peso(quote.total)}</dd>
                            </div>
                            {editing && alreadyPaid > 0 && (
                                <div className="flex justify-between gap-3 text-sm">
                                    <dt className="text-gray-700 dark:text-gray-300">Already paid</dt>
                                    <dd className="font-semibold text-green-700 dark:text-green-400">{peso(alreadyPaid)}</dd>
                                </div>
                            )}
                        </dl>
                    )}
                </Section>

                {/* 9. Acknowledgment */}
                {!editing && (
                    <div
                        className={`rounded-xl border p-3 ${errors.terms_accepted ? 'border-red-400 bg-red-50 dark:bg-red-900/20' : 'border-gray-200 dark:border-gray-700'}`}
                    >
                        <label className="flex items-start gap-3 text-sm text-gray-700 dark:text-gray-300">
                            <input
                                type="checkbox"
                                checked={form.terms_accepted}
                                onChange={(e) => set('terms_accepted', e.target.checked)}
                                className="mt-0.5"
                            />
                            <span>
                                I acknowledge the safety guidelines and the{' '}
                                <button
                                    type="button"
                                    onClick={() => setShowTerms(true)}
                                    className="font-medium text-blue-600 underline dark:text-blue-400"
                                >
                                    Terms and Conditions
                                </button>
                                , and that the security deposit is refunded when the tank is returned.
                            </span>
                        </label>
                        <FieldError message={errors.terms_accepted} />
                    </div>
                )}

                {submitError && (
                    <div className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4 dark:border-red-800 dark:bg-red-900/20">
                        <AlertTriangle className="h-5 w-5 flex-none text-red-600 dark:text-red-300" />
                        <p className="text-sm text-red-700 dark:text-red-400">{submitError}</p>
                    </div>
                )}

                {tank && gcashUnverified && (
                    <p className="flex items-start gap-2 text-sm text-amber-700 sm:justify-end dark:text-amber-400">
                        <AlertTriangle className="mt-0.5 h-4 w-4 flex-none" />
                        Upload a GCash receipt that shows the reference number before you can submit.
                    </p>
                )}

                <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                    <Link
                        href={request ? `/user/rentals/${request.id}` : '/user/dashboard'}
                        className="w-full rounded-lg border border-gray-300 px-6 py-3 text-center text-gray-700 transition-colors hover:bg-gray-50 sm:w-auto dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700"
                    >
                        Cancel
                    </Link>
                    <button
                        type="submit"
                        disabled={processing || (!editing && !form.terms_accepted) || notEnoughStock || !tank || gcashUnverified}
                        className="flex w-full items-center justify-center rounded-lg bg-blue-600 px-6 py-3 text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                    >
                        <Package className="mr-2 h-4 w-4" />
                        {processing ? 'Saving…' : editing ? 'Save Changes' : 'Submit Rental Request'}
                    </button>
                </div>
            </form>

            <TermsModal open={showTerms} onOpenChange={setShowTerms} />
        </>
    );
}
