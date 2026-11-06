import { router } from '@inertiajs/react';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, LabelList, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Badge, Empty, KpiRow, PagedTable, Panel, PeriodBar, peso, pesoShort, type Kpi } from './report-ui';

/**
 * Other Reports — six slides in a carousel, each laid out like Rental
 * Reports: four KPI cards, a chart and a breakdown side by side, and a
 * paged table. They share the period bar; the slide on screen is kept in
 * the address bar, so changing the period does not jump back to slide 1.
 */

export type Slide = 'inventory' | 'payments' | 'outstanding' | 'purchases' | 'deliveries' | 'refills';

interface InventoryRow { tank_type: string; available: number; reserved: number; rented: number; maintenance: number; fleet: number; rate_label: string; low: boolean; rented_recently: number; non_moving: boolean; fast_moving: boolean; most_rented: boolean }
interface PaymentRow { date: string; reference: string; customer: string; method: 'cash' | 'gcash'; kind: string; amount: number }
interface OwingRow { reference: string; customer: string; charge: number; paid: number; balance: number; days: number; status: string; link: string }
interface PurchaseRow { date: string; reference: string; supplier: string; status: string; total: number; paid: number; owed: number }
interface DeliveryRow { date: string; customer: string; reference: string; tank_type: string | null; status: string; status_label: string; link: string }
interface RefillRow { date: string; customer: string; reference: string; tank_id: string | null; tank_type: string | null; method: string; total: number; status: string; status_label: string; link: string | null }

export interface OtherReportsData {
    slide: Slide;
    periodLabel: string;
    rangeLabel: string;
    slides: {
        inventory: { kpis: Kpi[]; movementDays: number; fastMovingMin: number; rows: InventoryRow[] };
        payments: { kpis: Kpi[]; series: { label: string; cash: number; gcash: number }[]; split: { label: string; value: number; count: number }[]; rows: PaymentRow[] };
        outstanding: { kpis: Kpi[]; series: { label: string; amount: number; count: number }[]; split: { label: string; value: number; count: number }[]; rows: OwingRow[] };
        purchases: { kpis: Kpi[]; series: { label: string; ordered: number; paid: number; owed: number }[]; bySupplier: { supplier: string; orders: number; total: number; owed: number }[]; rows: PurchaseRow[] };
        deliveries: { kpis: Kpi[]; series: { label: string; waiting: number; out: number; delivered: number; stopped: number }[]; statuses: { status: string; label: string; count: number }[]; rows: DeliveryRow[] };
        refills: { kpis: Kpi[]; series: { label: string; refilled: number; in_progress: number; stopped: number }[]; byType: { tank_type: string; count: number; total: number }[]; rows: RefillRow[] };
    };
}

export const SLIDES: { key: Slide; name: string }[] = [
    { key: 'inventory', name: 'Inventory' },
    { key: 'payments', name: 'Payments' },
    { key: 'outstanding', name: 'Outstanding Balances' },
    { key: 'purchases', name: 'Supplier Purchases' },
    { key: 'deliveries', name: 'Deliveries' },
    { key: 'refills', name: 'Refills' },
];

const C = { blue: '#2F6FB0', green: '#10B981', amber: '#F59E0B', red: '#F43F5E', slate: '#94A3B8', violet: '#8B5CF6' };
const TYPE_COLOURS = [C.blue, C.green, C.amber, C.violet, C.red, C.slate];

const axis = { tick: { fontSize: 11, fill: '#6B7280' }, axisLine: false, tickLine: false };

function ChartBox({ children, height = 250 }: { children: ReactNode; height?: number }) {
    return (
        <ResponsiveContainer width="100%" height={height}>
            {children as React.ReactElement}
        </ResponsiveContainer>
    );
}

function Donut({ data, money }: { data: { label: string; value: number; colour: string; sub?: string }[]; money?: boolean }) {
    const total = data.reduce((s, d) => s + d.value, 0);
    if (total === 0) return <Empty>Nothing to show for this period.</Empty>;

    return (
        <div className="flex flex-col items-center gap-6 sm:flex-row">
            <div className="relative h-48 w-48 shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                        <Pie data={data} dataKey="value" nameKey="label" innerRadius={58} outerRadius={88} paddingAngle={data.filter((d) => d.value > 0).length > 1 ? 2 : 0} isAnimationActive={false} stroke="none">
                            {data.map((d) => <Cell key={d.label} fill={d.colour} />)}
                        </Pie>
                        <Tooltip formatter={(v) => (money ? peso(Number(v)) : Number(v))} />
                    </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-xl font-bold text-gray-900 dark:text-gray-100">{money ? pesoShort(total) : total}</span>
                    <span className="text-xs text-gray-400">total</span>
                </div>
            </div>
            <ul className="w-full space-y-3">
                {data.map((d) => (
                    <li key={d.label} className="flex items-center justify-between gap-3 text-sm">
                        <span className="flex items-center gap-2 text-gray-700 dark:text-gray-200">
                            <span className="h-2.5 w-2.5 rounded-full" style={{ background: d.colour }} />
                            {d.label}
                        </span>
                        <span className="text-right">
                            <span className="block font-semibold text-gray-900 dark:text-gray-100">{money ? peso(d.value) : d.value}</span>
                            <span className="block whitespace-nowrap text-xs text-gray-400">{Math.round((d.value / total) * 100)}%{d.sub ? ` · ${d.sub}` : ''}</span>
                        </span>
                    </li>
                ))}
            </ul>
        </div>
    );
}

/** Fast Moving and Non-Moving read the same here as the arrows in Inventory. */
const movementLabel = (r: InventoryRow) => (r.fast_moving ? 'Fast Moving' : r.non_moving ? 'Non-Moving' : 'Moving');
const movementColour = (r: InventoryRow) => (r.fast_moving ? C.green : r.non_moving ? C.red : C.slate);

function MovementTooltip({ active, payload }: { active?: boolean; payload?: { payload: InventoryRow }[] }) {
    const row = payload?.[0]?.payload;
    if (!active || !row) return null;

    return (
        <div className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs shadow-lg dark:border-gray-700 dark:bg-gray-800">
            <p className="font-bold text-gray-900 dark:text-gray-100">{row.tank_type}</p>
            <p className="text-gray-600 dark:text-gray-300">{row.rented_recently} rented · {movementLabel(row)}{row.most_rented ? ' · Most Rented' : ''}</p>
        </div>
    );
}

function MovementChart({ rows, days, fastMin }: { rows: InventoryRow[]; days: number; fastMin: number }) {
    const ranked = [...rows].sort((a, b) => b.rented_recently - a.rented_recently || a.tank_type.localeCompare(b.tank_type));
    const top = ranked.filter((r) => r.most_rented).map((r) => r.tank_type).join(', ');

    return (
        <Panel title="Stock Movement" subtitle={`Cylinders rented in the last ${days} days, most rented first${top ? `. Most Rented: ${top}` : ''}`}>
            {ranked.length === 0 ? <Empty>No cylinders registered.</Empty> : (
                <>
                    <ChartBox height={ranked.length * 34 + 16}>
                        <BarChart data={ranked} layout="vertical" margin={{ top: 0, right: 32, bottom: 0, left: 0 }}>
                            <XAxis type="number" hide allowDecimals={false} />
                            <YAxis type="category" dataKey="tank_type" width={150} interval={0} {...axis} />
                            <Tooltip cursor={{ fill: 'rgba(37,99,235,0.06)' }} content={<MovementTooltip />} />
                            {/* minPointSize keeps a sliver of red on a Non-Moving type's 0. */}
                            <Bar dataKey="rented_recently" radius={[0, 4, 4, 0]} barSize={16} minPointSize={4} isAnimationActive={false}>
                                {ranked.map((r) => <Cell key={r.tank_type} fill={movementColour(r)} />)}
                                <LabelList dataKey="rented_recently" position="right" style={{ fontSize: 11, fontWeight: 700, fill: '#6B7280' }} />
                            </Bar>
                        </BarChart>
                    </ChartBox>
                    <div className="mt-3 flex flex-wrap gap-4 text-xs text-gray-500 dark:text-gray-400">
                        <span className="flex items-center gap-1"><ArrowUp className="h-4 w-4" style={{ color: C.green }} /> Fast Moving ({fastMin}+)</span>
                        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: C.slate }} /> Moving (1–{fastMin - 1})</span>
                        <span className="flex items-center gap-1"><ArrowDown className="h-4 w-4" style={{ color: C.red }} /> Non-Moving (0)</span>
                    </div>
                </>
            )}
        </Panel>
    );
}

// ------------------------------------------------------------------ slides --

function InventorySlide({ s }: { s: OtherReportsData['slides']['inventory'] }) {
    const parts: { key: keyof InventoryRow; label: string; colour: string }[] = [
        { key: 'available', label: 'Available', colour: 'bg-emerald-500' },
        { key: 'reserved', label: 'Reserved', colour: 'bg-amber-400' },
        { key: 'rented', label: 'Rented', colour: 'bg-blue-500' },
        { key: 'maintenance', label: 'Maintenance', colour: 'bg-rose-500' },
    ];

    return (
        <>
            <KpiRow kpis={s.kpis} />
            <div className="grid gap-6 lg:grid-cols-2">
                <Panel title="Fleet by Tank Type" subtitle="Every cylinder not retired">
                    <Donut data={s.rows.map((r, i) => ({ label: r.tank_type, value: r.fleet, colour: TYPE_COLOURS[i % TYPE_COLOURS.length] }))} />
                </Panel>
                <Panel title="Where the Cylinders Are" subtitle="Right now, per tank type">
                    {s.rows.length === 0 ? <Empty>No cylinders registered.</Empty> : (
                        <div className="space-y-5">
                            {s.rows.map((r) => (
                                <div key={r.tank_type}>
                                    <div className="mb-1.5 flex justify-between text-sm">
                                        <span className="font-medium text-gray-800 dark:text-gray-100">{r.tank_type}</span>
                                        <span className="text-gray-500">{r.available} of {r.fleet} available</span>
                                    </div>
                                    <div className="flex h-3 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-700">
                                        {parts.map((p) => {
                                            const n = r[p.key] as number;
                                            return n > 0 ? <div key={p.key} className={p.colour} style={{ width: `${(n / r.fleet) * 100}%` }} title={`${p.label}: ${n}`} /> : null;
                                        })}
                                    </div>
                                </div>
                            ))}
                            <div className="flex flex-wrap gap-4 pt-1 text-xs text-gray-500">
                                {parts.map((p) => (
                                    <span key={p.key} className="flex items-center gap-1.5"><span className={`h-2.5 w-2.5 rounded-full ${p.colour}`} />{p.label}</span>
                                ))}
                            </div>
                        </div>
                    )}
                </Panel>
            </div>
            <MovementChart rows={s.rows} days={s.movementDays} fastMin={s.fastMovingMin} />
            <PagedTable
                title="Current Stock"
                rows={s.rows}
                noun={['tank type', 'tank types']}
                empty="No tank types with cylinders yet."
                rowKey={(r) => r.tank_type}
                columns={[
                    { label: 'Tank Type', cell: (r) => <span className="font-medium text-gray-900 dark:text-gray-100">{r.tank_type}</span> },
                    { label: 'Available', cell: (r) => r.available, align: 'right' },
                    { label: 'Reserved', cell: (r) => r.reserved, align: 'right' },
                    { label: 'Rented', cell: (r) => r.rented, align: 'right' },
                    { label: 'Maintenance', cell: (r) => r.maintenance, align: 'right' },
                    { label: 'Rental Rate', cell: (r) => r.rate_label },
                    { label: 'Stock', cell: (r) => <Badge tone={r.low ? 'bad' : 'good'}>{r.low ? 'Low Stock' : 'OK'}</Badge> },
                    { label: `Rented (${s.movementDays} days)`, cell: (r) => r.rented_recently, align: 'right' },
                    {
                        label: 'Movement',
                        cell: (r) => r.fast_moving
                            ? <Badge tone="good">↑ Fast Moving</Badge>
                            : r.non_moving ? <Badge tone="bad">↓ Non-Moving</Badge> : <Badge>Moving</Badge>,
                    },
                ]}
            />
        </>
    );
}

function PaymentsSlide({ s, period }: { s: OtherReportsData['slides']['payments']; period: string }) {
    return (
        <>
            <KpiRow kpis={s.kpis} />
            <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
                <Panel title={`Payments – ${period}`} subtitle="Money received, by payment method">
                    <ChartBox>
                        <BarChart data={s.series}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E7EB" />
                            <XAxis dataKey="label" {...axis} />
                            <YAxis {...axis} tickFormatter={(v) => pesoShort(Number(v))} width={70} />
                            <Tooltip formatter={(v) => peso(Number(v))} cursor={{ fill: '#F3F4F6' }} />
                            <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                            <Bar dataKey="cash" name="Cash" stackId="p" fill={C.green} isAnimationActive={false} />
                            <Bar dataKey="gcash" name="GCash" stackId="p" fill={C.blue} radius={[6, 6, 0, 0]} isAnimationActive={false} />
                        </BarChart>
                    </ChartBox>
                </Panel>
                <Panel title="By Payment Method" subtitle="Share of money received">
                    <Donut money data={s.split.map((p) => ({ label: p.label, value: p.value, colour: p.label === 'Cash' ? C.green : C.blue, sub: `${p.count} paid` }))} />
                </Panel>
            </div>
            <PagedTable
                title={`Payments – ${period}`}
                rows={s.rows}
                noun={['payment', 'payments']}
                empty="No payments received in this period."
                rowKey={(r, i) => `${r.reference}-${i}`}
                columns={[
                    { label: 'Date', cell: (r) => r.date },
                    { label: 'Reference', cell: (r) => <span className="font-medium text-gray-900 dark:text-gray-100">{r.reference}</span> },
                    { label: 'Customer', cell: (r) => r.customer },
                    { label: 'Method', cell: (r) => <Badge tone={r.method === 'gcash' ? 'info' : 'good'}>{r.method === 'gcash' ? 'GCash' : 'Cash'}</Badge> },
                    { label: 'Payment', cell: (r) => r.kind },
                    { label: 'Amount Paid', cell: (r) => peso(r.amount), align: 'right' },
                ]}
            />
        </>
    );
}

function OutstandingSlide({ s }: { s: OtherReportsData['slides']['outstanding'] }) {
    const total = s.split.reduce((n, p) => n + p.value, 0);

    return (
        <>
            <KpiRow kpis={s.kpis} />
            <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
                <Panel title="Balance by Age" subtitle="How long each balance has been owed, as of today">
                    <ChartBox>
                        <BarChart data={s.series}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E7EB" />
                            <XAxis dataKey="label" {...axis} />
                            <YAxis {...axis} tickFormatter={(v) => pesoShort(Number(v))} width={70} />
                            <Tooltip formatter={(v) => peso(Number(v))} cursor={{ fill: '#F3F4F6' }} />
                            <Bar dataKey="amount" name="Balance owed" radius={[6, 6, 0, 0]} isAnimationActive={false}>
                                {s.series.map((b, i) => <Cell key={b.label} fill={[C.amber, '#FB923C', C.red][i]} />)}
                            </Bar>
                        </BarChart>
                    </ChartBox>
                </Panel>
                <Panel title="Unpaid vs Deposit Paid" subtitle="Where the balance sits">
                    {total === 0 ? <Empty>No outstanding balances — everything is fully paid.</Empty> : (
                        <div className="space-y-6">
                            {s.split.map((p) => (
                                <div key={p.label}>
                                    <div className="mb-1.5 flex justify-between text-sm">
                                        <span className="font-medium text-gray-800 dark:text-gray-100">{p.label}</span>
                                        <span className="text-gray-500">{peso(p.value)} · {p.count} rental{p.count === 1 ? '' : 's'}</span>
                                    </div>
                                    <div className="h-3 rounded-full bg-gray-100 dark:bg-gray-700">
                                        <div className="h-3 rounded-full bg-rose-500" style={{ width: `${(p.value / total) * 100}%` }} />
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </Panel>
            </div>
            <PagedTable
                title="Rentals with a Balance"
                rows={s.rows}
                noun={['rental', 'rentals']}
                empty="No outstanding balances — everything is fully paid."
                rowKey={(r) => r.reference}
                columns={[
                    { label: 'Rental No.', cell: (r) => <a href={r.link} className="font-medium text-blue-600 hover:underline dark:text-blue-400">{r.reference}</a> },
                    { label: 'Customer', cell: (r) => r.customer },
                    { label: 'Rental Charge', cell: (r) => peso(r.charge), align: 'right' },
                    { label: 'Amount Paid', cell: (r) => peso(r.paid), align: 'right' },
                    { label: 'Balance', cell: (r) => <span className="font-semibold text-rose-600 dark:text-rose-400">{peso(r.balance)}</span>, align: 'right' },
                    { label: 'Owing For', cell: (r) => `${r.days} day${r.days === 1 ? '' : 's'}`, align: 'right' },
                    { label: 'Status', cell: (r) => <Badge tone={r.status === 'Unpaid' ? 'bad' : 'warn'}>{r.status}</Badge> },
                ]}
            />
        </>
    );
}

function PurchasesSlide({ s, period }: { s: OtherReportsData['slides']['purchases']; period: string }) {
    return (
        <>
            <KpiRow kpis={s.kpis} />
            <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
                <Panel title={`Purchases – ${period}`} subtitle="Ordered, paid and still owed to suppliers">
                    <ChartBox>
                        <BarChart data={s.series}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E7EB" />
                            <XAxis dataKey="label" {...axis} />
                            <YAxis {...axis} tickFormatter={(v) => pesoShort(Number(v))} width={70} />
                            <Tooltip formatter={(v) => peso(Number(v))} cursor={{ fill: '#F3F4F6' }} />
                            <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                            <Bar dataKey="ordered" name="Ordered" fill={C.blue} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                            <Bar dataKey="paid" name="Paid" fill={C.green} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                            <Bar dataKey="owed" name="Owed" fill={C.red} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                        </BarChart>
                    </ChartBox>
                </Panel>
                <Panel title="By Supplier" subtitle="Orders placed in the period">
                    {s.bySupplier.length === 0 ? <Empty>No purchase orders in this period.</Empty> : (
                        <ul className="divide-y divide-gray-100 dark:divide-gray-700">
                            {s.bySupplier.map((x) => (
                                <li key={x.supplier} className="flex items-center justify-between py-3 text-sm">
                                    <span>
                                        <span className="font-medium text-gray-900 dark:text-gray-100">{x.supplier}</span>
                                        <span className="ml-2 text-xs text-gray-400">{x.orders} order{x.orders === 1 ? '' : 's'}</span>
                                    </span>
                                    <span className="text-right">
                                        <span className="font-semibold text-gray-900 dark:text-gray-100">{peso(x.total)}</span>
                                        {x.owed > 0 && <span className="block text-xs text-rose-600">{peso(x.owed)} owed</span>}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    )}
                </Panel>
            </div>
            <PagedTable
                title={`Purchase Orders – ${period}`}
                rows={s.rows}
                noun={['purchase order', 'purchase orders']}
                empty="No purchase orders for this period."
                rowKey={(r) => r.reference}
                columns={[
                    { label: 'Date', cell: (r) => r.date },
                    { label: 'PO No.', cell: (r) => <span className="font-medium text-gray-900 dark:text-gray-100">{r.reference}</span> },
                    { label: 'Supplier', cell: (r) => r.supplier },
                    { label: 'Status', cell: (r) => <Badge>{r.status}</Badge> },
                    { label: 'Total', cell: (r) => peso(r.total), align: 'right' },
                    { label: 'Paid', cell: (r) => peso(r.paid), align: 'right' },
                    { label: 'Owed', cell: (r) => (r.owed > 0 ? <span className="font-semibold text-rose-600">{peso(r.owed)}</span> : peso(0)), align: 'right' },
                ]}
            />
        </>
    );
}

const DELIVERY_TONE: Record<string, 'good' | 'bad' | 'warn' | 'info' | undefined> = {
    in_transit: 'warn', delivered: 'good', completed: 'info', rejected: 'bad', canceled: 'bad',
};

function DeliveriesSlide({ s, period }: { s: OtherReportsData['slides']['deliveries']; period: string }) {
    return (
        <>
            <KpiRow kpis={s.kpis} />
            <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
                <Panel title={`Orders – ${period}`} subtitle="Where this period's orders are now">
                    <ChartBox>
                        <BarChart data={s.series}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E7EB" />
                            <XAxis dataKey="label" {...axis} />
                            <YAxis {...axis} allowDecimals={false} width={40} />
                            <Tooltip cursor={{ fill: '#F3F4F6' }} />
                            <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                            <Bar dataKey="waiting" name="Waiting" stackId="d" fill={C.slate} isAnimationActive={false} />
                            <Bar dataKey="out" name="Out for delivery" stackId="d" fill={C.amber} isAnimationActive={false} />
                            <Bar dataKey="delivered" name="Delivered" stackId="d" fill={C.green} isAnimationActive={false} />
                            <Bar dataKey="stopped" name="Declined / cancelled" stackId="d" fill={C.red} radius={[6, 6, 0, 0]} isAnimationActive={false} />
                        </BarChart>
                    </ChartBox>
                </Panel>
                <Panel title="By Status" subtitle="This period's orders">
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                        {s.statuses.map((x) => (
                            <div key={x.status} className={`rounded-xl border p-3 text-center dark:border-gray-700 ${x.count > 0 ? 'border-blue-100 bg-blue-50/50 dark:bg-blue-900/20' : 'border-gray-100'}`}>
                                <p className="flex min-h-[2rem] items-center justify-center text-[11px] leading-tight text-gray-500">{x.label}</p>
                                <p className={`mt-1 text-xl font-bold ${x.count > 0 ? 'text-gray-900 dark:text-gray-100' : 'text-gray-300 dark:text-gray-600'}`}>{x.count}</p>
                            </div>
                        ))}
                    </div>
                </Panel>
            </div>
            <PagedTable
                title={`Orders – ${period}`}
                rows={s.rows}
                noun={['order', 'orders']}
                empty="No orders placed in this period."
                rowKey={(r) => r.reference + r.date}
                columns={[
                    { label: 'Date', cell: (r) => r.date },
                    { label: 'Customer', cell: (r) => r.customer },
                    { label: 'Tracking No.', cell: (r) => <a href={r.link} className="font-medium text-blue-600 hover:underline dark:text-blue-400">{r.reference}</a> },
                    { label: 'Tank Type', cell: (r) => r.tank_type ?? '—' },
                    { label: 'Status', cell: (r) => <Badge tone={DELIVERY_TONE[r.status]}>{r.status_label}</Badge> },
                ]}
            />
        </>
    );
}

function RefillsSlide({ s, period }: { s: OtherReportsData['slides']['refills']; period: string }) {
    return (
        <>
            <KpiRow kpis={s.kpis} />
            <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
                <Panel title={`Refills – ${period}`} subtitle="Where this period's refill requests are now">
                    <ChartBox>
                        <BarChart data={s.series}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E7EB" />
                            <XAxis dataKey="label" {...axis} />
                            <YAxis {...axis} allowDecimals={false} width={40} />
                            <Tooltip cursor={{ fill: '#F3F4F6' }} />
                            <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                            <Bar dataKey="in_progress" name="In progress" stackId="r" fill={C.amber} isAnimationActive={false} />
                            <Bar dataKey="refilled" name="Refilled" stackId="r" fill={C.green} isAnimationActive={false} />
                            <Bar dataKey="stopped" name="Declined / cancelled" stackId="r" fill={C.red} radius={[6, 6, 0, 0]} isAnimationActive={false} />
                        </BarChart>
                    </ChartBox>
                </Panel>
                <Panel title="By Tank Type" subtitle="Refill requests in the period">
                    <Donut data={s.byType.map((t, i) => ({ label: t.tank_type, value: t.count, colour: TYPE_COLOURS[i % TYPE_COLOURS.length], sub: `${peso(t.total)} refilled` }))} />
                </Panel>
            </div>
            <PagedTable
                title={`Refill Requests – ${period}`}
                rows={s.rows}
                noun={['refill', 'refills']}
                empty="No refill requests in this period."
                rowKey={(r) => r.reference + r.date}
                columns={[
                    { label: 'Date', cell: (r) => r.date },
                    { label: 'Customer', cell: (r) => r.customer },
                    { label: 'Tracking No.', cell: (r) => (r.link ? <a href={r.link} className="font-medium text-blue-600 hover:underline dark:text-blue-400">{r.reference}</a> : <span className="font-medium">{r.reference}</span>) },
                    { label: 'Tank ID', cell: (r) => r.tank_id ?? '—' },
                    { label: 'Tank Type', cell: (r) => r.tank_type ?? '—' },
                    { label: 'Method', cell: (r) => r.method },
                    { label: 'Total', cell: (r) => peso(r.total), align: 'right' },
                    { label: 'Status', cell: (r) => <Badge tone={DELIVERY_TONE[r.status]}>{r.status_label}</Badge> },
                ]}
            />
        </>
    );
}

// --------------------------------------------------------------- carousel --

export function OtherReports({ data, range, from, to }: { data: OtherReportsData; range: 'daily' | 'weekly' | 'monthly' | 'custom'; from: string; to: string }) {
    const index = Math.max(0, SLIDES.findIndex((x) => x.key === data.slide));
    const current = SLIDES[index];

    const query = (slide: Slide): Record<string, string> => {
        const q: Record<string, string> = { tab: 'other', slide };
        if (range !== 'monthly') q.range = range;
        q.from = from;
        if (range === 'custom') q.to = to;
        return q;
    };

    const goTo = (i: number) => {
        const next = SLIDES[(i + SLIDES.length) % SLIDES.length];
        router.get('/reports', query(next.key), { preserveScroll: true, preserveState: true });
    };

    const s = data.slides;

    return (
        <div className="space-y-6">
            <PeriodBar range={range} from={from} to={to} extra={{ tab: 'other', slide: current.key }} />

            <div className="print-only text-sm text-gray-600">
                {current.name} · {data.rangeLabel}
            </div>

            {/* Carousel bar */}
            <div className="no-print flex items-center justify-between gap-3 rounded-2xl border border-gray-100 bg-white px-4 py-3 shadow-sm dark:border-gray-700 dark:bg-gray-800">
                <button type="button" onClick={() => goTo(index - 1)} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-sm font-medium text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-900/30">
                    <ChevronLeft className="h-4 w-4" /> <span className="hidden sm:inline">Previous report</span>
                </button>
                <div className="flex flex-col items-center gap-1.5">
                    <p className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                        {current.name} <span className="font-normal text-gray-400">· {index + 1} of {SLIDES.length}</span>
                    </p>
                    <div className="flex gap-1.5">
                        {SLIDES.map((x, i) => (
                            <button
                                key={x.key}
                                type="button"
                                title={x.name}
                                aria-label={x.name}
                                onClick={() => goTo(i)}
                                className={`h-2 rounded-full transition-all ${i === index ? 'w-6 bg-blue-600' : 'w-2 bg-gray-300 hover:bg-gray-400 dark:bg-gray-600'}`}
                            />
                        ))}
                    </div>
                </div>
                <button type="button" onClick={() => goTo(index + 1)} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-sm font-medium text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-900/30">
                    <span className="hidden sm:inline">Next report</span> <ChevronRight className="h-4 w-4" />
                </button>
            </div>

            {data.slide === 'inventory' && <InventorySlide s={s.inventory} />}
            {data.slide === 'payments' && <PaymentsSlide s={s.payments} period={data.periodLabel} />}
            {data.slide === 'outstanding' && <OutstandingSlide s={s.outstanding} />}
            {data.slide === 'purchases' && <PurchasesSlide s={s.purchases} period={data.periodLabel} />}
            {data.slide === 'deliveries' && <DeliveriesSlide s={s.deliveries} period={data.periodLabel} />}
            {data.slide === 'refills' && <RefillsSlide s={s.refills} period={data.periodLabel} />}
        </div>
    );
}
