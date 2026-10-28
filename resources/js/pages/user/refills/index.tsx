import { Breadcrumbs } from '@/components/breadcrumbs';
import { GcashPaymentField } from '@/components/gcash-payment-field';
import AppLayout from '@/layouts/app-layout';
import { Head, Link, useForm } from '@inertiajs/react';
import { activeRentalLabel, REFILL_LOCKED_MESSAGE, type DeliveryStatus } from '@/lib/rental-status';
import { formatPhoneNumber, isValidPhilippinePhone, sanitizePhoneDigits, stripCountryCode } from '@/utils/phone';
import { Package, Phone, RefreshCw, Truck } from 'lucide-react';
import { type FormEvent, type ReactNode } from 'react';

interface ActiveTank {
    rental_id: number;
    tank_id: number;
    tank_code: string;
    tank_type: string;
    tank_size: string | null;
    tracking_number: string;
    end_date: string | null;
    content_price: number | null;
    deposit_price: number | null;
    image: string | null;
}

/** Active since approval; the tank is still on its way, so it cannot be refilled yet. */
interface WaitingRental {
    rental_id: number;
    tank_type: string;
    tank_size: string | null;
    tracking_number: string;
    fulfillment_method: 'delivery' | 'pickup' | null;
    delivery_status: DeliveryStatus | null;
}

interface Props {
    activeTanks: ActiveTank[];
    waitingRentals: WaitingRental[];
    selectedRental: number | null;
    profile: { name: string; contact_number: string | null; address: string };
    today: string;
    flash?: { success?: string; error?: string };
    recentRequests: {
        id: number;
        tracking_number: string;
        request_type: string;
        assigned_tank_id: string;
        status: string;
        estimated_total: string;
    }[];
}

const peso = (value: number) => new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(value);
const inputClass = 'w-full rounded-lg border border-gray-300 bg-white p-3 dark:border-gray-600 dark:bg-gray-900';
const sectionClass = 'space-y-4 rounded-xl border border-gray-200 bg-white p-4 sm:p-6 dark:border-gray-700 dark:bg-gray-800';

function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
    return (
        <div>
            <label htmlFor={id} className="mb-1 block text-sm font-medium">
                {label}
            </label>
            {children}
        </div>
    );
}

export default function Refills({ activeTanks, waitingRentals = [], selectedRental = null, profile, today, flash, recentRequests }: Props) {
    // "Refill" on My Rentals: that rental's first tank, chosen already.
    const preselected = activeTanks.find((tank) => tank.rental_id === selectedRental);
    const form = useForm({
        rental_id: preselected ? String(preselected.rental_id) : '',
        tank_id: preselected ? String(preselected.tank_id) : '',
        request_type: 'refill' as 'rental' | 'refill',
        fulfillment_method: 'pickup' as 'delivery' | 'pickup',
        start_date: today,
        end_date: '',
        recipient_name: profile.name,
        // Philippine mobile in +63 format, as the server checks it.
        contact_number: formatPhoneNumber(profile.contact_number),
        purpose: '',
        address: profile.address,
        payment_method: 'cash' as 'cash' | 'gcash',
        amount_paid: 0,
        cash_amount: '',
        reference_number: '',
        payment_receipt: null as File | null,
        terms_accepted: false as boolean,
    });
    const { data, setData, processing, errors } = form;
    const selected = activeTanks.find((tank) => String(tank.rental_id) === data.rental_id && String(tank.tank_id) === data.tank_id);
    const isRental = data.request_type === 'rental';
    const isPickup = data.fulfillment_method === 'pickup';
    const content = selected?.content_price ?? 0;
    const deposit = isRental ? (selected?.deposit_price ?? 0) : 0;
    const total = content + deposit;
    const pricingReady =
        selected && selected.content_price !== null && content > 0 && (!isRental || (selected.deposit_price !== null && deposit >= 0));
    const selectTank = (value: string) => {
        const tank = activeTanks.find((item) => `${item.rental_id}:${item.tank_id}` === value);
        setData((current) => ({
            ...current,
            rental_id: tank ? String(tank.rental_id) : '',
            tank_id: tank ? String(tank.tank_id) : '',
            reference_number: '',
            payment_receipt: null,
            cash_amount: '',
        }));
        form.clearErrors();
    };
    const submit = (event: FormEvent) => {
        event.preventDefault();
        form.transform((current) => ({
            ...current,
            amount_paid: total,
            start_date: isRental ? current.start_date : '',
            end_date: isRental ? current.end_date : '',
            address: isRental && !isPickup ? current.address : '',
            cash_amount: current.payment_method === 'cash' ? current.cash_amount : '',
            reference_number: current.payment_method === 'gcash' ? current.reference_number : '',
            payment_receipt: current.payment_method === 'gcash' ? current.payment_receipt : null,
        }));
        form.post('/user/refills', { preserveScroll: true, onSuccess: () => form.reset() });
    };

    return (
        <AppLayout>
            <Head title="Refills" />
            <div className="min-h-screen w-full space-y-6 bg-gray-50 p-4 text-gray-800 sm:p-6 dark:bg-gray-900 dark:text-gray-100">
                <Breadcrumbs
                    breadcrumbs={[
                        { title: 'My Rentals', href: '/user/rentals' },
                        { title: 'Refills', href: '/user/refills' },
                    ]}
                />
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h1 className="text-3xl font-bold">Refills</h1>
                        <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
                            Select one of your active rented tanks to request Rental or Refill.
                        </p>
                    </div>
                    <Link href="/user/rentals" className="text-sm text-blue-600 hover:underline dark:text-blue-400">
                        View My Rentals
                    </Link>
                </div>
                {flash?.success && (
                    <p role="status" className="rounded-lg bg-green-50 p-4 text-green-800 dark:bg-green-900/30 dark:text-green-200">
                        {flash.success}
                    </p>
                )}
                {flash?.error && (
                    <p role="alert" className="rounded-lg bg-red-50 p-4 text-red-700">
                        {flash.error}
                    </p>
                )}

                <section className={sectionClass}>
                    <h2 className="flex items-center gap-2 font-semibold">
                        <Package className="h-5 w-5" />
                        Your active rented tanks
                    </h2>
                    {waitingRentals.length > 0 && (
                        <ul className="space-y-2">
                            {waitingRentals.map((rental) => (
                                <li
                                    key={rental.rental_id}
                                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-gray-300 p-3 text-sm dark:border-gray-600"
                                >
                                    <div>
                                        <p className="font-medium">
                                            {rental.tank_type}
                                            {rental.tank_size ? ` · ${rental.tank_size}` : ''} · {rental.tracking_number}
                                        </p>
                                        <p className="flex items-center gap-1 text-gray-500 dark:text-gray-400">
                                            <Truck className="h-4 w-4" />
                                            {activeRentalLabel(rental.delivery_status, rental.fulfillment_method === 'pickup')}
                                        </p>
                                    </div>
                                    <div className="text-right">
                                        <button
                                            type="button"
                                            disabled
                                            aria-describedby={`refill-locked-${rental.rental_id}`}
                                            className="inline-flex cursor-not-allowed items-center gap-1 rounded-lg bg-gray-100 px-3 py-1.5 text-gray-400 dark:bg-gray-700 dark:text-gray-500"
                                        >
                                            <RefreshCw className="h-4 w-4" />
                                            Refill
                                        </button>
                                        <p id={`refill-locked-${rental.rental_id}`} className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                                            {REFILL_LOCKED_MESSAGE}
                                        </p>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                    {activeTanks.length === 0 && waitingRentals.length > 0 ? null : activeTanks.length === 0 ? (
                        <div className="space-y-4 py-6 text-center">
                            <div className="space-y-2 text-gray-500 dark:text-gray-400">
                                <p className="font-semibold text-gray-900 dark:text-gray-100">No Active Rentals Found</p>
                                <p>You have no active rented tanks available for a request.</p>
                                <p className="text-sm">Request a tank rental first. Once your rental is active, you can request a refill here.</p>
                            </div>
                            <Link
                                href="/user/rentals/create"
                                className="inline-flex items-center justify-center rounded-lg bg-blue-600 px-5 py-3 font-medium text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                            >
                                Request a Rental
                            </Link>
                        </div>
                    ) : (
                        <>
                            <Field id="active-tank" label="Select a tank">
                                <select
                                    id="active-tank"
                                    className={inputClass}
                                    disabled={processing}
                                    value={selected ? `${selected.rental_id}:${selected.tank_id}` : ''}
                                    onChange={(event) => selectTank(event.target.value)}
                                >
                                    <option value="">Choose from My Rentals</option>
                                    {activeTanks.map((tank) => (
                                        <option key={`${tank.rental_id}:${tank.tank_id}`} value={`${tank.rental_id}:${tank.tank_id}`}>
                                            {tank.tank_code} — {tank.tank_type} · {tank.tracking_number}
                                        </option>
                                    ))}
                                </select>
                            </Field>
                            {selected && (
                                <div className="flex items-center gap-4 rounded-lg bg-gray-50 p-4 dark:bg-gray-900">
                                    {selected.image && (
                                        <img
                                            src={selected.image}
                                            alt=""
                                            className="h-20 w-16 object-contain"
                                            onError={(event) => {
                                                event.currentTarget.style.display = 'none';
                                            }}
                                        />
                                    )}
                                    <div>
                                        <p className="font-semibold">
                                            {selected.tank_type} · {selected.tank_code}
                                        </p>
                                        <p className="text-sm text-gray-500 dark:text-gray-400">
                                            {selected.tank_size}
                                            {selected.end_date ? ` · Due ${selected.end_date}` : ''}
                                        </p>
                                    </div>
                                </div>
                            )}
                        </>
                    )}
                </section>

                {selected && (
                    <form onSubmit={submit} className="space-y-5">
                        {Object.keys(errors).length > 0 && (
                            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                                <p className="font-semibold">Please check your request:</p>
                                <ul className="mt-2 list-disc space-y-1 pl-5">
                                    {Object.entries(errors).map(([key, message]) => (
                                        <li key={key}>{message}</li>
                                    ))}
                                </ul>
                            </div>
                        )}
                        <fieldset disabled={processing} className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
                            <div className="space-y-5">
                                <section className={sectionClass}>
                                    <h2 className="font-semibold">Request details</h2>
                                    <Field id="request-option" label="Request Option">
                                        <select
                                            id="request-option"
                                            className={inputClass}
                                            value={data.request_type}
                                            onChange={(event) => {
                                                setData((current) => ({
                                                    ...current,
                                                    request_type: event.target.value as 'rental' | 'refill',
                                                    reference_number: '',
                                                    payment_receipt: null,
                                                    cash_amount: '',
                                                }));
                                                form.clearErrors();
                                            }}
                                        >
                                            <option value="rental">Rental</option>
                                            <option value="refill">Refill</option>
                                        </select>
                                    </Field>
                                    {isRental && (
                                        <fieldset className="space-y-3">
                                            <legend className="mb-2 font-medium">Rental Period</legend>
                                            <div className="grid gap-4 sm:grid-cols-2">
                                                <Field id="start-date" label="Start date">
                                                    <input
                                                        id="start-date"
                                                        type="date"
                                                        min={today}
                                                        required
                                                        className={inputClass}
                                                        value={data.start_date}
                                                        onChange={(event) => setData('start_date', event.target.value)}
                                                    />
                                                </Field>
                                                <Field id="end-date" label="Expected return date">
                                                    <input
                                                        id="end-date"
                                                        type="date"
                                                        min={data.start_date || today}
                                                        required
                                                        className={inputClass}
                                                        value={data.end_date}
                                                        onChange={(event) => setData('end_date', event.target.value)}
                                                    />
                                                </Field>
                                            </div>
                                        </fieldset>
                                    )}
                                    <Field id="fulfillment" label="Fulfillment Method">
                                        <select
                                            id="fulfillment"
                                            className={inputClass}
                                            value={data.fulfillment_method}
                                            onChange={(event) => {
                                                setData('fulfillment_method', event.target.value as 'delivery' | 'pickup');
                                                form.clearErrors('fulfillment_method', 'address');
                                            }}
                                        >
                                            <option value="delivery">Deliver</option>
                                            <option value="pickup">Pickup</option>
                                        </select>
                                    </Field>
                                    {isPickup && (
                                        <Field id="pickup-location" label="Pickup location">
                                            <input id="pickup-location" className={inputClass} value="MV Oxygen Trading — Pickup at Store" readOnly />
                                            <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
                                                Bring your selected rented tank to the store.
                                            </p>
                                        </Field>
                                    )}
                                    {isRental && !isPickup && (
                                        <Field id="delivery-address" label="Delivery address">
                                            <textarea
                                                id="delivery-address"
                                                required
                                                maxLength={500}
                                                rows={3}
                                                className={inputClass}
                                                value={data.address}
                                                onChange={(event) => setData('address', event.target.value)}
                                            />
                                        </Field>
                                    )}
                                </section>
                                <section className={sectionClass}>
                                    <h2 className="font-semibold">Recipient and Purpose</h2>
                                    <Field id="recipient" label="Recipient">
                                        <input
                                            id="recipient"
                                            required
                                            maxLength={255}
                                            autoComplete="name"
                                            className={inputClass}
                                            value={data.recipient_name}
                                            onChange={(event) => setData('recipient_name', event.target.value)}
                                        />
                                    </Field>
                                    <Field id="contact" label="Contact number">
                                        <div className="relative">
                                            <span className="absolute top-1/2 left-3 -translate-y-1/2 font-medium text-gray-600 dark:text-gray-400">+63</span>
                                            <Phone className="absolute top-1/2 left-12 h-4 w-4 -translate-y-1/2 text-gray-400 dark:text-gray-500" />
                                            <input
                                                id="contact"
                                                type="tel"
                                                inputMode="numeric"
                                                required
                                                autoComplete="tel-national"
                                                placeholder="9XXXXXXXXX"
                                                className={`${inputClass} pl-[4.5rem]`}
                                                value={stripCountryCode(data.contact_number)}
                                                onChange={(event) => setData('contact_number', formatPhoneNumber(sanitizePhoneDigits(event.target.value)))}
                                            />
                                        </div>
                                        {data.contact_number !== '' && !isValidPhilippinePhone(data.contact_number) && (
                                            <p className="mt-1 text-xs text-red-600 dark:text-red-400">Enter 10 digits starting with 9, e.g. +63 9171234567.</p>
                                        )}
                                    </Field>
                                    <Field id="purpose" label="Purpose">
                                        <textarea
                                            id="purpose"
                                            required
                                            maxLength={1000}
                                            rows={3}
                                            className={inputClass}
                                            value={data.purpose}
                                            onChange={(event) => setData('purpose', event.target.value)}
                                        />
                                    </Field>
                                </section>
                            </div>
                            <div className="space-y-5">
                                <section className={sectionClass} aria-live="polite">
                                    <h2 className="font-semibold">Estimated Charges</h2>
                                    {!pricingReady ? (
                                        <p className="text-sm text-amber-700 dark:text-amber-300">
                                            Pricing is unavailable for this option. Please contact the store.
                                        </p>
                                    ) : (
                                        <dl className="space-y-3 text-sm">
                                            <div className="flex justify-between gap-3">
                                                <dt>Content Price</dt>
                                                <dd>{peso(content)}</dd>
                                            </div>
                                            {isRental && (
                                                <div className="flex justify-between gap-3">
                                                    <dt>Deposit</dt>
                                                    <dd>{peso(deposit)}</dd>
                                                </div>
                                            )}
                                            <div className="flex justify-between gap-3 border-t pt-3 text-base font-semibold">
                                                <dt>Total</dt>
                                                <dd>{peso(total)}</dd>
                                            </div>
                                        </dl>
                                    )}
                                </section>
                                <section className={sectionClass}>
                                    <h2 className="font-semibold">Payment</h2>
                                    <p className="text-sm">
                                        {isRental ? 'Content Price + Deposit' : 'Content Price'}:{' '}
                                        <strong>{pricingReady ? peso(total) : 'Unavailable'}</strong>
                                    </p>
                                    <Field id="payment-method" label="Payment Method">
                                        <select
                                            id="payment-method"
                                            className={inputClass}
                                            value={data.payment_method}
                                            onChange={(event) =>
                                                setData((current) => ({
                                                    ...current,
                                                    payment_method: event.target.value as 'cash' | 'gcash',
                                                    reference_number: '',
                                                    payment_receipt: null,
                                                }))
                                            }
                                        >
                                            <option value="cash">{isPickup ? 'Cash on Pickup' : 'Cash on Delivery'}</option>
                                            <option value="gcash">GCash</option>
                                        </select>
                                    </Field>
                                    {data.payment_method === 'cash' ? (
                                        <p className="text-sm text-gray-500 dark:text-gray-400">
                                            {isPickup
                                                ? `Pay ${pricingReady ? peso(total) : 'the amount'} in cash at the counter when you pick up the tank.`
                                                : `Pay ${pricingReady ? peso(total) : 'the amount'} in cash to the rider when the tank is delivered.`}
                                        </p>
                                    ) : (
                                        pricingReady && (
                                            <GcashPaymentField
                                                key={`${data.rental_id}:${data.tank_id}:${data.request_type}`}
                                                amount={total}
                                                value={data.reference_number}
                                                onChange={(value) => setData('reference_number', value)}
                                                onReceiptFile={(file) => setData('payment_receipt', file)}
                                                error={errors.reference_number}
                                                audience="customer"
                                            />
                                        )
                                    )}
                                    <label className="flex items-start gap-3 text-sm">
                                        <input
                                            type="checkbox"
                                            required
                                            className="mt-1"
                                            checked={data.terms_accepted}
                                            onChange={(event) => setData('terms_accepted', event.target.checked)}
                                        />
                                        <span>I confirm the selected tank, request details, and charges.</span>
                                    </label>
                                    <button
                                        type="submit"
                                        disabled={!pricingReady || processing || !isValidPhilippinePhone(data.contact_number) || (data.payment_method === 'gcash' && !data.reference_number)}
                                        className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-3 font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                                    >
                                        <RefreshCw className={`h-4 w-4 ${processing ? 'animate-spin' : ''}`} />
                                        {processing ? 'Submitting…' : `Submit ${isRental ? 'Rental' : 'Refill'} Request`}
                                    </button>
                                </section>
                            </div>
                        </fieldset>
                    </form>
                )}

                {recentRequests.length > 0 && (
                    <section className={sectionClass}>
                        <h2 className="font-semibold">Recent requests</h2>
                        <div className="divide-y dark:divide-gray-700">
                            {recentRequests.map((request) => (
                                <Link
                                    key={request.id}
                                    href={`/user/rentals/${request.id}`}
                                    className="flex flex-wrap items-center justify-between gap-3 py-4 text-sm hover:text-blue-600"
                                >
                                    <div>
                                        <p className="font-medium">
                                            {request.tracking_number} · {request.assigned_tank_id}
                                        </p>
                                        <p className="mt-1 text-gray-500 capitalize dark:text-gray-400">
                                            {request.request_type} · {request.status.replaceAll('_', ' ')}
                                        </p>
                                    </div>
                                    <span>{peso(Number(request.estimated_total))}</span>
                                </Link>
                            ))}
                        </div>
                    </section>
                )}
            </div>
        </AppLayout>
    );
}
