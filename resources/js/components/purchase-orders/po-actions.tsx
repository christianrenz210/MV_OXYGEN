import type { Page } from '@inertiajs/core';
import { router, usePage } from '@inertiajs/react';
import { AlertTriangle, CheckCircle2, ImageUp, PackageCheck, Wallet, XCircle } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Dialog, Field, fieldClass, LINE_TYPE_LABEL, peso, type PoItem } from './shared';

/**
 * Receive Items (items 51–64), Record Payment (65–74) and Cancel PO (75–79).
 */

const nowLocal = () => {
    // A datetime-local value for "now" in Manila.
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date());
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
    return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`;
};

/** Close only when the server did not answer with an error message. */
const closeOnSuccess = (onClose: () => void) => (page: Page) => {
    if (!(page.props as { flash?: { error?: string | null } }).flash?.error) onClose();
};

export function ReceiveDialog({ poId, poNumber, onClose }: { poId: number; poNumber: string; onClose: () => void }) {
    const me = usePage<{ auth?: { user?: { name?: string } } }>().props.auth?.user?.name ?? 'You';
    const [items, setItems] = useState<PoItem[] | null>(null);
    const [qty, setQty] = useState<Record<number, number>>({});
    const [tanks, setTanks] = useState<Record<number, number[]>>({});
    const [receiptNo, setReceiptNo] = useState('');
    const [receivedAt, setReceivedAt] = useState(nowLocal());
    const [notes, setNotes] = useState('');
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        fetch(`/purchase-order/${poId}/receive-options`, { headers: { Accept: 'application/json' }, credentials: 'same-origin' })
            .then((r) => r.json())
            .then((d) => setItems(d.items ?? []))
            .catch(() => setItems([]));
    }, [poId]);

    const problems = useMemo(() => {
        const out: Record<number, string> = {};
        for (const i of items ?? []) {
            const q = qty[i.id] ?? 0;
            if (q > i.remaining) out[i.id] = `Only ${i.remaining} left to receive.`;
            else if (i.line_type === 'refill_service' && q > 0 && (tanks[i.id]?.length ?? 0) !== q) out[i.id] = `Choose ${q} tank(s) that came back refilled.`;
        }
        return out;
    }, [items, qty, tanks]);

    const total = Object.values(qty).reduce((a, b) => a + (b || 0), 0);
    const ready = receiptNo.trim() && total > 0 && Object.keys(problems).length === 0;

    const toggleTank = (itemId: number, tankId: number, max: number) =>
        setTanks((t) => {
            const cur = t[itemId] ?? [];
            if (cur.includes(tankId)) return { ...t, [itemId]: cur.filter((x) => x !== tankId) };
            return cur.length >= max ? t : { ...t, [itemId]: [...cur, tankId] };
        });

    const submit = () => {
        setBusy(true);
        router.post(
            `/purchase-order/${poId}/receive`,
            {
                delivery_receipt_no: receiptNo.trim(),
                received_at: receivedAt.replace('T', ' ') + ':00',
                notes,
                lines: (items ?? []).filter((i) => (qty[i.id] ?? 0) > 0).map((i) => ({ item_id: i.id, quantity: qty[i.id], tank_ids: tanks[i.id] ?? [] })),
            },
            { preserveScroll: true, onError: (e) => setErrors(e), onSuccess: closeOnSuccess(onClose), onFinish: () => setBusy(false) },
        );
    };

    return (
        <Dialog wide title={`Receive Items — ${poNumber}`} subtitle="Inventory changes only when you confirm this receipt." onClose={onClose}>
            <div className="space-y-5">
                <div className="grid gap-4 md:grid-cols-3">
                    <Field label="Delivery Receipt No." required error={errors.delivery_receipt_no}>
                        <input value={receiptNo} onChange={(e) => setReceiptNo(e.target.value)} className={fieldClass} placeholder="e.g. DR-10293" />
                    </Field>
                    <Field label="Date Received" error={errors.received_at}>
                        <input type="datetime-local" value={receivedAt} onChange={(e) => setReceivedAt(e.target.value)} className={fieldClass} />
                    </Field>
                    <Field label="Received By" hint="Recorded automatically">
                        <input value={me} readOnly className={`${fieldClass} bg-gray-50 dark:bg-gray-900/60`} />
                    </Field>
                </div>

                {items === null ? (
                    <p className="py-6 text-center text-sm text-gray-500">Loading items…</p>
                ) : (
                    <div className="space-y-3">
                        {items.map((i) => {
                            const q = qty[i.id] ?? 0;
                            return (
                                <div key={i.id} className={`rounded-lg border p-3 ${problems[i.id] ? 'border-red-300 dark:border-red-800' : 'border-gray-200 dark:border-gray-700'}`}>
                                    <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                                        <div className="min-w-[180px] flex-1">
                                            <p className="font-medium text-gray-900 dark:text-gray-100">{i.product_name}</p>
                                            <p className="text-xs text-gray-500 dark:text-gray-400">
                                                {LINE_TYPE_LABEL[i.line_type]} · ordered {i.quantity} · received {i.received} ·{' '}
                                                <strong className="text-gray-700 dark:text-gray-200">{i.remaining} remaining</strong>
                                            </p>
                                        </div>
                                        <label className="flex items-center gap-2 text-sm">
                                            <span className="text-gray-600 dark:text-gray-300">Receiving now</span>
                                            <input
                                                type="number"
                                                min={0}
                                                max={i.remaining}
                                                disabled={i.remaining === 0}
                                                value={q || ''}
                                                placeholder="0"
                                                onChange={(e) => {
                                                    const v = Math.max(0, Math.floor(Number(e.target.value) || 0));
                                                    setQty((s) => ({ ...s, [i.id]: v }));
                                                    setTanks((t) => ({ ...t, [i.id]: (t[i.id] ?? []).slice(0, v) }));
                                                }}
                                                className={`${fieldClass} w-24`}
                                            />
                                            <span className="text-xs text-gray-500">of {i.remaining}</span>
                                        </label>
                                    </div>
                                    {i.line_type === 'refill_service' && q > 0 && (
                                        <div className="mt-3">
                                            <p className="mb-1 text-xs font-medium text-gray-600 dark:text-gray-300">
                                                Which tanks came back refilled? ({tanks[i.id]?.length ?? 0} of {q} chosen)
                                            </p>
                                            {(i.tanks ?? []).length === 0 ? (
                                                <p className="text-xs text-amber-700 dark:text-amber-300">No {i.tank_type} tanks on record to refill.</p>
                                            ) : (
                                                <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto">
                                                    {(i.tanks ?? []).map((t) => {
                                                        const on = tanks[i.id]?.includes(t.id);
                                                        return (
                                                            <button
                                                                key={t.id}
                                                                type="button"
                                                                onClick={() => toggleTank(i.id, t.id, q)}
                                                                className={`rounded-md border px-2 py-1 font-mono text-xs ${
                                                                    on ? 'border-green-500 bg-green-50 text-green-800 dark:bg-green-900/30 dark:text-green-200' : 'border-gray-200 text-gray-700 hover:border-gray-400 dark:border-gray-600 dark:text-gray-300'
                                                                }`}
                                                                title={t.status}
                                                            >
                                                                {t.tank_id}
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            )}
                                        </div>
                                    )}
                                    {i.line_type === 'new_cylinders' && q > 0 && (
                                        <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">{q} new {i.tank_type} cylinder(s) will get their own Tank IDs.</p>
                                    )}
                                    {problems[i.id] && <p className="mt-2 text-xs text-red-600">{problems[i.id]}</p>}
                                </div>
                            );
                        })}
                    </div>
                )}

                <Field label="Notes">
                    <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className={fieldClass} />
                </Field>

                <div className="flex flex-col-reverse gap-2 border-t border-gray-100 pt-4 sm:flex-row sm:justify-end dark:border-gray-700">
                    <button type="button" onClick={onClose} className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 dark:border-gray-600 dark:text-gray-200">
                        Cancel
                    </button>
                    <button
                        type="button"
                        disabled={!ready || busy}
                        onClick={submit}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-50"
                    >
                        <PackageCheck className="h-4 w-4" /> {busy ? 'Saving…' : `Confirm Receipt (${total})`}
                    </button>
                </div>
            </div>
        </Dialog>
    );
}

export function PaymentDialog({
    po,
    today,
    onClose,
}: {
    po: {
        id: number;
        po_number: string;
        total_amount: number;
        amount_due: number;
        amount_paid: number;
        outstanding_balance: number;
        payment_method: 'cash' | 'gcash';
        supplier_payment_methods: ('cash' | 'gcash')[];
    };
    today: string;
    onClose: () => void;
}) {
    const [amount, setAmount] = useState<number | ''>(po.outstanding_balance);
    // Only the methods the supplier accepts.
    const methods = po.supplier_payment_methods.length ? po.supplier_payment_methods : (['cash', 'gcash'] as const);
    const [method, setMethod] = useState<'cash' | 'gcash'>(methods.includes(po.payment_method) ? po.payment_method : methods[0]);
    const [reference, setReference] = useState('');
    const [paidAt, setPaidAt] = useState(today);
    const [proof, setProof] = useState<File | null>(null);
    const [preview, setPreview] = useState<string | null>(null);
    const [notes, setNotes] = useState('');
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [busy, setBusy] = useState(false);

    const value = Number(amount) || 0;
    const tooMuch = value > po.outstanding_balance + 0.001;
    const ready = value > 0 && !tooMuch && paidAt && (method === 'cash' || reference.trim());

    const pick = (f: File | null) => {
        setProof(f);
        setPreview(f ? URL.createObjectURL(f) : null);
    };

    const submit = () => {
        setBusy(true);
        const data = new FormData();
        data.append('amount', String(value));
        data.append('payment_method', method);
        if (reference.trim()) data.append('reference_number', reference.trim());
        data.append('paid_at', paidAt);
        if (proof) data.append('proof', proof);
        if (notes.trim()) data.append('notes', notes.trim());
        router.post(`/purchase-order/${po.id}/payments`, data, {
            forceFormData: true,
            preserveScroll: true,
            onError: (e) => setErrors(e),
            onSuccess: closeOnSuccess(onClose),
            onFinish: () => setBusy(false),
        });
    };

    return (
        <Dialog
            title={`Record Payment — ${po.po_number}`}
            subtitle="The supplier is paid for what has arrived. Payment status updates from the recorded payments."
            onClose={onClose}
        >
            <div className="space-y-4">
                <div className="grid grid-cols-3 gap-2 rounded-lg bg-gray-50 p-3 text-center text-sm dark:bg-gray-900/40">
                    <div>
                        <p className="text-xs text-gray-500">Due for items received</p>
                        <p className="font-semibold">{peso(po.amount_due)}</p>
                        {po.amount_due < po.total_amount && <p className="text-[11px] text-gray-400">of {peso(po.total_amount)} ordered</p>}
                    </div>
                    <div>
                        <p className="text-xs text-gray-500">Paid</p>
                        <p className="font-semibold">{peso(po.amount_paid)}</p>
                    </div>
                    <div>
                        <p className="text-xs text-gray-500">Outstanding</p>
                        <p className="font-semibold text-red-600 dark:text-red-400">{peso(po.outstanding_balance)}</p>
                    </div>
                </div>
                <Field label="Payment Amount" required error={errors.amount || (tooMuch ? `More than the outstanding ${peso(po.outstanding_balance)}.` : undefined)}>
                    <input type="number" min={0.01} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value === '' ? '' : Number(e.target.value))} className={fieldClass} />
                </Field>
                <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Payment Method" required error={errors.payment_method}>
                        <select value={method} onChange={(e) => setMethod(e.target.value as 'cash' | 'gcash')} className={fieldClass}>
                            {methods.includes('cash') && <option value="cash">Cash</option>}
                            {methods.includes('gcash') && <option value="gcash">GCash</option>}
                        </select>
                    </Field>
                    <Field label="Payment Date" required error={errors.paid_at}>
                        <input type="date" max={today} value={paidAt} onChange={(e) => setPaidAt(e.target.value)} className={fieldClass} />
                    </Field>
                </div>
                <Field label="Payment Reference" required={method === 'gcash'} error={errors.reference_number} hint={method === 'gcash' ? 'The GCash reference number' : 'Official receipt or voucher no. (optional)'}>
                    <input value={reference} onChange={(e) => setReference(e.target.value)} className={fieldClass} />
                </Field>
                <Field label="Proof of Payment" error={errors.proof} hint="Optional photo or screenshot, up to 2 MB.">
                    <div className="flex items-center gap-3">
                        {preview ? (
                            <img src={preview} alt="Proof" className="h-16 w-16 rounded-lg border object-cover" />
                        ) : (
                            <span className="flex h-16 w-16 items-center justify-center rounded-lg border-2 border-dashed border-gray-300 text-gray-400 dark:border-gray-600">
                                <ImageUp className="h-6 w-6" />
                            </span>
                        )}
                        <input type="file" accept="image/*" onChange={(e) => pick(e.target.files?.[0] ?? null)} className="text-sm text-gray-600 file:mr-3 file:rounded-lg file:border-0 file:bg-gray-100 file:px-3 file:py-2 file:text-sm file:font-medium dark:text-gray-300 dark:file:bg-gray-700" />
                    </div>
                </Field>
                <Field label="Notes">
                    <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className={fieldClass} />
                </Field>
                <div className="flex flex-col-reverse gap-2 border-t border-gray-100 pt-4 sm:flex-row sm:justify-end dark:border-gray-700">
                    <button type="button" onClick={onClose} className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 dark:border-gray-600 dark:text-gray-200">
                        Cancel
                    </button>
                    <button
                        type="button"
                        disabled={!ready || busy}
                        onClick={submit}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                        <Wallet className="h-4 w-4" /> {busy ? 'Saving…' : 'Record Payment'}
                    </button>
                </div>
            </div>
        </Dialog>
    );
}

export function CancelDialog({ po, onClose }: { po: { id: number; po_number: string; status: string }; onClose: () => void }) {
    const [reason, setReason] = useState('');
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [busy, setBusy] = useState(false);

    const submit = () => {
        setBusy(true);
        router.post(`/purchase-order/${po.id}/cancel`, { reason: reason.trim() }, {
            preserveScroll: true,
            onError: (e) => setErrors(e),
            onSuccess: closeOnSuccess(onClose),
            onFinish: () => setBusy(false),
        });
    };

    return (
        <Dialog title={`Cancel PO ${po.po_number}`} onClose={onClose}>
            <div className="space-y-4">
                <p className="flex gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-900/30 dark:text-amber-200">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                        The purchase order is kept and marked <strong>Cancelled</strong> — it is never deleted.
                        {po.status === 'awaiting_delivery' ? ' The supplier’s reserved stock is returned and the supplier is notified.' : ''}
                    </span>
                </p>
                <Field label="Reason for cancelling" required error={errors.reason}>
                    <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} className={fieldClass} placeholder="e.g. Supplier cannot deliver before our stock runs out" />
                </Field>
                <div className="flex flex-col-reverse gap-2 border-t border-gray-100 pt-4 sm:flex-row sm:justify-end dark:border-gray-700">
                    <button type="button" onClick={onClose} className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 dark:border-gray-600 dark:text-gray-200">
                        <CheckCircle2 className="h-4 w-4" /> Keep PO
                    </button>
                    <button
                        type="button"
                        disabled={reason.trim().length < 5 || busy}
                        onClick={submit}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                    >
                        <XCircle className="h-4 w-4" /> {busy ? 'Cancelling…' : 'Cancel PO'}
                    </button>
                </div>
            </div>
        </Dialog>
    );
}

/** Close Short: part of the order arrived and the rest will not come. */
export function CloseShortDialog({
    po,
    onClose,
}: {
    po: { id: number; po_number: string; items_count: number; received_count: number; amount_due: number; total_amount: number };
    onClose: () => void;
}) {
    const [reason, setReason] = useState('');
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [busy, setBusy] = useState(false);

    const submit = () => {
        setBusy(true);
        router.post(`/purchase-order/${po.id}/close-short`, { reason: reason.trim() }, {
            preserveScroll: true,
            onError: (e) => setErrors(e),
            onSuccess: closeOnSuccess(onClose),
            onFinish: () => setBusy(false),
        });
    };

    return (
        <Dialog title={`Close Short — ${po.po_number}`} onClose={onClose}>
            <div className="space-y-4">
                <p className="flex gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-900/30 dark:text-amber-200">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                        {po.received_count} of {po.items_count} units arrived. Closing short ends the order there: the{' '}
                        {po.items_count - po.received_count} not delivered go back to the supplier’s stock, and the PO total becomes{' '}
                        <strong>{peso(po.amount_due)}</strong> (was {peso(po.total_amount)}) — what is owed for what arrived.
                    </span>
                </p>
                <Field label="Reason" required error={errors.reason}>
                    <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} className={fieldClass} placeholder="e.g. Supplier ran out of cylinders" />
                </Field>
                <div className="flex flex-col-reverse gap-2 border-t border-gray-100 pt-4 sm:flex-row sm:justify-end dark:border-gray-700">
                    <button type="button" onClick={onClose} className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 dark:border-gray-600 dark:text-gray-200">
                        Keep waiting
                    </button>
                    <button
                        type="button"
                        disabled={reason.trim().length < 5 || busy}
                        onClick={submit}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                    >
                        {busy ? 'Closing…' : 'Close Short'}
                    </button>
                </div>
            </div>
        </Dialog>
    );
}
