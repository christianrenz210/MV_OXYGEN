import { LINE_TYPE_LABEL, peso, type PoItem, type PoRow } from '@/components/purchase-orders/shared';
import { Head, Link } from '@inertiajs/react';
import { ArrowLeft, Printer } from 'lucide-react';

/**
 * Printable PO (items 82–83): business, supplier, PO no., items, qty, unit
 * price, totals, delivery date and terms. "Print / Save as PDF" uses the
 * browser's print window, which can save a PDF.
 */

interface Props {
    po: PoRow & {
        order_label: string;
        issued_at: string | null;
        is_draft: boolean;
        supplier: { name: string | null; code: string | null; plant: string | null; address: string | null; contact_person: string | null; contact_number: string | null; email: string | null };
    };
    items: PoItem[];
    business: { name: string; address: string };
}

export default function PurchaseOrderPrint({ po, items, business }: Props) {
    return (
        <>
            <Head title={`${po.po_number} - Purchase Order`} />
            <style>{`@media print { .no-print { display: none !important; } body { background: #fff !important; } @page { margin: 16mm; } }`}</style>

            <div className="min-h-screen bg-gray-100 py-6 print:bg-white print:py-0">
                <div className="no-print mx-auto mb-4 flex max-w-3xl items-center justify-between px-4">
                    <Link href={`/purchase-order/${po.id}`} className="inline-flex items-center gap-1 text-sm text-gray-600 hover:text-gray-900">
                        <ArrowLeft className="h-4 w-4" /> Back to {po.po_number}
                    </Link>
                    <button
                        type="button"
                        onClick={() => window.print()}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
                    >
                        <Printer className="h-4 w-4" /> Print / Save as PDF
                    </button>
                </div>

                <article className="mx-auto max-w-3xl bg-white p-10 text-[13px] leading-relaxed text-gray-900 shadow print:max-w-none print:p-0 print:shadow-none">
                    <header className="flex items-start justify-between border-b-2 border-gray-900 pb-4">
                        <div>
                            <h1 className="text-xl font-bold">{business.name}</h1>
                            <p className="text-gray-600">{business.address}</p>
                        </div>
                        <div className="text-right">
                            <p className="text-2xl font-bold tracking-wide">PURCHASE ORDER</p>
                            <p className="font-mono text-base">{po.po_number}</p>
                            {po.is_draft && <p className="mt-1 inline-block border border-gray-500 px-2 text-xs font-semibold text-gray-600">DRAFT — NOT ISSUED</p>}
                        </div>
                    </header>

                    <section className="mt-5 grid grid-cols-2 gap-6">
                        <div>
                            <p className="mb-1 text-[11px] font-semibold tracking-wide text-gray-500 uppercase">Supplier</p>
                            <p className="font-semibold">{po.supplier.name}</p>
                            {po.supplier.code && <p>Supplier code: {po.supplier.code}</p>}
                            {po.supplier.plant && <p>Plant: {po.supplier.plant}</p>}
                            {po.supplier.address && <p>{po.supplier.address}</p>}
                            {po.supplier.contact_person && <p>Attn: {po.supplier.contact_person}</p>}
                            {(po.supplier.contact_number || po.supplier.email) && <p>{[po.supplier.contact_number, po.supplier.email].filter(Boolean).join(' · ')}</p>}
                        </div>
                        <div>
                            <p className="mb-1 text-[11px] font-semibold tracking-wide text-gray-500 uppercase">Order</p>
                            <table className="w-full">
                                <tbody>
                                    <tr>
                                        <td className="pr-3 text-gray-600">Order date</td>
                                        <td>{po.order_label}</td>
                                    </tr>
                                    <tr>
                                        <td className="pr-3 text-gray-600">Expected delivery</td>
                                        <td className="font-semibold">{po.expected_label}</td>
                                    </tr>
                                    <tr>
                                        <td className="pr-3 text-gray-600">Payment method</td>
                                        <td>{po.payment_method === 'gcash' ? 'GCash' : 'Cash'}</td>
                                    </tr>
                                    {po.issued_at && (
                                        <tr>
                                            <td className="pr-3 text-gray-600">Issued</td>
                                            <td>{po.issued_at}</td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </section>

                    <table className="mt-6 w-full border-collapse">
                        <thead>
                            <tr className="border-y border-gray-900 text-left text-[11px] tracking-wide uppercase">
                                <th className="py-2 pr-2">#</th>
                                <th className="py-2 pr-2">Item</th>
                                <th className="py-2 pr-2">Type</th>
                                <th className="py-2 pr-2 text-right">Qty</th>
                                <th className="py-2 pr-2 text-right">Unit Price</th>
                                <th className="py-2 text-right">Total</th>
                            </tr>
                        </thead>
                        <tbody>
                            {items.map((i, k) => (
                                <tr key={i.id} className="border-b border-gray-200">
                                    <td className="py-2 pr-2">{k + 1}</td>
                                    <td className="py-2 pr-2 font-medium">{i.product_name}</td>
                                    <td className="py-2 pr-2">{LINE_TYPE_LABEL[i.line_type]}</td>
                                    <td className="py-2 pr-2 text-right">{i.quantity}</td>
                                    <td className="py-2 pr-2 text-right">{peso(i.price)}</td>
                                    <td className="py-2 text-right">{peso(i.total)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>

                    <div className="mt-3 ml-auto w-64 space-y-1">
                        <div className="flex justify-between">
                            <span className="text-gray-600">Subtotal</span>
                            <span>{peso(po.subtotal)}</span>
                        </div>
                        <div className="flex justify-between">
                            <span className="text-gray-600">Additional charges</span>
                            <span>{peso(po.additional_charges)}</span>
                        </div>
                        <div className="flex justify-between border-t border-gray-900 pt-1 text-base font-bold">
                            <span>Grand Total</span>
                            <span>{peso(po.total_amount)}</span>
                        </div>
                    </div>

                    <section className="mt-8">
                        <p className="mb-1 text-[11px] font-semibold tracking-wide text-gray-500 uppercase">Terms</p>
                        <ol className="list-decimal space-y-0.5 pl-5 text-gray-700">
                            <li>Deliver to {business.name}, {business.address}, on or before {po.expected_label}.</li>
                            <li>Quote {po.po_number} on the delivery receipt and invoice.</li>
                            <li>Only the quantities ordered above are accepted; partial deliveries are recorded as received.</li>
                            <li>Payment by {po.payment_method === 'gcash' ? 'GCash' : 'cash'} against delivered items.</li>
                        </ol>
                        {po.notes && <p className="mt-3 text-gray-700">Notes: {po.notes}</p>}
                    </section>

                    <footer className="mt-14 grid grid-cols-2 gap-10">
                        <div>
                            <div className="border-t border-gray-900 pt-1 text-center text-xs text-gray-600">Prepared / Approved by — {business.name}</div>
                        </div>
                        <div>
                            <div className="border-t border-gray-900 pt-1 text-center text-xs text-gray-600">Received by — {po.supplier.name}</div>
                        </div>
                    </footer>
                </article>
            </div>
        </>
    );
}
