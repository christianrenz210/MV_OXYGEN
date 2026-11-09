import { Printer, Receipt, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';

/** RentalRequest::receipt(): the receipt for an online (or counter) rental once approved. */
export interface RentalReceiptData {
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
    balance: number;
    balance_note: string | null;
    payment_type: string;
    method: string;
    reference: string | null;
    source: string;
    issued_at: string;
}

const peso = (value: number) => new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', minimumFractionDigits: 2 }).format(value ?? 0);

/**
 * "View Receipt" and the receipt it opens, printable. The counter has always
 * issued one; the panel asked for a receipt on online orders too.
 */
export function RentalReceiptButton({ receipt, className = '' }: { receipt: RentalReceiptData | null | undefined; className?: string }) {
    const [open, setOpen] = useState(false);
    if (!receipt) return null;

    return (
        <>
            <button
                type="button"
                onClick={() => setOpen(true)}
                className={`inline-flex items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-700 transition-colors hover:bg-gray-50 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700 ${className}`}
            >
                <Receipt className="h-4 w-4" /> View Receipt
            </button>

            {open && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm" onClick={() => setOpen(false)}>
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-label="Rental receipt"
                        onClick={(e) => e.stopPropagation()}
                        className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl dark:bg-gray-800"
                    >
                        <div className="mb-4 flex items-start justify-between gap-3">
                            <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">Rental Receipt</h3>
                            <button type="button" onClick={() => setOpen(false)} className="text-gray-400 hover:text-gray-600" aria-label="Close">
                                <X className="h-5 w-5" />
                            </button>
                        </div>

                        <div id="report-print-area" className="space-y-3 text-sm text-gray-800 dark:text-gray-100">
                            <div className="text-center">
                                <p className="text-base font-bold">MV Oxygen Trading</p>
                                <p className="text-xs text-gray-500">
                                    {receipt.source} · Rental receipt · {receipt.issued_at}
                                </p>
                            </div>
                            <Row label="Rental No." value={<span className="font-semibold">{receipt.number}</span>} />
                            {receipt.tracking && <Row label="Tracking" value={receipt.tracking} />}
                            <Row label="Customer" value={receipt.customer ?? '—'} />
                            {receipt.contact && <Row label="Contact" value={receipt.contact} />}
                            {receipt.address && <Row label="Deliver to" value={<span className="text-right">{receipt.address}</span>} />}

                            <div className="rounded-lg bg-gray-50 p-3 dark:bg-gray-900/40">
                                {receipt.tanks.length > 0 ? (
                                    receipt.tanks.map((t) => (
                                        <div key={t.tank_id} className="flex justify-between">
                                            <span className="font-mono">{t.tank_id}</span>
                                            <span>{t.tank_type}</span>
                                        </div>
                                    ))
                                ) : (
                                    <div className="flex justify-between">
                                        <span>{receipt.tank_type}</span>
                                        <span>× {receipt.quantity}</span>
                                    </div>
                                )}
                            </div>

                            {receipt.start && receipt.due && <Row label="Rental period" value={`${receipt.start} – ${receipt.due}`} />}
                            {receipt.due && <Row label={<span className="font-semibold text-gray-800 dark:text-gray-100">Return by</span>} value={<span className="font-semibold">{receipt.due}</span>} />}

                            <div className="space-y-1 border-t pt-2 dark:border-gray-700">
                                {receipt.lines.map(([label, amount]) => (
                                    <div key={label} className="flex justify-between">
                                        <span>{label}</span>
                                        <span>{peso(amount)}</span>
                                    </div>
                                ))}
                                <div className="flex justify-between border-t pt-1 font-semibold dark:border-gray-700">
                                    <span>Total</span>
                                    <span>{peso(receipt.total)}</span>
                                </div>
                                <div className="flex justify-between">
                                    <span>
                                        Paid ({receipt.payment_type}, {receipt.method})
                                    </span>
                                    <span>{peso(receipt.paid)}</span>
                                </div>
                                <div className="flex justify-between font-bold">
                                    <span>Balance</span>
                                    <span className={receipt.balance > 0 ? 'text-amber-600 dark:text-amber-400' : ''}>{peso(receipt.balance)}</span>
                                </div>
                                {receipt.balance_note && <p className="text-xs text-amber-700 dark:text-amber-400">{receipt.balance_note}</p>}
                                {receipt.reference && <p className="text-xs text-gray-500">GCash reference {receipt.reference}</p>}
                            </div>
                            <p className="text-center text-xs text-gray-500">Thank you for renting with MV Oxygen Trading.</p>
                        </div>

                        <button
                            type="button"
                            onClick={() => window.print()}
                            className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 py-3 text-sm font-semibold text-white hover:bg-blue-700"
                        >
                            <Printer className="h-4 w-4" /> Print Receipt
                        </button>
                    </div>
                </div>
            )}
        </>
    );
}

function Row({ label, value }: { label: ReactNode; value: ReactNode }) {
    return (
        <div className="flex justify-between gap-4">
            <span className="text-gray-500 dark:text-gray-400">{label}</span>
            <span>{value}</span>
        </div>
    );
}
