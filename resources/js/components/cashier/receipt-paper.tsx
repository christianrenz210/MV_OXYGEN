import { BUSINESS_CONTACT } from '@/lib/business-contact';
import { Printer, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * The till's receipt: one 80 mm slip for rentals and refills. It is white
 * paper in either theme, and it sits directly under <body> so printing can
 * drop the page behind it (`.receipt-overlay` in app.css) and give one slip
 * instead of a slip followed by blank sheets.
 */
export function ReceiptPaper({ title, number, issuedAt, cashier, onClose, children }: {
    title: string;
    number: string;
    issuedAt: string;
    cashier: string | null;
    onClose: () => void;
    children: ReactNode;
}) {
    return createPortal(
        <div className="receipt-overlay fixed inset-0 z-50 overflow-y-auto bg-black/40 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={title}>
            <div className="receipt-frame mx-auto flex min-h-full w-full max-w-[340px] flex-col justify-center gap-3">
                <div className="receipt-paper rounded-sm bg-white px-5 py-6 text-[13px] leading-snug text-gray-900 shadow-2xl">
                    <div className="text-center">
                        <img src="/images/mv-oxygen-logo.png" alt="" className="mx-auto mb-2 h-12 w-12" />
                        <p className="text-base font-bold">{BUSINESS_CONTACT.name}</p>
                        <p className="text-[11px] text-gray-600">{BUSINESS_CONTACT.address}</p>
                        <p className="text-[11px] text-gray-600">{BUSINESS_CONTACT.phone}</p>
                    </div>

                    <div className="my-3 border-y border-gray-900 py-1.5 text-center">
                        <p className="text-sm font-bold uppercase tracking-[0.2em]">{title}</p>
                        <p className="font-mono text-xs">{number}</p>
                    </div>

                    {children}

                    <ReceiptRule />
                    <ReceiptRow label="Date" value={issuedAt} />
                    {cashier && <ReceiptRow label="Cashier" value={cashier} />}
                    <p className="mt-4 text-center text-sm font-semibold">Thank you!</p>
                    <p className="text-center text-[11px] text-gray-600">Please keep this receipt.</p>
                </div>

                <div className="no-print flex gap-2">
                    <button
                        type="button"
                        onClick={() => window.print()}
                        className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
                    >
                        <Printer className="h-4 w-4" /> Print Receipt
                    </button>
                    <button
                        type="button"
                        onClick={onClose}
                        className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-100"
                    >
                        <X className="h-4 w-4" /> Close
                    </button>
                </div>
            </div>
        </div>,
        document.body,
    );
}

export function ReceiptRow({ label, value, strong = false }: { label: ReactNode; value: ReactNode; strong?: boolean }) {
    return (
        <div className={`flex justify-between gap-4 ${strong ? 'text-sm font-bold' : ''}`}>
            <span className={strong ? '' : 'text-gray-600'}>{label}</span>
            <span className="text-right tabular-nums">{value}</span>
        </div>
    );
}

export function ReceiptRule() {
    return <div className="my-2.5 border-t border-dashed border-gray-400" />;
}
