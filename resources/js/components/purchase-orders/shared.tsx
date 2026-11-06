import { usePage } from '@inertiajs/react';
import { X } from 'lucide-react';
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { showAlert } from '@/lib/toast';

/** Section H — shared types and small pieces for the Purchase Orders pages. */

export type FulfillmentStatus = 'draft' | 'awaiting_delivery' | 'partially_received' | 'fully_received' | 'closed' | 'cancelled';
export type PaymentStatus = 'unpaid' | 'partial_paid' | 'paid';
export type LineType = 'new_cylinders' | 'refill_service';

export interface PoLine {
    product_id: number;
    line_type: LineType;
    quantity: number;
    price: number;
}

export interface PoRow {
    id: number;
    po_number: string;
    supplier_id: number;
    supplier_name: string;
    order_date: string;
    expected_delivery_date: string;
    expected_label: string;
    overdue_days: number;
    payment_method: 'cash' | 'gcash';
    subtotal: number;
    additional_charges: number;
    total_amount: number;
    amount_paid: number;
    /** Owed so far: what has arrived plus charges, not the whole order. */
    amount_due: number;
    outstanding_balance: number;
    /** The payment methods this supplier accepts. */
    status: FulfillmentStatus;
    status_label: string;
    payment_status: PaymentStatus;
    payment_label: string;
    items_count: number;
    received_count: number;
    shipped: boolean;
    notes: string | null;
    can_receive: boolean;
    can_pay: boolean;
    can_cancel: boolean;
    can_close_short: boolean;
    created_at: string;
    lines: PoLine[];
}

export interface SupplierOption {
    id: number;
    name: string;
    code: string | null;
    products: { id: number; product_name: string; price: number; stock_quantity: number; unit: string | null }[];
}

export interface PoItem {
    id: number;
    product_name: string;
    line_type: LineType;
    quantity: number;
    received: number;
    remaining: number;
    price: number;
    total: number;
    tank_type: string;
    tanks?: { id: number; tank_id: string; status: string }[];
}

export const peso = (n: number) => new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', minimumFractionDigits: 2 }).format(n || 0);

export const LINE_TYPE_LABEL: Record<LineType, string> = {
    new_cylinders: 'New Cylinders',
    refill_service: 'Refill Service',
};

const FULFILLMENT_TONE: Record<FulfillmentStatus, string> = {
    draft: 'bg-gray-100 text-gray-700 ring-gray-200 dark:bg-gray-700 dark:text-gray-200 dark:ring-gray-600',
    awaiting_delivery: 'bg-blue-50 text-blue-700 ring-blue-200 dark:bg-blue-900/30 dark:text-blue-300 dark:ring-blue-800',
    partially_received: 'bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:ring-amber-800',
    fully_received: 'bg-green-50 text-green-700 ring-green-200 dark:bg-green-900/30 dark:text-green-300 dark:ring-green-800',
    closed: 'bg-emerald-100 text-emerald-800 ring-emerald-200 dark:bg-emerald-900/40 dark:text-emerald-300 dark:ring-emerald-800',
    cancelled: 'bg-red-50 text-red-700 ring-red-200 dark:bg-red-900/30 dark:text-red-300 dark:ring-red-800',
};

const PAYMENT_TONE: Record<PaymentStatus, string> = {
    unpaid: 'bg-red-50 text-red-700 ring-red-200 dark:bg-red-900/30 dark:text-red-300 dark:ring-red-800',
    partial_paid: 'bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:ring-amber-800',
    paid: 'bg-green-50 text-green-700 ring-green-200 dark:bg-green-900/30 dark:text-green-300 dark:ring-green-800',
};

export function FulfillmentChip({ status, label }: { status: FulfillmentStatus; label: string }) {
    return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ${FULFILLMENT_TONE[status]}`}>{label}</span>;
}

export function PaymentChip({ status, label }: { status: PaymentStatus; label: string }) {
    return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ${PAYMENT_TONE[status]}`}>{label}</span>;
}

/** Received / Ordered, e.g. 4/6 — never more than ordered. */
export function Progress({ received, ordered }: { received: number; ordered: number }) {
    const pct = ordered > 0 ? Math.min(100, Math.round((received / ordered) * 100)) : 0;
    return (
        <div className="min-w-[90px]">
            <div className="flex justify-between text-xs text-gray-600 dark:text-gray-300">
                <span className="font-medium">
                    {received}/{ordered}
                </span>
                <span>{pct}%</span>
            </div>
            <div className="mt-1 h-1.5 rounded-full bg-gray-100 dark:bg-gray-700">
                <div className={`h-1.5 rounded-full ${pct === 100 ? 'bg-green-500' : 'bg-blue-500'}`} style={{ width: `${pct}%` }} />
            </div>
        </div>
    );
}

/**
 * Dialog shell rendered on document.body, so no sticky or overflow parent can
 * trap it under other content.
 */
export function Dialog({ title, subtitle, onClose, children, wide = false }: { title: string; subtitle?: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

    return createPortal(
        <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
            <div className={`max-h-[92vh] w-full ${wide ? 'max-w-4xl' : 'max-w-lg'} overflow-y-auto rounded-xl bg-white shadow-2xl dark:bg-gray-800`}>
                <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-gray-100 bg-white px-6 py-4 dark:border-gray-700 dark:bg-gray-800">
                    <div>
                        <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">{title}</h3>
                        {subtitle && <p className="mt-0.5 text-sm text-gray-500 dark:text-gray-400">{subtitle}</p>}
                    </div>
                    <button type="button" onClick={onClose} aria-label="Close" className="rounded p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200">
                        <X className="h-5 w-5" />
                    </button>
                </div>
                <div className="px-6 py-5">{children}</div>
            </div>
        </div>,
        document.body,
    );
}

export const fieldClass =
    'w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none disabled:bg-gray-50 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100';

/**
 * A labelled form field. `group` renders a <div> instead of a <label>: a label
 * around a button (the searchable pickers) would hijack its name and clicks.
 */
export function Field({ label, required, error, hint, group, children }: { label: string; required?: boolean; error?: string; hint?: string; group?: boolean; children: React.ReactNode }) {
    const Tag = group ? 'div' : 'label';
    return (
        <Tag className="block">
            <span className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">
                {label} {required && <span className="text-red-500">*</span>}
            </span>
            {children}
            {hint && !error && <span className="mt-1 block text-xs text-gray-500 dark:text-gray-400">{hint}</span>}
            {error && <span className="mt-1 block text-xs text-red-600">{error}</span>}
        </Tag>
    );
}

/** Server flash messages as toasts (success / error). */
export function useFlashToasts() {
    const flash = usePage<{ flash?: { success?: string | null; error?: string | null } }>().props.flash;
    useEffect(() => {
        if (flash?.success) showAlert('Done', flash.success, 'success');
        if (flash?.error) showAlert('Could not continue', flash.error, 'error');
    }, [flash?.success, flash?.error]);
}
