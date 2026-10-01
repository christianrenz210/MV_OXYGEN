import type { Page } from '@inertiajs/core';
import { router } from '@inertiajs/react';
import { ChevronDown, Plus, Search, Send, Trash2, Save } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Dialog, Field, fieldClass, LINE_TYPE_LABEL, peso, type LineType, type PoRow, type SupplierOption } from './shared';

/**
 * New Purchase Order / Edit Draft (items 28–46).
 * Save Draft keeps it editable and reserves nothing; Issue Purchase Order sends
 * it to the supplier and locks the supplier, quantities and costs.
 */

interface Line {
    key: number;
    product_id: number | '';
    line_type: LineType;
    quantity: number | '';
    price: number | '';
}

interface Props {
    suppliers: SupplierOption[];
    nextPoNumber: string;
    today: string;
    /** Editing a draft. */
    draft?: PoRow | null;
    /** Creating from a low-stock purchase request. */
    fromRequest?: { id: number; tank_type: string; quantity_requested: number } | null;
    onClose: () => void;
}

let lineKey = 1;
const blankLine = (): Line => ({ key: lineKey++, product_id: '', line_type: 'new_cylinders', quantity: 1, price: '' });

/** A text box that filters a list — the "searchable dropdown" of items 28 and 34. */
function Combobox<T extends { id: number }>({
    items,
    value,
    onChange,
    label,
    detail,
    placeholder,
    disabled,
    name,
}: {
    items: T[];
    value: number | '';
    onChange: (id: number) => void;
    label: (item: T) => string;
    detail?: (item: T) => string;
    placeholder: string;
    disabled?: boolean;
    /** Accessible name, e.g. "Supplier". */
    name: string;
}) {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const ref = useRef<HTMLDivElement>(null);
    const selected = items.find((i) => i.id === value);

    useEffect(() => {
        const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
        document.addEventListener('mousedown', close);
        return () => document.removeEventListener('mousedown', close);
    }, []);

    const shown = items.filter((i) => label(i).toLowerCase().includes(query.trim().toLowerCase()));

    return (
        <div ref={ref} className="relative">
            <button
                type="button"
                disabled={disabled}
                aria-label={`${name}: ${selected ? label(selected) : placeholder}`}
                aria-expanded={open}
                onClick={() => {
                    setOpen((o) => !o);
                    setQuery('');
                }}
                className={`${fieldClass} flex items-center justify-between text-left`}
            >
                <span className={selected ? 'truncate' : 'truncate text-gray-400'}>{selected ? label(selected) : placeholder}</span>
                <ChevronDown className="ml-2 h-4 w-4 shrink-0 text-gray-400" />
            </button>
            {open && (
                <div className="absolute z-20 mt-1 w-full min-w-[220px] rounded-lg border border-gray-200 bg-white shadow-lg dark:border-gray-600 dark:bg-gray-800">
                    <div className="relative border-b border-gray-100 p-2 dark:border-gray-700">
                        <Search className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-gray-400" />
                        <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search…" className={`${fieldClass} pl-8`} />
                    </div>
                    <ul className="max-h-56 overflow-y-auto py-1">
                        {shown.length === 0 && <li className="px-3 py-2 text-sm text-gray-500">No match.</li>}
                        {shown.map((i) => (
                            <li key={i.id}>
                                <button
                                    type="button"
                                    onClick={() => {
                                        onChange(i.id);
                                        setOpen(false);
                                    }}
                                    className={`flex w-full flex-col px-3 py-2 text-left text-sm hover:bg-blue-50 dark:hover:bg-gray-700 ${i.id === value ? 'bg-blue-50 dark:bg-gray-700' : ''}`}
                                >
                                    <span className="text-gray-900 dark:text-gray-100">{label(i)}</span>
                                    {detail && <span className="text-xs text-gray-500 dark:text-gray-400">{detail(i)}</span>}
                                </button>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </div>
    );
}

export function PoFormDialog({ suppliers, nextPoNumber, today, draft, fromRequest, onClose }: Props) {
    const [supplierId, setSupplierId] = useState<number | ''>(draft?.supplier_id ?? '');
    const [orderDate, setOrderDate] = useState(draft?.order_date ?? today);
    const [expected, setExpected] = useState(draft?.expected_delivery_date ?? '');
    const [method, setMethod] = useState<'cash' | 'gcash'>(draft?.payment_method ?? 'cash');
    const [charges, setCharges] = useState<number | ''>(draft ? draft.additional_charges || '' : '');
    const [notes, setNotes] = useState(draft?.notes ?? (fromRequest ? `Low-stock request: ${fromRequest.quantity_requested} × ${fromRequest.tank_type}` : ''));
    const [lines, setLines] = useState<Line[]>(
        draft?.lines.length ? draft.lines.map((l) => ({ key: lineKey++, product_id: l.product_id, line_type: l.line_type, quantity: l.quantity, price: l.price })) : [blankLine()],
    );
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [busy, setBusy] = useState<false | 'draft' | 'issue'>(false);

    const supplier = suppliers.find((s) => s.id === supplierId);
    const products = supplier?.products ?? [];

    // From a low-stock request: once a supplier is chosen, pick the matching product.
    useEffect(() => {
        if (!fromRequest || !supplier) return;
        const match = supplier.products.find((p) => p.product_name.toLowerCase().includes(fromRequest.tank_type.toLowerCase()));
        if (match) setLines([{ key: lineKey++, product_id: match.id, line_type: 'new_cylinders', quantity: fromRequest.quantity_requested, price: match.price }]);
    }, [supplierId]); // eslint-disable-line react-hooks/exhaustive-deps

    const lineTotal = (l: Line) => (Number(l.quantity) || 0) * (Number(l.price) || 0);
    const subtotal = useMemo(() => lines.reduce((sum, l) => sum + lineTotal(l), 0), [lines]);
    const grand = subtotal + (Number(charges) || 0);

    const setLine = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

    const submit = (issue: boolean) => {
        setBusy(issue ? 'issue' : 'draft');
        const payload = {
            supplier_id: supplierId,
            order_date: orderDate,
            expected_delivery_date: expected,
            payment_method: method,
            additional_charges: Number(charges) || 0,
            notes,
            purchase_request_id: fromRequest?.id ?? null,
            issue,
            items: lines.map((l) => ({ product_id: l.product_id, line_type: l.line_type, quantity: Number(l.quantity) || 0, price: Number(l.price) || 0 })),
        };
        const opts = {
            preserveScroll: true,
            onError: (e: Record<string, string>) => setErrors(e),
            onSuccess: (page: Page) => {
                if (!(page.props as { flash?: { error?: string | null } }).flash?.error) onClose();
            },
            onFinish: () => setBusy(false),
        };
        if (draft) router.put(`/purchase-order/${draft.id}`, payload, opts);
        else router.post('/purchase-order', payload, opts);
    };

    const ready = supplierId && expected && lines.length > 0 && lines.every((l) => l.product_id && Number(l.quantity) > 0 && l.price !== '');

    return (
        <Dialog
            wide
            title={draft ? `Edit Draft ${draft.po_number}` : 'New Purchase Order'}
            subtitle="Save it as a draft to finish later, or issue it to send it to the supplier."
            onClose={onClose}
        >
            <div className="space-y-5">
                <div className="grid gap-4 md:grid-cols-2">
                    <Field label="Supplier" required error={errors.supplier_id} group>
                        <Combobox
                            name="Supplier"
                            items={suppliers}
                            value={supplierId}
                            onChange={(id) => {
                                setSupplierId(id);
                                if (id !== supplierId) setLines([blankLine()]);
                            }}
                            label={(s) => s.name}
                            detail={(s) => [s.code, `${s.products.length} product(s)`].filter(Boolean).join(' · ')}
                            placeholder="Search supplier…"
                        />
                    </Field>
                    <Field label="PO Number" hint="Assigned automatically">
                        <input value={draft?.po_number ?? nextPoNumber} readOnly className={`${fieldClass} bg-gray-50 font-mono dark:bg-gray-900/60`} />
                    </Field>
                    <Field label="Order Date" required error={errors.order_date}>
                        <input type="date" value={orderDate} onChange={(e) => setOrderDate(e.target.value)} className={fieldClass} />
                    </Field>
                    <Field label="Expected Delivery Date" required error={errors.expected_delivery_date}>
                        <input type="date" min={orderDate} value={expected} onChange={(e) => setExpected(e.target.value)} className={fieldClass} />
                    </Field>
                    <Field label="Payment Method" required error={errors.payment_method}>
                        <select value={method} onChange={(e) => setMethod(e.target.value as 'cash' | 'gcash')} className={fieldClass}>
                            <option value="cash">Cash</option>
                            <option value="gcash">GCash</option>
                        </select>
                    </Field>
                </div>

                <div>
                    <div className="mb-2 flex items-center justify-between">
                        <h4 className="text-sm font-semibold text-gray-800 dark:text-gray-100">Items</h4>
                        {errors.items && <span className="text-xs text-red-600">{errors.items}</span>}
                    </div>
                    {/* No overflow wrapper: the product search drops down below the row and must not be clipped. */}
                    <div className="rounded-lg border border-gray-200 dark:border-gray-700">
                        <table className="w-full text-sm">
                            <thead className="bg-gray-50 text-left text-xs font-semibold text-gray-500 uppercase dark:bg-gray-900/40 dark:text-gray-400">
                                <tr>
                                    <th className="px-3 py-2">Product</th>
                                    <th className="px-3 py-2">Type</th>
                                    <th className="w-24 px-3 py-2">Quantity</th>
                                    <th className="w-32 px-3 py-2">Unit Cost</th>
                                    <th className="w-32 px-3 py-2 text-right">Line Total</th>
                                    <th className="w-10 px-2 py-2" />
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                                {lines.map((l, i) => (
                                    <tr key={l.key} className="align-top">
                                        <td className="px-3 py-2">
                                            <Combobox
                                                name={`Product ${i + 1}`}
                                                items={products}
                                                value={l.product_id}
                                                disabled={!supplier}
                                                onChange={(id) => setLine(l.key, { product_id: id, price: products.find((p) => p.id === id)?.price ?? '' })}
                                                label={(p) => p.product_name}
                                                detail={(p) => `${peso(p.price)} · ${p.stock_quantity} in stock`}
                                                placeholder={supplier ? 'Search product…' : 'Choose a supplier first'}
                                            />
                                            {errors[`items.${i}.product_id`] && <span className="mt-1 block text-xs text-red-600">{errors[`items.${i}.product_id`]}</span>}
                                        </td>
                                        <td className="px-3 py-2">
                                            <select value={l.line_type} onChange={(e) => setLine(l.key, { line_type: e.target.value as LineType })} className={fieldClass}>
                                                {(Object.keys(LINE_TYPE_LABEL) as LineType[]).map((t) => (
                                                    <option key={t} value={t}>
                                                        {LINE_TYPE_LABEL[t]}
                                                    </option>
                                                ))}
                                            </select>
                                        </td>
                                        <td className="px-3 py-2">
                                            <input
                                                type="number"
                                                min={1}
                                                step={1}
                                                value={l.quantity}
                                                onChange={(e) => setLine(l.key, { quantity: e.target.value === '' ? '' : Math.max(0, Math.floor(Number(e.target.value))) })}
                                                className={fieldClass}
                                            />
                                            {errors[`items.${i}.quantity`] && <span className="mt-1 block text-xs text-red-600">{errors[`items.${i}.quantity`]}</span>}
                                        </td>
                                        <td className="px-3 py-2">
                                            <input
                                                type="number"
                                                min={0}
                                                step="0.01"
                                                value={l.price}
                                                onChange={(e) => setLine(l.key, { price: e.target.value === '' ? '' : Number(e.target.value) })}
                                                className={fieldClass}
                                            />
                                        </td>
                                        <td className="px-3 py-2 pt-4 text-right font-medium whitespace-nowrap text-gray-900 dark:text-gray-100">{peso(lineTotal(l))}</td>
                                        <td className="px-2 py-2 pt-3">
                                            <button
                                                type="button"
                                                aria-label="Remove item"
                                                disabled={lines.length === 1}
                                                onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
                                                className="rounded p-1 text-red-500 hover:bg-red-50 disabled:opacity-30 dark:hover:bg-red-900/30"
                                            >
                                                <Trash2 className="h-4 w-4" />
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    <button
                        type="button"
                        onClick={() => setLines((ls) => [...ls, blankLine()])}
                        disabled={!supplier}
                        className="mt-2 inline-flex items-center gap-1 rounded-lg px-2 py-1 text-sm font-medium text-blue-600 hover:bg-blue-50 disabled:opacity-40 dark:text-blue-400 dark:hover:bg-blue-900/30"
                    >
                        <Plus className="h-4 w-4" /> Add Item
                    </button>
                    <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                        New Cylinders get their own Tank IDs when received. Refill Service refills tanks you already own — you choose which ones came back.
                    </p>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                    <Field label="Notes">
                        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={4} className={fieldClass} />
                    </Field>
                    <div className="space-y-2 rounded-lg bg-gray-50 p-4 text-sm dark:bg-gray-900/40">
                        <div className="flex justify-between">
                            <span className="text-gray-600 dark:text-gray-300">Subtotal</span>
                            <span className="font-medium">{peso(subtotal)}</span>
                        </div>
                        <div className="flex items-center justify-between gap-3">
                            <span className="text-gray-600 dark:text-gray-300">Additional charges (freight / delivery)</span>
                            <input
                                type="number"
                                min={0}
                                step="0.01"
                                value={charges}
                                onChange={(e) => setCharges(e.target.value === '' ? '' : Number(e.target.value))}
                                className={`${fieldClass} w-32 text-right`}
                                placeholder="0.00"
                            />
                        </div>
                        <div className="flex justify-between border-t border-gray-200 pt-2 text-base dark:border-gray-700">
                            <span className="font-semibold text-gray-900 dark:text-gray-100">Grand Total</span>
                            <span className="font-bold text-gray-900 dark:text-gray-100">{peso(grand)}</span>
                        </div>
                    </div>
                </div>

                <div className="flex flex-col-reverse gap-2 border-t border-gray-100 pt-4 sm:flex-row sm:justify-end dark:border-gray-700">
                    <button type="button" onClick={onClose} className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 dark:border-gray-600 dark:text-gray-200">
                        Cancel
                    </button>
                    <button
                        type="button"
                        disabled={!ready || !!busy}
                        onClick={() => submit(false)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-blue-200 bg-white px-4 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-50 dark:border-blue-800 dark:bg-gray-800 dark:text-blue-300"
                    >
                        <Save className="h-4 w-4" /> {busy === 'draft' ? 'Saving…' : 'Save Draft'}
                    </button>
                    <button
                        type="button"
                        disabled={!ready || !!busy}
                        onClick={() => submit(true)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                        <Send className="h-4 w-4" /> {busy === 'issue' ? 'Issuing…' : 'Issue Purchase Order'}
                    </button>
                </div>
            </div>
        </Dialog>
    );
}
