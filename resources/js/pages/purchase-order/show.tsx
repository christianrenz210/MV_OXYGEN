import { Breadcrumbs } from '@/components/breadcrumbs';
import ConfirmModal from '@/components/confirm-modal';
import { CancelDialog, CloseShortDialog, PaymentDialog, ReceiveDialog } from '@/components/purchase-orders/po-actions';
import { PoFormDialog } from '@/components/purchase-orders/po-form-dialog';
import { FulfillmentChip, LINE_TYPE_LABEL, PaymentChip, peso, Progress, useFlashToasts, type PoItem, type PoRow, type SupplierOption } from '@/components/purchase-orders/shared';
import AppLayout from '@/layouts/app-layout';
import { type BreadcrumbItem } from '@/types';
import { Head, Link, router } from '@inertiajs/react';
import { AlertTriangle, ArrowLeft, Ban, History, Image, PackageCheck, Pencil, Printer, Send, Truck, Wallet, XCircle } from 'lucide-react';
import { useState } from 'react';

interface Details extends PoRow {
    issued_at: string | null;
    shipped_at: string | null;
    closed_at: string | null;
    cancelled_at: string | null;
    cancel_reason: string | null;
    order_label: string;
    created_by: string | null;
    is_draft: boolean;
    supplier: { name: string | null; code: string | null; plant: string | null; address: string | null; contact_person: string | null; contact_number: string | null; email: string | null };
}

interface Receipt {
    id: number;
    delivery_receipt_no: string;
    received_at: string;
    received_by: string;
    notes: string | null;
    lines: { product_name: string; line_type: 'new_cylinders' | 'refill_service'; quantity: number; tank_ids: string[] }[];
}

interface Payment {
    id: number;
    amount: number;
    payment_method: string;
    reference_number: string | null;
    paid_at: string;
    recorded_by: string;
    notes: string | null;
    proof_url: string | null;
}

interface Activity {
    id: number;
    action: string;
    user: string;
    at: string;
    old_value: string | null;
    new_value: string | null;
    reason: string | null;
}

interface Props {
    po: Details;
    items: PoItem[];
    receipts: Receipt[];
    payments: Payment[];
    activity: Activity[];
    suppliers: SupplierOption[];
    today: string;
}

export default function PurchaseOrderShow({ po, items, receipts, payments, activity, suppliers, today }: Props) {
    useFlashToasts();
    const [editing, setEditing] = useState(false);
    const [issuing, setIssuing] = useState(false);
    const [receiving, setReceiving] = useState(false);
    const [paying, setPaying] = useState(false);
    const [cancelling, setCancelling] = useState(false);
    const [closingShort, setClosingShort] = useState(false);

    const breadcrumbs: BreadcrumbItem[] = [
        { title: 'Dashboard', href: '/dashboard' },
        { title: 'Purchase Orders', href: '/purchase-order' },
        { title: po.po_number, href: `/purchase-order/${po.id}` },
    ];

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title={`${po.po_number} - Purchase Orders`} />

            <div className="space-y-6 p-4 sm:p-6">
                <Breadcrumbs breadcrumbs={breadcrumbs} />

                {/* Header */}
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div>
                        <Link href="/purchase-order" className="mb-2 inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-700 dark:text-gray-400">
                            <ArrowLeft className="h-4 w-4" /> Purchase Orders
                        </Link>
                        <div className="flex flex-wrap items-center gap-2">
                            <h1 className="text-2xl font-bold text-gray-900 sm:text-3xl dark:text-gray-100">{po.po_number}</h1>
                            <FulfillmentChip status={po.status} label={po.status_label} />
                            {!po.is_draft && po.status !== 'cancelled' && <PaymentChip status={po.payment_status} label={po.payment_label} />}
                        </div>
                        <p className="mt-1 text-gray-600 dark:text-gray-400">
                            {po.supplier_name}
                            {po.supplier.code ? ` · ${po.supplier.code}` : ''}
                        </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        {po.is_draft && (
                            <>
                                <Btn tone="gray" onClick={() => setEditing(true)} icon={<Pencil className="h-4 w-4" />}>
                                    Edit Draft
                                </Btn>
                                <Btn tone="blue" solid onClick={() => setIssuing(true)} icon={<Send className="h-4 w-4" />}>
                                    Issue Purchase Order
                                </Btn>
                            </>
                        )}
                        {po.can_receive && (
                            <Btn tone="green" solid onClick={() => setReceiving(true)} icon={<PackageCheck className="h-4 w-4" />}>
                                Receive Items
                            </Btn>
                        )}
                        {po.can_pay && (
                            <Btn tone="blue" onClick={() => setPaying(true)} icon={<Wallet className="h-4 w-4" />}>
                                Record Payment
                            </Btn>
                        )}
                        <a
                            href={`/purchase-order/${po.id}/print`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200"
                        >
                            <Printer className="h-4 w-4" /> Print PO / Download PDF
                        </a>
                        {po.can_close_short && (
                            <Btn tone="red" onClick={() => setClosingShort(true)} icon={<Ban className="h-4 w-4" />}>
                                Close Short
                            </Btn>
                        )}
                        {po.can_cancel && (
                            <Btn tone="red" onClick={() => setCancelling(true)} icon={<XCircle className="h-4 w-4" />}>
                                Cancel PO
                            </Btn>
                        )}
                    </div>
                </div>

                {/* Banners */}
                {po.overdue_days > 0 && (
                    <Banner tone="red" icon={<AlertTriangle className="h-4 w-4" />}>
                        Overdue by {po.overdue_days} {po.overdue_days === 1 ? 'day' : 'days'} — expected {po.expected_label} and not fully received.
                    </Banner>
                )}
                {po.status === 'cancelled' && (
                    <Banner tone="red" icon={<Ban className="h-4 w-4" />}>
                        Cancelled {po.cancelled_at}. Reason: {po.cancel_reason}
                    </Banner>
                )}
                {po.shipped_at && po.status === 'awaiting_delivery' && (
                    <Banner tone="violet" icon={<Truck className="h-4 w-4" />}>
                        Shipped by the supplier on {po.shipped_at}.
                    </Banner>
                )}
                {po.is_draft && (
                    <Banner tone="gray" icon={<Pencil className="h-4 w-4" />}>
                        This is a draft. Nothing has been sent to the supplier and nothing is reserved until you issue it.
                    </Banner>
                )}

                {/* Info + financials */}
                <div className="grid gap-6 lg:grid-cols-3">
                    <Card title="Purchase Order Information" className="lg:col-span-2">
                        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                            <Info label="Supplier" value={po.supplier.name} sub={[po.supplier.plant && `Plant: ${po.supplier.plant}`, po.supplier.contact_person, po.supplier.contact_number].filter(Boolean).join(' · ')} />
                            <Info label="Order Date" value={po.order_label} />
                            <Info label="Expected Delivery" value={po.expected_label} />
                            <Info label="Payment Method" value={po.payment_method === 'gcash' ? 'GCash' : 'Cash'} />
                            <Info label="Issued" value={po.issued_at ?? 'Not yet (draft)'} />
                            <Info label="Created By" value={po.created_by ?? '—'} />
                            {po.closed_at && <Info label="Closed" value={po.closed_at} />}
                            {po.notes && <Info label="Notes" value={po.notes} />}
                        </dl>
                        <div className="mt-4 max-w-xs">
                            <p className="mb-1 text-xs font-medium text-gray-500">Received / Ordered</p>
                            <Progress received={po.received_count} ordered={po.items_count} />
                        </div>
                    </Card>
                    <Card title="Financials">
                        <dl className="space-y-2 text-sm">
                            <Row label="Subtotal" value={peso(po.subtotal)} />
                            <Row label="Additional charges" value={peso(po.additional_charges)} />
                            <Row label="Grand Total" value={peso(po.total_amount)} strong />
                            <Row label="Amount Paid" value={peso(po.amount_paid)} />
                            <Row label="Outstanding Balance" value={peso(po.outstanding_balance)} strong red={po.outstanding_balance > 0 && !po.is_draft && po.status !== 'cancelled'} />
                        </dl>
                    </Card>
                </div>

                {/* Items */}
                <Card title="Purchase Order Items" padded={false}>
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[720px] text-sm">
                            <thead>
                                <tr className="border-b border-gray-100 text-left text-xs font-semibold text-gray-500 uppercase dark:border-gray-700 dark:text-gray-400">
                                    <th className="px-5 py-3">Product</th>
                                    <th className="px-3 py-3">Type</th>
                                    <th className="px-3 py-3 text-right">Ordered</th>
                                    <th className="px-3 py-3 text-right">Unit Cost</th>
                                    <th className="px-3 py-3 text-right">Received</th>
                                    <th className="px-3 py-3 text-right">Remaining</th>
                                    <th className="px-5 py-3 text-right">Total</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                                {items.map((i) => (
                                    <tr key={i.id}>
                                        <td className="px-5 py-3 font-medium text-gray-900 dark:text-gray-100">{i.product_name}</td>
                                        <td className="px-3 py-3 text-gray-600 dark:text-gray-300">{LINE_TYPE_LABEL[i.line_type]}</td>
                                        <td className="px-3 py-3 text-right">{i.quantity}</td>
                                        <td className="px-3 py-3 text-right whitespace-nowrap">{peso(i.price)}</td>
                                        <td className="px-3 py-3 text-right">{i.received}</td>
                                        <td className={`px-3 py-3 text-right ${i.remaining > 0 ? 'font-medium text-amber-700 dark:text-amber-300' : 'text-gray-400'}`}>{i.remaining}</td>
                                        <td className="px-5 py-3 text-right font-medium whitespace-nowrap">{peso(i.total)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </Card>

                <div className="grid gap-6 lg:grid-cols-2">
                    {/* Receiving history */}
                    <Card title="Receiving History">
                        {receipts.length === 0 ? (
                            <p className="text-sm text-gray-500 dark:text-gray-400">No items have been received on this purchase order yet.</p>
                        ) : (
                            <ul className="space-y-3">
                                {receipts.map((r) => (
                                    <li key={r.id} className="rounded-lg border border-gray-100 p-3 text-sm dark:border-gray-700">
                                        <div className="flex flex-wrap justify-between gap-2">
                                            <span className="font-semibold text-gray-900 dark:text-gray-100">DR {r.delivery_receipt_no}</span>
                                            <span className="text-gray-500 dark:text-gray-400">
                                                {r.received_at} · {r.received_by}
                                            </span>
                                        </div>
                                        <ul className="mt-2 space-y-1">
                                            {r.lines.map((l, k) => (
                                                <li key={k} className="text-gray-700 dark:text-gray-200">
                                                    {l.quantity} × {l.product_name}{' '}
                                                    <span className="text-xs text-gray-500">({LINE_TYPE_LABEL[l.line_type] ?? 'New Cylinders'})</span>
                                                    {l.tank_ids.length > 0 && <span className="mt-0.5 block font-mono text-xs text-gray-500">{l.tank_ids.join(', ')}</span>}
                                                </li>
                                            ))}
                                        </ul>
                                        {r.notes && <p className="mt-2 text-xs text-gray-500">{r.notes}</p>}
                                    </li>
                                ))}
                            </ul>
                        )}
                    </Card>

                    {/* Payment history */}
                    <Card title="Payment History">
                        {payments.length === 0 ? (
                            <p className="text-sm text-gray-500 dark:text-gray-400">No supplier payments have been recorded for this purchase order.</p>
                        ) : (
                            <ul className="divide-y divide-gray-100 text-sm dark:divide-gray-700">
                                {payments.map((p) => (
                                    <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5">
                                        <span className="font-semibold text-gray-900 dark:text-gray-100">{peso(p.amount)}</span>
                                        <span className="text-gray-600 dark:text-gray-300">{p.payment_method === 'gcash' ? 'GCash' : 'Cash'}</span>
                                        {p.reference_number && <span className="font-mono text-xs text-gray-500">ref {p.reference_number}</span>}
                                        <span className="text-gray-500 dark:text-gray-400">{p.paid_at}</span>
                                        <span className="text-xs text-gray-400">by {p.recorded_by}</span>
                                        {p.proof_url && (
                                            <a href={p.proof_url} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400">
                                                <Image className="h-3.5 w-3.5" /> Proof
                                            </a>
                                        )}
                                        {p.notes && <span className="w-full text-xs text-gray-500">{p.notes}</span>}
                                    </li>
                                ))}
                            </ul>
                        )}
                    </Card>
                </div>

                {/* Activity / audit */}
                <Card title="Activity History">
                    {activity.length === 0 ? (
                        <p className="text-sm text-gray-500">No activity recorded.</p>
                    ) : (
                        <ol className="relative space-y-4 border-l border-gray-200 pl-5 dark:border-gray-700">
                            {activity.map((a) => (
                                <li key={a.id} className="text-sm">
                                    <span className="absolute -left-[5px] mt-1.5 h-2.5 w-2.5 rounded-full bg-blue-500" />
                                    <div className="flex flex-wrap items-baseline gap-x-3">
                                        <span className="font-semibold text-gray-900 dark:text-gray-100">{a.action}</span>
                                        <span className="text-xs text-gray-500 dark:text-gray-400">
                                            {a.at} · {a.user}
                                        </span>
                                    </div>
                                    {(a.old_value || a.new_value) && (
                                        <p className="mt-0.5 text-gray-600 dark:text-gray-300">
                                            {a.old_value && <span className="text-gray-400 line-through decoration-gray-300">{a.old_value}</span>}
                                            {a.old_value && a.new_value && <span className="mx-1.5 text-gray-400">→</span>}
                                            {a.new_value}
                                        </p>
                                    )}
                                    {a.reason && <p className="mt-0.5 text-xs text-gray-500">Reason: {a.reason}</p>}
                                </li>
                            ))}
                        </ol>
                    )}
                    <p className="mt-4 flex items-center gap-1.5 text-xs text-gray-400">
                        <History className="h-3.5 w-3.5" /> Every step is kept: who, when, what changed and why.
                    </p>
                </Card>
            </div>

            {editing && <PoFormDialog suppliers={suppliers} nextPoNumber={po.po_number} today={today} draft={po} onClose={() => setEditing(false)} />}
            {receiving && <ReceiveDialog poId={po.id} poNumber={po.po_number} onClose={() => setReceiving(false)} />}
            {paying && <PaymentDialog po={po} today={today} onClose={() => setPaying(false)} />}
            {cancelling && <CancelDialog po={po} onClose={() => setCancelling(false)} />}
            {closingShort && <CloseShortDialog po={po} onClose={() => setClosingShort(false)} />}
            <ConfirmModal
                isOpen={issuing}
                onClose={() => setIssuing(false)}
                onConfirm={() => {
                    router.post(`/purchase-order/${po.id}/issue`, {}, { preserveScroll: true });
                    setIssuing(false);
                }}
                title={`Issue ${po.po_number}`}
                message="Send this purchase order to the supplier? Their stock is reserved, and the supplier, quantities and costs can no longer be changed."
                type="info"
            />
        </AppLayout>
    );
}

function Card({ title, children, className = '', padded = true }: { title: string; children: React.ReactNode; className?: string; padded?: boolean }) {
    return (
        <section className={`rounded-xl border border-gray-200 bg-white shadow-sm dark:border-gray-700 dark:bg-gray-800 ${className}`}>
            <h2 className="border-b border-gray-100 px-5 py-3 text-base font-semibold text-gray-900 dark:border-gray-700 dark:text-gray-100">{title}</h2>
            <div className={padded ? 'p-5' : ''}>{children}</div>
        </section>
    );
}

function Info({ label, value, sub }: { label: string; value: string | null; sub?: string }) {
    return (
        <div>
            <dt className="text-xs font-medium text-gray-500 dark:text-gray-400">{label}</dt>
            <dd className="text-gray-900 dark:text-gray-100">{value ?? '—'}</dd>
            {sub && <dd className="text-xs text-gray-500 dark:text-gray-400">{sub}</dd>}
        </div>
    );
}

function Row({ label, value, strong, red }: { label: string; value: string; strong?: boolean; red?: boolean }) {
    return (
        <div className={`flex justify-between ${strong ? 'border-t border-gray-100 pt-2 dark:border-gray-700' : ''}`}>
            <dt className="text-gray-600 dark:text-gray-300">{label}</dt>
            <dd className={`${strong ? 'font-semibold' : ''} ${red ? 'text-red-600 dark:text-red-400' : 'text-gray-900 dark:text-gray-100'}`}>{value}</dd>
        </div>
    );
}

function Banner({ tone, icon, children }: { tone: 'red' | 'violet' | 'gray'; icon: React.ReactNode; children: React.ReactNode }) {
    const cls = {
        red: 'border-red-200 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-900/20 dark:text-red-200',
        violet: 'border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-800 dark:bg-violet-900/20 dark:text-violet-200',
        gray: 'border-gray-200 bg-gray-50 text-gray-700 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200',
    }[tone];
    return <p className={`flex items-start gap-2 rounded-lg border px-4 py-2.5 text-sm ${cls}`}>{icon}<span>{children}</span></p>;
}

function Btn({ tone, solid, icon, onClick, children }: { tone: 'gray' | 'blue' | 'green' | 'red'; solid?: boolean; icon: React.ReactNode; onClick: () => void; children: React.ReactNode }) {
    const cls = solid
        ? { gray: 'bg-gray-700 text-white hover:bg-gray-800', blue: 'bg-blue-600 text-white hover:bg-blue-700', green: 'bg-green-600 text-white hover:bg-green-700', red: 'bg-red-600 text-white hover:bg-red-700' }[tone]
        : {
              gray: 'border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200',
              blue: 'border border-blue-200 bg-white text-blue-700 hover:bg-blue-50 dark:border-blue-800 dark:bg-gray-800 dark:text-blue-300',
              green: 'border border-green-200 bg-white text-green-700 hover:bg-green-50 dark:border-green-800 dark:bg-gray-800 dark:text-green-300',
              red: 'border border-red-200 bg-white text-red-700 hover:bg-red-50 dark:border-red-800 dark:bg-gray-800 dark:text-red-300',
          }[tone];
    return (
        <button type="button" onClick={onClick} className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold ${cls}`}>
            {icon}
            {children}
        </button>
    );
}
