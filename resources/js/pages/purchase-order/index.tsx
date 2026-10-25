import { Breadcrumbs } from '@/components/breadcrumbs';
import ConfirmModal from '@/components/confirm-modal';
import { CancelDialog, CloseShortDialog, PaymentDialog, ReceiveDialog } from '@/components/purchase-orders/po-actions';
import { PoFormDialog } from '@/components/purchase-orders/po-form-dialog';
import { FulfillmentChip, PaymentChip, peso, Progress, useFlashToasts, type PoRow, type SupplierOption } from '@/components/purchase-orders/shared';
import AppLayout from '@/layouts/app-layout';
import { type BreadcrumbItem } from '@/types';
import { Head, Link, router } from '@inertiajs/react';
import {
    AlertTriangle,
    CheckCircle2,
    ChevronLeft,
    ChevronRight,
    ClipboardList,
    Clock,
    Eye,
    Package,
    PackageCheck,
    Pencil,
    Plus,
    RotateCcw,
    Search,
    Send,
    Truck,
    Wallet,
    XCircle,
} from 'lucide-react';
import { useMemo, useState } from 'react';

interface PurchaseRequest {
    id: number;
    tank_type: string;
    quantity_requested: number;
    requested_by: string | null;
    notes: string | null;
    created_at: string;
}

interface Props {
    purchaseOrders: PoRow[];
    kpis: { total: number; awaiting: number; partial: number; received: number; payables: number };
    suppliers: SupplierOption[];
    nextPoNumber: string;
    today: string;
    purchaseRequests: PurchaseRequest[];
}

const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Dashboard', href: '/dashboard' },
    { title: 'Purchase Orders', href: '/purchase-order' },
];

type Sort = 'newest' | 'oldest' | 'delivery' | 'amount';
const PER_PAGE = 10;

const FULFILLMENT_FILTERS: { value: string; label: string }[] = [
    { value: 'all', label: 'All' },
    { value: 'draft', label: 'Draft' },
    { value: 'awaiting_delivery', label: 'Awaiting Delivery' },
    { value: 'partially_received', label: 'Partially Received' },
    { value: 'fully_received', label: 'Fully Received' },
    { value: 'closed', label: 'Closed' },
    { value: 'cancelled', label: 'Cancelled' },
];

const select =
    'rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100';

export default function PurchaseOrders({ purchaseOrders, kpis, suppliers, nextPoNumber, today, purchaseRequests }: Props) {
    useFlashToasts();

    const [search, setSearch] = useState('');
    const [supplier, setSupplier] = useState('all');
    const [fulfillment, setFulfillment] = useState('all');
    const [payment, setPayment] = useState('all');
    const [from, setFrom] = useState('');
    const [to, setTo] = useState('');
    const [sort, setSort] = useState<Sort>('newest');
    const [page, setPage] = useState(1);

    const [form, setForm] = useState<null | { draft?: PoRow; fromRequest?: PurchaseRequest }>(null);
    const [receiving, setReceiving] = useState<PoRow | null>(null);
    const [paying, setPaying] = useState<PoRow | null>(null);
    const [cancelling, setCancelling] = useState<PoRow | null>(null);
    const [closingShort, setClosingShort] = useState<PoRow | null>(null);
    const [issuing, setIssuing] = useState<PoRow | null>(null);

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        const rows = purchaseOrders.filter(
            (po) =>
                (!q || po.po_number.toLowerCase().includes(q) || po.supplier_name.toLowerCase().includes(q)) &&
                (supplier === 'all' || String(po.supplier_id) === supplier) &&
                (fulfillment === 'all' || po.status === fulfillment) &&
                (payment === 'all' || po.payment_status === payment) &&
                (!from || po.expected_delivery_date >= from) &&
                (!to || po.expected_delivery_date <= to),
        );
        const by: Record<Sort, (a: PoRow, b: PoRow) => number> = {
            newest: (a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id,
            oldest: (a, b) => a.created_at.localeCompare(b.created_at) || a.id - b.id,
            delivery: (a, b) => a.expected_delivery_date.localeCompare(b.expected_delivery_date),
            amount: (a, b) => b.total_amount - a.total_amount,
        };
        return [...rows].sort(by[sort]);
    }, [purchaseOrders, search, supplier, fulfillment, payment, from, to, sort]);

    const pages = Math.max(1, Math.ceil(filtered.length / PER_PAGE));
    const current = Math.min(page, pages);
    const shown = filtered.slice((current - 1) * PER_PAGE, current * PER_PAGE);
    const filtering = search || supplier !== 'all' || fulfillment !== 'all' || payment !== 'all' || from || to || sort !== 'newest';

    const reset = () => {
        setSearch('');
        setSupplier('all');
        setFulfillment('all');
        setPayment('all');
        setFrom('');
        setTo('');
        setSort('newest');
        setPage(1);
    };

    const filterSet = <T,>(setter: (v: T) => void) => (v: T) => {
        setter(v);
        setPage(1);
    };

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title="Purchase Orders" />

            <div className="space-y-6 p-4 sm:p-6">
                <Breadcrumbs breadcrumbs={breadcrumbs} />

                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                        <h1 className="text-2xl font-bold text-gray-900 sm:text-3xl dark:text-gray-100">Purchase Orders</h1>
                        <p className="mt-1 text-gray-600 dark:text-gray-400">Create supplier orders, monitor deliveries, record received items, and track supplier payments.</p>
                    </div>
                    <button
                        type="button"
                        onClick={() => setForm({})}
                        className="inline-flex items-center gap-1.5 self-start rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
                    >
                        <Plus className="h-4 w-4" /> New Purchase Order
                    </button>
                </div>

                {/* Low-stock purchase requests waiting for a PO */}
                {purchaseRequests.length > 0 && (
                    <section className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 dark:border-amber-800 dark:bg-amber-900/20">
                        <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-amber-900 dark:text-amber-200">
                            <AlertTriangle className="h-4 w-4" /> Low-stock purchase requests ({purchaseRequests.length})
                        </h2>
                        <ul className="space-y-2">
                            {purchaseRequests.map((r) => (
                                <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg bg-white px-3 py-2 text-sm dark:bg-gray-800">
                                    <span className="font-medium text-gray-900 dark:text-gray-100">
                                        {r.quantity_requested} × {r.tank_type}
                                    </span>
                                    <span className="text-gray-500 dark:text-gray-400">
                                        requested by {r.requested_by ?? '—'} · {r.created_at}
                                    </span>
                                    <span className="ml-auto flex gap-2">
                                        <button type="button" onClick={() => setForm({ fromRequest: r })} className="rounded-md bg-blue-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-blue-700">
                                            Create Purchase Order
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => router.post(`/purchase-requests/${r.id}/dismiss`, {}, { preserveScroll: true })}
                                            className="rounded-md border border-gray-300 px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-200"
                                        >
                                            Dismiss
                                        </button>
                                    </span>
                                </li>
                            ))}
                        </ul>
                    </section>
                )}

                {/* KPIs */}
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
                    <Kpi icon={<ClipboardList className="h-5 w-5" />} tone="bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200" label="Total Purchase Orders" value={kpis.total} onClick={() => filterSet(setFulfillment)('all')} />
                    <Kpi icon={<Clock className="h-5 w-5" />} tone="bg-blue-50 text-blue-600 dark:bg-blue-900/30 dark:text-blue-300" label="Awaiting Delivery" value={kpis.awaiting} onClick={() => filterSet(setFulfillment)('awaiting_delivery')} />
                    <Kpi icon={<Truck className="h-5 w-5" />} tone="bg-amber-50 text-amber-600 dark:bg-amber-900/30 dark:text-amber-300" label="Partially Received" value={kpis.partial} onClick={() => filterSet(setFulfillment)('partially_received')} />
                    <Kpi icon={<CheckCircle2 className="h-5 w-5" />} tone="bg-green-50 text-green-600 dark:bg-green-900/30 dark:text-green-300" label="Fully Received" value={kpis.received} onClick={() => filterSet(setFulfillment)('fully_received')} />
                    <Kpi icon={<Wallet className="h-5 w-5" />} tone="bg-red-50 text-red-600 dark:bg-red-900/30 dark:text-red-300" label="Outstanding Payables" value={peso(kpis.payables)} onClick={() => filterSet(setPayment)('unpaid')} />
                </div>

                {/* Filters */}
                <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800">
                    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[minmax(220px,1.4fr)_repeat(3,minmax(150px,1fr))_auto]">
                        <label className="relative block">
                            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-gray-400" />
                            <input value={search} onChange={(e) => filterSet(setSearch)(e.target.value)} placeholder="Search PO number or supplier..." className={`${select} w-full pl-9`} />
                        </label>
                        <select value={supplier} onChange={(e) => filterSet(setSupplier)(e.target.value)} className={select} aria-label="Supplier">
                            <option value="all">All Suppliers</option>
                            {suppliers.map((s) => (
                                <option key={s.id} value={s.id}>
                                    {s.name}
                                </option>
                            ))}
                        </select>
                        <select value={fulfillment} onChange={(e) => filterSet(setFulfillment)(e.target.value)} className={select} aria-label="Fulfillment status">
                            {FULFILLMENT_FILTERS.map((f) => (
                                <option key={f.value} value={f.value}>
                                    {f.value === 'all' ? 'Fulfillment: All' : f.label}
                                </option>
                            ))}
                        </select>
                        <select value={payment} onChange={(e) => filterSet(setPayment)(e.target.value)} className={select} aria-label="Payment status">
                            <option value="all">Payment: All</option>
                            <option value="unpaid">Unpaid</option>
                            <option value="partial_paid">Partially Paid</option>
                            <option value="paid">Paid</option>
                        </select>
                        <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className={select} aria-label="Sort">
                            <option value="newest">Newest</option>
                            <option value="oldest">Oldest</option>
                            <option value="delivery">Delivery Soonest</option>
                            <option value="amount">Highest Amount</option>
                        </select>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
                        <span className="text-gray-600 dark:text-gray-300">Expected delivery</span>
                        <input type="date" value={from} onChange={(e) => filterSet(setFrom)(e.target.value)} className={select} aria-label="Date from" />
                        <span className="text-gray-400">to</span>
                        <input type="date" value={to} min={from || undefined} onChange={(e) => filterSet(setTo)(e.target.value)} className={select} aria-label="Date to" />
                        {filtering && (
                            <button type="button" onClick={reset} className="ml-auto inline-flex items-center gap-1 text-sm font-medium text-blue-600 hover:underline dark:text-blue-400">
                                <RotateCcw className="h-4 w-4" /> Reset Filters
                            </button>
                        )}
                    </div>
                </section>

                {/* Table */}
                <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm dark:border-gray-700 dark:bg-gray-800">
                    {filtered.length === 0 ? (
                        <div className="py-16 text-center text-sm text-gray-500 dark:text-gray-400">
                            <Package className="mx-auto mb-3 h-10 w-10 text-gray-300 dark:text-gray-600" />
                            {purchaseOrders.length === 0 ? 'No purchase orders yet. Create the first one with + New Purchase Order.' : 'No purchase order matches these filters.'}
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[1040px] text-sm">
                                <thead>
                                    <tr className="border-b border-gray-100 text-left text-xs font-semibold tracking-wide text-gray-500 uppercase dark:border-gray-700 dark:text-gray-400">
                                        <th className="px-5 py-3">PO No.</th>
                                        <th className="px-3 py-3">Supplier</th>
                                        <th className="px-3 py-3">Expected Delivery</th>
                                        <th className="px-3 py-3 text-right">Total Amount</th>
                                        <th className="px-3 py-3 text-right">Outstanding</th>
                                        <th className="px-3 py-3">Progress</th>
                                        <th className="px-3 py-3">Status</th>
                                        <th className="px-5 py-3 text-right">Actions</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                                    {shown.map((po) => (
                                        <tr key={po.id} className="align-top hover:bg-gray-50/60 dark:hover:bg-gray-700/30">
                                            <td className="px-5 py-3">
                                                <Link href={`/purchase-order/${po.id}`} className="font-semibold whitespace-nowrap text-blue-700 hover:underline dark:text-blue-300">
                                                    {po.po_number}
                                                </Link>
                                            </td>
                                            <td className="px-3 py-3 text-gray-800 dark:text-gray-100">{po.supplier_name}</td>
                                            <td className="px-3 py-3 whitespace-nowrap">
                                                <span className="text-gray-800 dark:text-gray-100">{po.expected_label}</span>
                                                {po.overdue_days > 0 && (
                                                    <span className="mt-1 block w-fit rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700 dark:bg-red-900/30 dark:text-red-300">
                                                        Overdue by {po.overdue_days} {po.overdue_days === 1 ? 'day' : 'days'}
                                                    </span>
                                                )}
                                                {po.shipped && po.status === 'awaiting_delivery' && (
                                                    <span className="mt-1 block w-fit rounded-full bg-violet-50 px-2 py-0.5 text-xs font-medium text-violet-700 dark:bg-violet-900/30 dark:text-violet-300">
                                                        Shipped by supplier
                                                    </span>
                                                )}
                                            </td>
                                            <td className="px-3 py-3 text-right font-medium whitespace-nowrap text-gray-900 dark:text-gray-100">{peso(po.total_amount)}</td>
                                            <td className={`px-3 py-3 text-right whitespace-nowrap ${po.outstanding_balance > 0 && po.status !== 'draft' && po.status !== 'cancelled' ? 'font-medium text-red-600 dark:text-red-400' : 'text-gray-500 dark:text-gray-400'}`}>
                                                {po.status === 'draft' || po.status === 'cancelled' ? '—' : peso(po.outstanding_balance)}
                                            </td>
                                            <td className="px-3 py-3">
                                                <Progress received={po.received_count} ordered={po.items_count} />
                                            </td>
                                            <td className="px-3 py-3">
                                                <div className="flex flex-col items-start gap-1">
                                                    <FulfillmentChip status={po.status} label={po.status_label} />
                                                    {po.status !== 'draft' && po.status !== 'cancelled' && <PaymentChip status={po.payment_status} label={po.payment_label} />}
                                                </div>
                                            </td>
                                            <td className="px-5 py-3">
                                                <div className="flex flex-wrap justify-end gap-1.5">
                                                    <Link href={`/purchase-order/${po.id}`} className={action('gray')}>
                                                        <Eye className="h-3.5 w-3.5" /> View
                                                    </Link>
                                                    {po.status === 'draft' && (
                                                        <>
                                                            <button type="button" onClick={() => setForm({ draft: po })} className={action('gray')}>
                                                                <Pencil className="h-3.5 w-3.5" /> Edit
                                                            </button>
                                                            <button type="button" onClick={() => setIssuing(po)} className={action('blue')}>
                                                                <Send className="h-3.5 w-3.5" /> Issue
                                                            </button>
                                                        </>
                                                    )}
                                                    {po.can_receive && (
                                                        <button type="button" onClick={() => setReceiving(po)} className={action('green')}>
                                                            <PackageCheck className="h-3.5 w-3.5" /> Receive Items
                                                        </button>
                                                    )}
                                                    {po.can_pay && (
                                                        <button type="button" onClick={() => setPaying(po)} className={action('blue')}>
                                                            <Wallet className="h-3.5 w-3.5" /> Record Payment
                                                        </button>
                                                    )}
                                                    {po.can_close_short && (
                                                        <button type="button" onClick={() => setClosingShort(po)} className={action('red')}>
                                                            <XCircle className="h-3.5 w-3.5" /> Close Short
                                                        </button>
                                                    )}
                                                    {po.can_cancel && (
                                                        <button type="button" onClick={() => setCancelling(po)} className={action('red')}>
                                                            <XCircle className="h-3.5 w-3.5" /> Cancel PO
                                                        </button>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                    {filtered.length > PER_PAGE && (
                        <div className="flex items-center justify-between border-t border-gray-100 px-5 py-3 text-sm dark:border-gray-700">
                            <span className="text-gray-500 dark:text-gray-400">
                                Showing {(current - 1) * PER_PAGE + 1}–{Math.min(current * PER_PAGE, filtered.length)} of {filtered.length}
                            </span>
                            <div className="flex gap-1">
                                <button type="button" disabled={current === 1} onClick={() => setPage(current - 1)} className="rounded-md p-1.5 hover:bg-gray-100 disabled:opacity-30 dark:hover:bg-gray-700" aria-label="Previous page">
                                    <ChevronLeft className="h-4 w-4" />
                                </button>
                                <span className="px-2 py-1 text-gray-600 dark:text-gray-300">
                                    {current} / {pages}
                                </span>
                                <button type="button" disabled={current === pages} onClick={() => setPage(current + 1)} className="rounded-md p-1.5 hover:bg-gray-100 disabled:opacity-30 dark:hover:bg-gray-700" aria-label="Next page">
                                    <ChevronRight className="h-4 w-4" />
                                </button>
                            </div>
                        </div>
                    )}
                </section>
            </div>

            {form && <PoFormDialog suppliers={suppliers} nextPoNumber={nextPoNumber} today={today} draft={form.draft} fromRequest={form.fromRequest} onClose={() => setForm(null)} />}
            {receiving && <ReceiveDialog poId={receiving.id} poNumber={receiving.po_number} onClose={() => setReceiving(null)} />}
            {paying && <PaymentDialog po={paying} today={today} onClose={() => setPaying(null)} />}
            {cancelling && <CancelDialog po={cancelling} onClose={() => setCancelling(null)} />}
            {closingShort && <CloseShortDialog po={closingShort} onClose={() => setClosingShort(null)} />}
            <ConfirmModal
                isOpen={!!issuing}
                onClose={() => setIssuing(null)}
                onConfirm={() => {
                    if (issuing) router.post(`/purchase-order/${issuing.id}/issue`, {}, { preserveScroll: true });
                    setIssuing(null);
                }}
                title={`Issue ${issuing?.po_number ?? ''}`}
                message="Send this purchase order to the supplier? Their stock is reserved, and the supplier, quantities and costs can no longer be changed."
                type="info"
            />
        </AppLayout>
    );
}

const action = (tone: 'gray' | 'blue' | 'green' | 'red') =>
    `inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium whitespace-nowrap ring-1 transition-colors ${
        {
            gray: 'text-gray-700 ring-gray-200 hover:bg-gray-50 dark:text-gray-200 dark:ring-gray-600 dark:hover:bg-gray-700',
            blue: 'text-blue-700 ring-blue-200 hover:bg-blue-50 dark:text-blue-300 dark:ring-blue-800 dark:hover:bg-blue-900/30',
            green: 'text-green-700 ring-green-200 hover:bg-green-50 dark:text-green-300 dark:ring-green-800 dark:hover:bg-green-900/30',
            red: 'text-red-700 ring-red-200 hover:bg-red-50 dark:text-red-300 dark:ring-red-800 dark:hover:bg-red-900/30',
        }[tone]
    }`;

function Kpi({ icon, tone, label, value, onClick }: { icon: React.ReactNode; tone: string; label: string; value: number | string; onClick: () => void }) {
    return (
        <button type="button" onClick={onClick} className="flex flex-col gap-2 rounded-xl border border-gray-200 bg-white p-4 text-left shadow-sm transition-shadow hover:shadow-md dark:border-gray-700 dark:bg-gray-800">
            <span className={`flex h-9 w-9 items-center justify-center rounded-lg ${tone}`}>{icon}</span>
            <span className="text-sm font-medium text-gray-600 dark:text-gray-300">{label}</span>
            <span className="text-2xl font-bold text-gray-900 dark:text-gray-100">{value}</span>
        </button>
    );
}
