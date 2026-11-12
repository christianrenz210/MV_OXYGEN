import { ReceiptPaper, ReceiptRow, ReceiptRule } from '@/components/cashier/receipt-paper';
import { Receipt } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

/** RentalRequest::receipt(): available from submission onwards. */
export interface RentalReceiptData {
    title: string;
    request_status: string;
    number: string;
    tracking: string | null;
    customer: string | null;
    contact: string | null;
    address: string | null;
    tank_type: string;
    quantity: number;
    tanks: { tank_id: string; tank_type: string }[];
    start: string | null;
    due: string | null;
    lines: [string, number][];
    total: number;
    paid: number;
    payment_due: number;
    payment_pending: number;
    payment_status: string;
    balance: number;
    balance_note: string | null;
    payment_type: string;
    method: string;
    reference: string | null;
    source: string;
    issued_at: string;
}

const peso = (value: number) => new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', minimumFractionDigits: 2 }).format(value ?? 0);

export function RentalReceiptButton({ receipt, className = '', autoOpen = false }: {
    receipt: RentalReceiptData | null | undefined;
    className?: string;
    autoOpen?: boolean;
}) {
    const [open, setOpen] = useState(autoOpen);
    const trigger = useRef<HTMLButtonElement>(null);

    useEffect(() => {
        if (autoOpen) setOpen(true);
    }, [autoOpen, receipt?.number]);

    useEffect(() => {
        if (!open) return;
        const closeOnEscape = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                setOpen(false);
                trigger.current?.focus();
            }
        };
        window.addEventListener('keydown', closeOnEscape);
        return () => window.removeEventListener('keydown', closeOnEscape);
    }, [open]);

    if (!receipt) return null;

    return (
        <>
            <button
                ref={trigger}
                type="button"
                onClick={() => setOpen(true)}
                className={`inline-flex items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-700 transition-colors hover:bg-gray-50 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700 ${className}`}
            >
                <Receipt className="h-4 w-4" /> View Receipt
            </button>

            {open && (
                <ReceiptPaper
                    title={receipt.title}
                    number={receipt.number}
                    issuedAt={receipt.issued_at}
                    cashier={null}
                    onClose={() => {
                        setOpen(false);
                        trigger.current?.focus();
                    }}
                >
                    <div className="space-y-1">
                        <ReceiptRow label="Source" value={receipt.source} />
                        <ReceiptRow label="Request status" value={receipt.request_status} strong />
                        {receipt.tracking && <ReceiptRow label="Tracking" value={<span className="break-all font-mono">{receipt.tracking}</span>} />}
                        <ReceiptRow label="Customer" value={receipt.customer ?? '—'} />
                        {receipt.contact && <ReceiptRow label="Contact" value={receipt.contact} />}
                        {receipt.address && <ReceiptRow label="Fulfillment" value={receipt.address} />}
                    </div>

                    <ReceiptRule />
                    <ReceiptRow label={receipt.tank_type} value={`× ${receipt.quantity}`} strong />
                    {receipt.tanks.map((tank) => <ReceiptRow key={tank.tank_id} label="Tank ID" value={tank.tank_id} />)}
                    {receipt.start && receipt.due && <ReceiptRow label="Rental period" value={`${receipt.start} – ${receipt.due}`} />}
                    {receipt.due && <ReceiptRow label="Return by" value={receipt.due} strong />}

                    <ReceiptRule />
                    <div className="space-y-1">
                        {receipt.lines.map(([label, amount]) => <ReceiptRow key={label} label={label} value={peso(amount)} />)}
                        <ReceiptRow label={receipt.payment_type === 'Deposit' ? 'Quoted total' : 'Total'} value={peso(receipt.total)} strong />
                    </div>

                    <ReceiptRule />
                    <div className="space-y-1">
                        <ReceiptRow label="Payment" value={`${receipt.payment_type} · ${receipt.method}`} />
                        <ReceiptRow label="Payment status" value={receipt.payment_status} strong />
                        <ReceiptRow label="Paid" value={peso(receipt.paid)} />
                        {receipt.payment_due > 0 && <ReceiptRow label="Cash to pay" value={peso(receipt.payment_due)} strong />}
                        {receipt.payment_pending > 0 && <ReceiptRow label="Submitted for verification" value={peso(receipt.payment_pending)} strong />}
                        <ReceiptRow
                            label={receipt.payment_due > 0 || receipt.payment_pending > 0 ? 'Balance after this payment' : 'Balance'}
                            value={peso(receipt.balance)}
                            strong
                        />
                        {receipt.balance_note && <p className="pt-1 text-xs text-gray-600">{receipt.balance_note}</p>}
                        {receipt.reference && <ReceiptRow label="GCash reference" value={<span className="break-all">{receipt.reference}</span>} />}
                    </div>
                    {receipt.request_status === 'Pending review' && (
                        <p className="mt-3 rounded border border-gray-200 p-2 text-xs text-gray-600">
                            Your request has been submitted and is awaiting approval. Check Track Delivery for updates.
                        </p>
                    )}
                </ReceiptPaper>
            )}
        </>
    );
}
