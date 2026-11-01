import { showAlert } from '@/lib/toast';
import { nameOnly } from '@/lib/utils';
import { router } from '@inertiajs/react';
import { CheckCircle2, CreditCard, Plus, Printer, RefreshCw, Trash2, Users, X } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';

/**
 * Walk-in Refill at the cashier.
 *
 * The customer brings an empty cylinder (or calls and a rider collects it).
 * The cashier picks the tank, its size and fill amount, and how many; the
 * refill cost is the tank type's content price, paid in full on the spot.
 * No approval and no delivery, and Inventory is not touched
 * (app/Services/CounterRefillCheckout.php).
 */

export interface RefillType {
    id: number;
    name: string;
    /** The name without its size word: Argon Small and Argon Big are both "Argon". */
    group: string;
    size: string | null;
    fills: number[];
    price: number;
}

export interface RecentRefill {
    id: number;
    number: string;
    time: string;
    customer: string;
    arrival: string;
    tanks: number;
    total: number;
    method: string;
}

export interface RefillReceipt {
    number: string;
    tracking: string;
    customer: string;
    contact: string | null;
    arrival: string;
    lines: { tank_type: string; size: string | null; fill_litres: number | null; quantity: number; unit_price: number; subtotal: number }[];
    total: number;
    paid: number;
    tendered: number | null;
    change: number;
    method: string;
    reference: string | null;
    cashier: string;
    issued_at: string;
}

interface Line {
    key: number;
    typeId: number;
    fill: number | null;
    quantity: number;
}

const peso = (n: number) => '₱' + Number(n || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const litres = (n: number) => `${n.toLocaleString('en-PH')} L`;
const input =
    'h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-gray-100 disabled:text-gray-500 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100';
const label = 'mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400';

function Panel({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
    return (
        <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800">
            <h2 className="mb-4 flex items-center gap-2 font-semibold text-gray-900 dark:text-gray-100">
                <span className="text-blue-600 dark:text-blue-400">{icon}</span>
                {title}
            </h2>
            {children}
        </section>
    );
}

export function CounterRefill({
    types,
    recent,
    receipt,
    shiftOpen,
}: {
    types: RefillType[];
    recent: RecentRefill[];
    receipt: RefillReceipt | null;
    shiftOpen: boolean;
}) {
    // ---------------------------------------------------------- customer --
    const [name, setName] = useState('');
    const [contact, setContact] = useState('');
    const [arrival, setArrival] = useState<'walk_in' | 'collected'>('walk_in');

    // ------------------------------------------------------------- tanks --
    // Argon Small and Argon Big under one "Argon", like Request a Rental.
    const groups = useMemo(() => {
        const byName = new Map<string, RefillType[]>();
        types.forEach((t) => byName.set(t.group, [...(byName.get(t.group) ?? []), t]));
        return [...byName.entries()].map(([group, variants]) => ({
            group,
            variants: [...variants].sort((a, b) => Math.max(0, ...a.fills) - Math.max(0, ...b.fills)),
        }));
    }, [types]);
    const typeById = useMemo(() => Object.fromEntries(types.map((t) => [t.id, t])), [types]);

    const [pickGroup, setPickGroup] = useState('');
    const [pickType, setPickType] = useState('');
    const [pickFill, setPickFill] = useState('');
    const [pickQty, setPickQty] = useState('1');
    const variants = groups.find((g) => g.group === pickGroup)?.variants ?? [];
    const picked = typeById[Number(pickType)];

    const chooseGroup = (group: string) => {
        const vs = groups.find((g) => g.group === group)?.variants ?? [];
        const only = vs.length === 1 ? vs[0] : undefined;
        setPickGroup(group);
        setPickType(only ? String(only.id) : '');
        setPickFill(only?.fills.length ? String(Math.max(...only.fills)) : '');
    };
    const chooseType = (id: string) => {
        const t = typeById[Number(id)];
        setPickType(id);
        // Full to the size's own capacity; the smaller amounts stay in the list.
        setPickFill(t?.fills.length ? String(Math.max(...t.fills)) : '');
    };

    const [lines, setLines] = useState<Line[]>([]);
    const [nextKey, setNextKey] = useState(1);
    const qty = Math.max(parseInt(pickQty, 10) || 0, 0);
    const canAdd = !!picked && qty > 0 && (picked.fills.length === 0 || !!pickFill);

    const addLine = () => {
        if (!canAdd || !picked) return;
        setLines((ls) => [...ls, { key: nextKey, typeId: picked.id, fill: picked.fills.length ? Number(pickFill) : null, quantity: qty }]);
        setNextKey((k) => k + 1);
        setPickGroup('');
        setPickType('');
        setPickFill('');
        setPickQty('1');
    };

    const total = Math.round(lines.reduce((sum, l) => sum + (typeById[l.typeId]?.price ?? 0) * l.quantity, 0) * 100) / 100;
    const tankCount = lines.reduce((n, l) => n + l.quantity, 0);

    // ----------------------------------------------------------- payment --
    const [method, setMethod] = useState<'cash' | 'gcash'>('cash');
    const [tendered, setTendered] = useState('');
    const [reference, setReference] = useState('');
    const [confirmed, setConfirmed] = useState(false);
    const [busy, setBusy] = useState(false);
    const change = method === 'cash' && tendered ? Math.max(Number(tendered) - total, 0) : 0;

    const problem = (() => {
        if (!shiftOpen) return 'Start your shift first.';
        if (name.trim().length < 2) return "Type the customer's name.";
        if (lines.length === 0) return 'Add at least one tank to refill.';
        if (method === 'cash' && tendered && Number(tendered) < total) return 'Cash received is less than the amount due.';
        if (method === 'gcash' && (!reference.trim() || !confirmed)) return 'Enter the GCash reference and confirm the payment.';
        return null;
    })();

    const reset = () => {
        setName('');
        setContact('');
        setArrival('walk_in');
        setLines([]);
        setTendered('');
        setReference('');
        setConfirmed(false);
    };

    const submit = () => {
        if (problem) return;
        setBusy(true);
        router.post(
            '/cashier/refill',
            {
                customer_name: name.trim(),
                contact_number: contact.trim() || null,
                arrival,
                lines: lines.map((l) => ({ tank_type_id: l.typeId, quantity: l.quantity, fill_litres: l.fill })),
                payment_method: method,
                amount_paid: Number(total.toFixed(2)),
                cash_tendered: method === 'cash' && tendered ? Number(tendered) : null,
                gcash_reference: method === 'gcash' ? reference.trim() : null,
                confirmed: method === 'gcash' ? confirmed : null,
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

    const [showReceipt, setShowReceipt] = useState(!!receipt);
    useEffect(() => setShowReceipt(!!receipt), [receipt]);

    return (
        <>
            <div className={`grid gap-6 xl:grid-cols-[7fr_5fr] ${shiftOpen ? '' : 'pointer-events-none opacity-50'}`}>
                <div className="space-y-6">
                    <Panel icon={<Users className="h-5 w-5" />} title="Customer">
                        <div className="grid gap-4 sm:grid-cols-2">
                            <div>
                                <label htmlFor="refill-name" className={label}>
                                    Customer name *
                                </label>
                                <input
                                    id="refill-name"
                                    value={name}
                                    onChange={(e) => setName(nameOnly(e.target.value))}
                                    placeholder="e.g. Juan Dela Cruz"
                                    className={input}
                                />
                            </div>
                            <div>
                                <label htmlFor="refill-contact" className={label}>
                                    Contact number (optional)
                                </label>
                                <input
                                    id="refill-contact"
                                    value={contact}
                                    onChange={(e) => setContact(e.target.value.replace(/[^\d+ ]/g, ''))}
                                    placeholder="+63 9XX XXX XXXX"
                                    className={input}
                                    inputMode="tel"
                                />
                            </div>
                        </div>
                        <fieldset className="mt-4">
                            <legend className={label}>How the tank came in</legend>
                            <div className="flex flex-wrap gap-2">
                                {(
                                    [
                                        ['walk_in', 'Walk-in (brought to the counter)'],
                                        ['collected', 'Called in, collected by rider'],
                                    ] as const
                                ).map(([value, text]) => (
                                    <label
                                        key={value}
                                        className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${
                                            arrival === value
                                                ? 'border-blue-600 bg-blue-50 text-blue-800 dark:border-blue-500 dark:bg-blue-900/30 dark:text-blue-200'
                                                : 'border-gray-300 text-gray-700 dark:border-gray-600 dark:text-gray-300'
                                        }`}
                                    >
                                        <input
                                            type="radio"
                                            name="arrival"
                                            value={value}
                                            checked={arrival === value}
                                            onChange={() => setArrival(value)}
                                            className="sr-only"
                                        />
                                        {text}
                                    </label>
                                ))}
                            </div>
                        </fieldset>
                    </Panel>

                    <Panel icon={<RefreshCw className="h-5 w-5" />} title="Tanks to Refill">
                        {types.length === 0 ? (
                            <p className="text-sm text-gray-500 dark:text-gray-400">
                                No tank type has a refill price yet. Set the content price in Inventory first.
                            </p>
                        ) : (
                            <div className="grid gap-3 sm:grid-cols-[2fr_1.4fr_1.4fr_0.8fr_auto] sm:items-end">
                                <div>
                                    <label htmlFor="refill-tank" className={label}>
                                        Tank
                                    </label>
                                    <select id="refill-tank" value={pickGroup} onChange={(e) => chooseGroup(e.target.value)} className={input}>
                                        <option value="">Select tank</option>
                                        {groups.map((g) => (
                                            <option key={g.group} value={g.group}>
                                                {g.group}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label htmlFor="refill-size" className={label}>
                                        Size
                                    </label>
                                    <select
                                        id="refill-size"
                                        value={pickType}
                                        onChange={(e) => chooseType(e.target.value)}
                                        className={input}
                                        disabled={variants.length < 2}
                                    >
                                        <option value="">{variants.length === 1 ? (variants[0].size ?? 'One size') : 'Select size'}</option>
                                        {variants.length > 1 &&
                                            variants.map((v) => (
                                                <option key={v.id} value={v.id}>
                                                    {v.size ?? v.name} · {peso(v.price)}
                                                </option>
                                            ))}
                                    </select>
                                </div>
                                <div>
                                    <label htmlFor="refill-fill" className={label}>
                                        Fill amount
                                    </label>
                                    <select
                                        id="refill-fill"
                                        value={pickFill}
                                        onChange={(e) => setPickFill(e.target.value)}
                                        className={input}
                                        disabled={!picked?.fills.length}
                                    >
                                        <option value="">{picked && !picked.fills.length ? 'Not needed' : 'Select'}</option>
                                        {picked?.fills.map((l) => (
                                            <option key={l} value={l}>
                                                {litres(l)}
                                                {l === Math.max(...picked.fills) ? ' (full)' : ''}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label htmlFor="refill-qty" className={label}>
                                        Qty
                                    </label>
                                    <input
                                        id="refill-qty"
                                        type="number"
                                        min={1}
                                        max={100}
                                        value={pickQty}
                                        onChange={(e) => setPickQty(e.target.value)}
                                        className={input}
                                    />
                                </div>
                                <button
                                    type="button"
                                    onClick={addLine}
                                    disabled={!canAdd}
                                    className="inline-flex h-10 items-center justify-center gap-1 rounded-lg bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-gray-300 dark:disabled:bg-gray-700"
                                >
                                    <Plus className="h-4 w-4" /> Add
                                </button>
                            </div>
                        )}
                        {picked && (
                            <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
                                Refill cost {peso(picked.price)} per tank{qty > 1 ? ` × ${qty} = ${peso(picked.price * qty)}` : ''}.
                            </p>
                        )}

                        <div className="mt-4 overflow-x-auto">
                            {lines.length === 0 ? (
                                <p className="rounded-lg border border-dashed border-gray-300 p-6 text-center text-sm text-gray-500 dark:border-gray-600 dark:text-gray-400">
                                    No tanks added yet.
                                </p>
                            ) : (
                                <table className="w-full min-w-max text-sm">
                                    <thead>
                                        <tr className="border-b border-gray-200 text-left text-xs text-gray-500 uppercase dark:border-gray-700 dark:text-gray-400">
                                            <th className="py-2 pr-3">Tank</th>
                                            <th className="py-2 pr-3">Fill</th>
                                            <th className="py-2 pr-3 text-right">Qty</th>
                                            <th className="py-2 pr-3 text-right">Refill cost</th>
                                            <th className="py-2 pr-3 text-right">Subtotal</th>
                                            <th className="py-2" />
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {lines.map((l) => {
                                            const t = typeById[l.typeId];
                                            return (
                                                <tr key={l.key} className="border-b border-gray-100 dark:border-gray-700">
                                                    <td className="py-2 pr-3 font-medium text-gray-900 dark:text-gray-100">{t?.name}</td>
                                                    <td className="py-2 pr-3 text-gray-700 dark:text-gray-300">{l.fill ? litres(l.fill) : '—'}</td>
                                                    <td className="py-2 pr-3 text-right tabular-nums">{l.quantity}</td>
                                                    <td className="py-2 pr-3 text-right tabular-nums">{peso(t?.price ?? 0)}</td>
                                                    <td className="py-2 pr-3 text-right font-semibold tabular-nums">
                                                        {peso((t?.price ?? 0) * l.quantity)}
                                                    </td>
                                                    <td className="py-2 text-right">
                                                        <button
                                                            type="button"
                                                            onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
                                                            className="text-gray-400 hover:text-rose-600"
                                                            aria-label={`Remove ${t?.name}`}
                                                        >
                                                            <Trash2 className="h-4 w-4" />
                                                        </button>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            )}
                        </div>
                    </Panel>
                </div>

                <div className="space-y-6">
                    <Panel icon={<CreditCard className="h-5 w-5" />} title="Payment">
                        <dl className="space-y-2 text-sm">
                            <div className="flex justify-between">
                                <dt className="text-gray-500 dark:text-gray-400">Tanks</dt>
                                <dd className="tabular-nums">{tankCount}</dd>
                            </div>
                            <div className="flex justify-between text-base font-bold">
                                <dt>Total refill cost</dt>
                                <dd className="tabular-nums">{peso(total)}</dd>
                            </div>
                        </dl>
                        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Paid in full now. No deposit on a refill.</p>

                        <div className="mt-4 grid grid-cols-2 gap-2">
                            {(['cash', 'gcash'] as const).map((m) => (
                                <button
                                    key={m}
                                    type="button"
                                    onClick={() => setMethod(m)}
                                    className={`rounded-lg border px-3 py-2 text-sm font-semibold ${
                                        method === m
                                            ? 'border-blue-600 bg-blue-600 text-white'
                                            : 'border-gray-300 text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-700'
                                    }`}
                                >
                                    {m === 'cash' ? 'Cash' : 'GCash'}
                                </button>
                            ))}
                        </div>

                        {method === 'cash' ? (
                            <div className="mt-4 space-y-2">
                                <label htmlFor="refill-tendered" className={label}>
                                    Cash received
                                </label>
                                <input
                                    id="refill-tendered"
                                    type="number"
                                    min={0}
                                    step="0.01"
                                    value={tendered}
                                    onChange={(e) => setTendered(e.target.value)}
                                    placeholder={total ? total.toFixed(2) : '0.00'}
                                    className={input}
                                />
                                <div className="flex justify-between text-sm">
                                    <span className="text-gray-500 dark:text-gray-400">Change</span>
                                    <span className="font-semibold tabular-nums">{peso(change)}</span>
                                </div>
                            </div>
                        ) : (
                            <div className="mt-4 space-y-2">
                                <label htmlFor="refill-reference" className={label}>
                                    GCash reference number
                                </label>
                                <input id="refill-reference" value={reference} onChange={(e) => setReference(e.target.value)} className={input} />
                                <label className="flex items-start gap-2 text-sm text-gray-700 dark:text-gray-300">
                                    <input
                                        type="checkbox"
                                        checked={confirmed}
                                        onChange={(e) => setConfirmed(e.target.checked)}
                                        className="mt-0.5 rounded border-gray-300"
                                    />
                                    I checked the GCash payment of {peso(total)} with this reference.
                                </label>
                            </div>
                        )}

                        {problem && lines.length > 0 && <p className="mt-3 text-xs text-amber-700 dark:text-amber-400">{problem}</p>}
                        <button
                            type="button"
                            onClick={submit}
                            disabled={!!problem || busy}
                            className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-gray-300 dark:disabled:bg-gray-700"
                        >
                            <CheckCircle2 className="h-4 w-4" />
                            {busy ? 'Saving…' : 'Complete Refill'}
                        </button>
                    </Panel>

                    <Panel icon={<RefreshCw className="h-5 w-5" />} title="Refills This Shift">
                        {recent.length === 0 ? (
                            <p className="text-sm text-gray-500 dark:text-gray-400">No refills yet this shift.</p>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full min-w-max text-sm">
                                    <thead>
                                        <tr className="border-b border-gray-200 text-left text-xs text-gray-500 uppercase dark:border-gray-700 dark:text-gray-400">
                                            <th className="py-2 pr-3">No.</th>
                                            <th className="py-2 pr-3">Time</th>
                                            <th className="py-2 pr-3">Customer</th>
                                            <th className="py-2 pr-3 text-right">Tanks</th>
                                            <th className="py-2 text-right">Total</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {recent.map((r) => (
                                            <tr key={r.id} className="border-b border-gray-100 dark:border-gray-700">
                                                <td className="py-2 pr-3 font-medium">{r.number}</td>
                                                <td className="py-2 pr-3 text-gray-600 dark:text-gray-400">{r.time}</td>
                                                <td className="py-2 pr-3">
                                                    {r.customer}
                                                    <span className="block text-xs text-gray-500 dark:text-gray-400">
                                                        {r.arrival} · {r.method}
                                                    </span>
                                                </td>
                                                <td className="py-2 pr-3 text-right tabular-nums">{r.tanks}</td>
                                                <td className="py-2 text-right font-semibold tabular-nums">{peso(r.total)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </Panel>
                </div>
            </div>

            {showReceipt && receipt && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
                    <div
                        id="report-print-area"
                        className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl dark:bg-gray-800"
                    >
                        <div className="mb-4 flex items-start justify-between gap-3">
                            <div>
                                <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">MV Oxygen Trading</h3>
                                <p className="text-xs text-gray-500">Refill receipt · {receipt.issued_at}</p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowReceipt(false)}
                                className="no-print text-gray-400 hover:text-gray-600"
                                aria-label="Close"
                            >
                                <X className="h-5 w-5" />
                            </button>
                        </div>
                        <div className="space-y-2 text-sm text-gray-800 dark:text-gray-100">
                            <div className="flex justify-between">
                                <span className="text-gray-500">Refill No.</span>
                                <span className="font-semibold">{receipt.number}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-500">Tracking</span>
                                <span>{receipt.tracking}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-500">Customer</span>
                                <span>{receipt.customer}</span>
                            </div>
                            {receipt.contact && (
                                <div className="flex justify-between">
                                    <span className="text-gray-500">Contact</span>
                                    <span>{receipt.contact}</span>
                                </div>
                            )}
                            <div className="flex justify-between">
                                <span className="text-gray-500">Received</span>
                                <span>{receipt.arrival}</span>
                            </div>
                            <div className="border-t border-dashed border-gray-300 pt-2 dark:border-gray-600">
                                {receipt.lines.map((l, i) => (
                                    <div key={i} className="flex justify-between gap-3">
                                        <span>
                                            {l.quantity} × {l.tank_type}
                                            {l.fill_litres ? ` (${litres(l.fill_litres)})` : ''} @ {peso(l.unit_price)}
                                        </span>
                                        <span className="tabular-nums">{peso(l.subtotal)}</span>
                                    </div>
                                ))}
                            </div>
                            <div className="space-y-1 border-t border-dashed border-gray-300 pt-2 dark:border-gray-600">
                                <div className="flex justify-between font-semibold">
                                    <span>Total</span>
                                    <span>{peso(receipt.total)}</span>
                                </div>
                                <div className="flex justify-between">
                                    <span>Paid ({receipt.method})</span>
                                    <span>{peso(receipt.tendered ?? receipt.paid)}</span>
                                </div>
                                {receipt.change > 0 && (
                                    <div className="flex justify-between">
                                        <span>Change</span>
                                        <span>{peso(receipt.change)}</span>
                                    </div>
                                )}
                                {receipt.reference && <p className="text-xs text-gray-500">GCash reference {receipt.reference}</p>}
                            </div>
                            <p className="pt-2 text-center text-xs text-gray-500">Cashier: {receipt.cashier}</p>
                        </div>
                        <div className="no-print mt-5 flex gap-2">
                            <button
                                type="button"
                                onClick={() => window.print()}
                                className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
                            >
                                <Printer className="h-4 w-4" /> Print Receipt
                            </button>
                            <button
                                type="button"
                                onClick={() => setShowReceipt(false)}
                                className="flex-1 rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-200"
                            >
                                Done
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}
