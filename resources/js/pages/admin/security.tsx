import { AdminSettingsTabs } from '@/components/admin-settings-tabs';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { Dialog, Field, fieldClass, useFlashToasts } from '@/components/purchase-orders/shared';
import AppLayout from '@/layouts/app-layout';
import { type BreadcrumbItem } from '@/types';
import { Head, Link, router } from '@inertiajs/react';
import { Ban, Bot, Eye, Globe, RefreshCw, Search, ShieldAlert, ShieldCheck, Unlock, UserCheck, Users } from 'lucide-react';
import { useEffect, useState } from 'react';

/**
 * Admin → Security: who is on the site now (signed in or not) with their real
 * IP address, every page opened by visitors who are not signed in, and blocked
 * IP addresses. Visits are kept for {keepDays} days.
 */

interface OnlineRow {
    id: string;
    who: string;
    email: string | null;
    role: string | null;
    signed_in: boolean;
    ip: string;
    device: string;
    is_bot: boolean;
    last_active: string;
    seconds_ago: number;
    page: string | null;
    blocked: boolean;
}

interface VisitRow {
    id: number;
    at: string;
    ip: string;
    path: string;
    status: number;
    device: string;
    is_bot: boolean;
    referer: string | null;
    blocked: boolean;
}

interface BlockedRow {
    id: number;
    ip: string;
    reason: string | null;
    blocked_by: string;
    blocked_at: string;
}

interface Props {
    tab: 'online' | 'visits' | 'blocked';
    myIp: string;
    onlineMinutes: number;
    keepDays: number;
    kpis: { online_users: number; online_visitors: number; visits_today: number; visitor_ips_today: number; blocked: number };
    online: OnlineRow[];
    visits: { data: VisitRow[]; links: { url: string | null; label: string; active: boolean }[]; total: number; from: number | null; to: number | null };
    filters: { ip: string; bots: boolean };
    blocked: BlockedRow[];
}

const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Dashboard', href: '/dashboard' },
    { title: 'Admin Settings', href: '/admin/settings' },
    { title: 'Security', href: '/admin/settings/security' },
];

const ago = (s: number) => (s < 60 ? `${s}s ago` : `${Math.floor(s / 60)} min ago`);

export default function AdminSecurity({ tab, myIp, onlineMinutes, keepDays, kpis, online, visits, filters, blocked }: Props) {
    useFlashToasts();
    const [blocking, setBlocking] = useState<string | null>(null);
    const [ipFilter, setIpFilter] = useState(filters.ip);

    // Online Now refreshes itself.
    useEffect(() => {
        if (tab !== 'online') return;
        const t = window.setInterval(() => router.reload({ only: ['online', 'kpis'] }), 30_000);
        return () => window.clearInterval(t);
    }, [tab]);

    const go = (params: Record<string, string | number | boolean | undefined>) =>
        router.get('/admin/settings/security', Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== '' && v !== false)), { preserveScroll: true });

    const TABS = [
        { key: 'online', label: `Online Now (${kpis.online_users + kpis.online_visitors})`, icon: <Users className="h-4 w-4" /> },
        { key: 'visits', label: 'Visitor Log', icon: <Eye className="h-4 w-4" /> },
        { key: 'blocked', label: `Blocked IPs (${kpis.blocked})`, icon: <Ban className="h-4 w-4" /> },
    ] as const;

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title="Security" />
            <div className="space-y-6 p-4 sm:p-6">
                <Breadcrumbs breadcrumbs={breadcrumbs} />

                <AdminSettingsTabs active="security" />

                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                        <h1 className="flex items-center gap-2 text-2xl font-bold text-gray-900 sm:text-3xl dark:text-gray-100">
                            <ShieldCheck className="h-7 w-7 text-blue-600" /> Security
                        </h1>
                        <p className="mt-1 text-gray-600 dark:text-gray-400">
                            Who is on the site and from which IP address — signed in or not. Visitor pages are kept for {keepDays} days.
                        </p>
                    </div>
                    <div className="self-start rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm shadow-sm dark:border-gray-700 dark:bg-gray-800">
                        <span className="text-gray-500 dark:text-gray-400">Your IP: </span>
                        <span className="font-mono font-semibold text-gray-900 dark:text-gray-100">{myIp}</span>
                    </div>
                </div>

                <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
                    <Kpi icon={<UserCheck className="h-5 w-5" />} tone="bg-green-50 text-green-600 dark:bg-green-900/30 dark:text-green-300" label="Signed in now" value={kpis.online_users} />
                    <Kpi icon={<Globe className="h-5 w-5" />} tone="bg-blue-50 text-blue-600 dark:bg-blue-900/30 dark:text-blue-300" label="Visitors now (not signed in)" value={kpis.online_visitors} />
                    <Kpi icon={<Eye className="h-5 w-5" />} tone="bg-violet-50 text-violet-600 dark:bg-violet-900/30 dark:text-violet-300" label="Visitor pages today" value={kpis.visits_today} />
                    <Kpi icon={<Users className="h-5 w-5" />} tone="bg-amber-50 text-amber-600 dark:bg-amber-900/30 dark:text-amber-300" label="Visitor IPs today" value={kpis.visitor_ips_today} />
                    <Kpi icon={<ShieldAlert className="h-5 w-5" />} tone="bg-red-50 text-red-600 dark:bg-red-900/30 dark:text-red-300" label="Blocked IPs" value={kpis.blocked} />
                </div>

                <div className="flex flex-wrap gap-1.5">
                    {TABS.map((t) => (
                        <Link
                            key={t.key}
                            href={`/admin/settings/security?tab=${t.key}`}
                            preserveScroll
                            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium ${
                                tab === t.key ? 'bg-blue-600 text-white shadow-sm' : 'bg-white text-gray-700 ring-1 ring-gray-200 hover:bg-gray-50 dark:bg-gray-800 dark:text-gray-200 dark:ring-gray-700'
                            }`}
                        >
                            {t.icon} {t.label}
                        </Link>
                    ))}
                </div>

                {tab === 'online' && (
                    <Card
                        title={`On the site in the last ${onlineMinutes} minutes`}
                        action={
                            <button type="button" onClick={() => router.reload({ only: ['online', 'kpis'] })} className="inline-flex items-center gap-1 text-sm text-blue-600 hover:underline dark:text-blue-400">
                                <RefreshCw className="h-4 w-4" /> Refresh
                            </button>
                        }
                    >
                        {online.length === 0 ? (
                            <Empty text="Nobody right now." />
                        ) : (
                            <Table head={['Who', 'IP Address', 'Device', 'Page (visitors)', 'Last active', '']}>
                                {online.map((o) => (
                                    <tr key={o.id} className="align-top">
                                        <td className="px-5 py-3">
                                            <span className={`font-medium ${o.signed_in ? 'text-gray-900 dark:text-gray-100' : 'text-gray-600 dark:text-gray-300'}`}>{o.who}</span>
                                            {o.signed_in && (
                                                <span className="block text-xs text-gray-500 dark:text-gray-400">
                                                    {o.email} · <span className="capitalize">{o.role === 'user' ? 'customer' : o.role}</span>
                                                </span>
                                            )}
                                        </td>
                                        <td className="px-3 py-3">
                                            <IpCell ip={o.ip} mine={o.ip === myIp} blocked={o.blocked} />
                                        </td>
                                        <td className="px-3 py-3 text-gray-700 dark:text-gray-200">
                                            {o.device} {o.is_bot && <BotBadge />}
                                        </td>
                                        <td className="max-w-[220px] truncate px-3 py-3 font-mono text-xs text-gray-600 dark:text-gray-300" title={o.page ?? ''}>
                                            {o.page ?? (o.signed_in ? '—' : '')}
                                        </td>
                                        <td className="px-3 py-3 whitespace-nowrap text-gray-600 dark:text-gray-300" title={o.last_active}>
                                            {ago(o.seconds_ago)}
                                        </td>
                                        <td className="px-5 py-3 text-right">
                                            <BlockButton ip={o.ip} mine={o.ip === myIp} blocked={o.blocked} onBlock={setBlocking} />
                                        </td>
                                    </tr>
                                ))}
                            </Table>
                        )}
                        <p className="px-5 pb-4 text-xs text-gray-400">Refreshes every 30 seconds. Pages are shown for visitors only; signed-in users’ pages are not recorded.</p>
                    </Card>
                )}

                {tab === 'visits' && (
                    <Card
                        title="Pages opened by visitors who are not signed in"
                        action={
                            <form
                                className="flex flex-wrap items-center gap-2"
                                onSubmit={(e) => {
                                    e.preventDefault();
                                    go({ tab: 'visits', ip: ipFilter, bots: filters.bots });
                                }}
                            >
                                <label className="relative">
                                    <Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-gray-400" />
                                    <input value={ipFilter} onChange={(e) => setIpFilter(e.target.value)} placeholder="Search IP address…" className={`${fieldClass} w-48 py-1.5 pl-8`} />
                                </label>
                                <label className="flex items-center gap-1.5 text-sm text-gray-600 dark:text-gray-300">
                                    <input type="checkbox" checked={filters.bots} onChange={(e) => go({ tab: 'visits', ip: ipFilter, bots: e.target.checked })} />
                                    Show bots
                                </label>
                            </form>
                        }
                    >
                        {visits.data.length === 0 ? (
                            <Empty text={filters.ip ? 'No visit from that IP.' : 'No visitor pages recorded yet.'} />
                        ) : (
                            <Table head={['Time', 'IP Address', 'Page', 'Result', 'Device', '']}>
                                {visits.data.map((v) => (
                                    <tr key={v.id} className="align-top">
                                        <td className="px-5 py-2.5 whitespace-nowrap text-gray-600 dark:text-gray-300">{v.at}</td>
                                        <td className="px-3 py-2.5">
                                            <IpCell ip={v.ip} mine={v.ip === myIp} blocked={v.blocked} onFilter={() => go({ tab: 'visits', ip: v.ip, bots: filters.bots })} />
                                        </td>
                                        <td className="max-w-[280px] px-3 py-2.5">
                                            <span className="block truncate font-mono text-xs text-gray-800 dark:text-gray-100" title={v.path}>
                                                {v.path}
                                            </span>
                                            {v.referer && (
                                                <span className="block truncate text-xs text-gray-400" title={v.referer}>
                                                    from {v.referer}
                                                </span>
                                            )}
                                        </td>
                                        <td className="px-3 py-2.5">
                                            <StatusChip status={v.status} />
                                        </td>
                                        <td className="px-3 py-2.5 text-gray-700 dark:text-gray-200">
                                            {v.device} {v.is_bot && <BotBadge />}
                                        </td>
                                        <td className="px-5 py-2.5 text-right">
                                            <BlockButton ip={v.ip} mine={v.ip === myIp} blocked={v.blocked} onBlock={setBlocking} />
                                        </td>
                                    </tr>
                                ))}
                            </Table>
                        )}
                        {visits.links.length > 3 && (
                            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 px-5 py-3 text-sm dark:border-gray-700">
                                <span className="text-gray-500 dark:text-gray-400">
                                    Showing {visits.from}–{visits.to} of {visits.total}
                                </span>
                                <div className="flex flex-wrap gap-1">
                                    {visits.links.map((l, i) =>
                                        l.url ? (
                                            <Link
                                                key={i}
                                                href={l.url}
                                                preserveScroll
                                                className={`rounded-md px-3 py-1 ${l.active ? 'bg-blue-600 text-white' : 'text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700'}`}
                                                dangerouslySetInnerHTML={{ __html: l.label }}
                                            />
                                        ) : (
                                            <span key={i} className="rounded-md px-3 py-1 text-gray-300 dark:text-gray-600" dangerouslySetInnerHTML={{ __html: l.label }} />
                                        ),
                                    )}
                                </div>
                            </div>
                        )}
                    </Card>
                )}

                {tab === 'blocked' && (
                    <Card
                        title="Blocked IP addresses"
                        action={
                            <button type="button" onClick={() => setBlocking('')} className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-red-700">
                                <Ban className="h-4 w-4" /> Block an IP
                            </button>
                        }
                    >
                        {blocked.length === 0 ? (
                            <Empty text="No IP address is blocked." />
                        ) : (
                            <Table head={['IP Address', 'Reason', 'Blocked by', 'Since', '']}>
                                {blocked.map((b) => (
                                    <tr key={b.id}>
                                        <td className="px-5 py-3 font-mono font-semibold text-gray-900 dark:text-gray-100">{b.ip}</td>
                                        <td className="px-3 py-3 text-gray-700 dark:text-gray-200">{b.reason ?? '—'}</td>
                                        <td className="px-3 py-3 text-gray-600 dark:text-gray-300">{b.blocked_by}</td>
                                        <td className="px-3 py-3 whitespace-nowrap text-gray-600 dark:text-gray-300">{b.blocked_at}</td>
                                        <td className="px-5 py-3 text-right">
                                            <button
                                                type="button"
                                                onClick={() => router.delete(`/admin/settings/security/blocked-ips/${b.id}`, { preserveScroll: true })}
                                                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-green-700 ring-1 ring-green-200 hover:bg-green-50 dark:text-green-300 dark:ring-green-800"
                                            >
                                                <Unlock className="h-3.5 w-3.5" /> Unblock
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </Table>
                        )}
                        <p className="px-5 pb-4 text-xs text-gray-400">A blocked address sees an “Access blocked” page on every page of the site, including login.</p>
                    </Card>
                )}
            </div>

            {blocking !== null && <BlockDialog initialIp={blocking} myIp={myIp} onClose={() => setBlocking(null)} />}
        </AppLayout>
    );
}

function BlockDialog({ initialIp, myIp, onClose }: { initialIp: string; myIp: string; onClose: () => void }) {
    const [ip, setIp] = useState(initialIp);
    const [reason, setReason] = useState('');
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [busy, setBusy] = useState(false);
    const mine = ip.trim() === myIp;

    return (
        <Dialog title="Block an IP address" subtitle="Every page will show “Access blocked” to this address until you unblock it." onClose={onClose}>
            <div className="space-y-4">
                <Field label="IP Address" required error={errors.ip || (mine ? 'This is your own current IP — blocking it would lock you out.' : undefined)}>
                    <input value={ip} onChange={(e) => setIp(e.target.value)} className={`${fieldClass} font-mono`} placeholder="e.g. 203.177.12.45" />
                </Field>
                <Field label="Reason" error={errors.reason}>
                    <input value={reason} onChange={(e) => setReason(e.target.value)} className={fieldClass} placeholder="e.g. Repeated suspicious visits" />
                </Field>
                <div className="flex flex-col-reverse gap-2 border-t border-gray-100 pt-4 sm:flex-row sm:justify-end dark:border-gray-700">
                    <button type="button" onClick={onClose} className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 dark:border-gray-600 dark:text-gray-200">
                        Cancel
                    </button>
                    <button
                        type="button"
                        disabled={!ip.trim() || mine || busy}
                        onClick={() => {
                            setBusy(true);
                            router.post(
                                '/admin/settings/security/blocked-ips',
                                { ip: ip.trim(), reason },
                                { preserveScroll: true, onError: (e) => setErrors(e), onSuccess: onClose, onFinish: () => setBusy(false) },
                            );
                        }}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                    >
                        <Ban className="h-4 w-4" /> {busy ? 'Blocking…' : 'Block IP'}
                    </button>
                </div>
            </div>
        </Dialog>
    );
}

function IpCell({ ip, mine, blocked, onFilter }: { ip: string; mine: boolean; blocked: boolean; onFilter?: () => void }) {
    return (
        <span className="inline-flex flex-wrap items-center gap-1.5">
            {onFilter ? (
                <button type="button" onClick={onFilter} title="Show only this IP" className="font-mono font-medium text-blue-700 hover:underline dark:text-blue-300">
                    {ip}
                </button>
            ) : (
                <span className="font-mono font-medium text-gray-900 dark:text-gray-100">{ip}</span>
            )}
            {mine && <span className="rounded-full bg-blue-50 px-1.5 text-[10px] font-semibold text-blue-700 dark:bg-blue-900/30 dark:text-blue-300">YOU</span>}
            {blocked && <span className="rounded-full bg-red-50 px-1.5 text-[10px] font-semibold text-red-700 dark:bg-red-900/30 dark:text-red-300">BLOCKED</span>}
        </span>
    );
}

function BlockButton({ ip, mine, blocked, onBlock }: { ip: string; mine: boolean; blocked: boolean; onBlock: (ip: string) => void }) {
    if (mine || blocked) return null;
    return (
        <button type="button" onClick={() => onBlock(ip)} className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium whitespace-nowrap text-red-700 ring-1 ring-red-200 hover:bg-red-50 dark:text-red-300 dark:ring-red-800">
            <Ban className="h-3.5 w-3.5" /> Block IP
        </button>
    );
}

function BotBadge() {
    return (
        <span className="ml-1 inline-flex items-center gap-0.5 rounded-full bg-gray-100 px-1.5 text-[10px] font-semibold text-gray-600 dark:bg-gray-700 dark:text-gray-300">
            <Bot className="h-3 w-3" /> BOT
        </span>
    );
}

function StatusChip({ status }: { status: number }) {
    const tone = status >= 500 ? 'bg-red-50 text-red-700' : status >= 400 ? 'bg-amber-50 text-amber-700' : status >= 300 ? 'bg-gray-100 text-gray-600' : 'bg-green-50 text-green-700';
    const label = status === 404 ? '404 Not found' : status === 403 ? '403 Blocked' : status >= 300 && status < 400 ? `${status} Redirect` : status >= 500 ? `${status} Error` : `${status} OK`;
    return <span className={`rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${tone}`}>{label}</span>;
}

function Card({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
    return (
        <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm dark:border-gray-700 dark:bg-gray-800">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-5 py-3 dark:border-gray-700">
                <h2 className="text-base font-semibold text-gray-900 dark:text-gray-100">{title}</h2>
                {action}
            </div>
            {children}
        </section>
    );
}

function Table({ head, children }: { head: string[]; children: React.ReactNode }) {
    return (
        <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-sm">
                <thead>
                    <tr className="text-left text-xs font-semibold tracking-wide text-gray-500 uppercase dark:text-gray-400">
                        {head.map((h, i) => (
                            <th key={i} className={`py-3 ${i === 0 ? 'px-5' : 'px-3'} ${i === head.length - 1 ? 'pr-5 text-right' : ''}`}>
                                {h}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-700">{children}</tbody>
            </table>
        </div>
    );
}

function Empty({ text }: { text: string }) {
    return <p className="px-5 py-12 text-center text-sm text-gray-500 dark:text-gray-400">{text}</p>;
}

function Kpi({ icon, tone, label, value }: { icon: React.ReactNode; tone: string; label: string; value: number }) {
    return (
        <div className="flex flex-col gap-2 rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800">
            <span className={`flex h-9 w-9 items-center justify-center rounded-lg ${tone}`}>{icon}</span>
            <span className="text-sm font-medium text-gray-600 dark:text-gray-300">{label}</span>
            <span className="text-2xl font-bold text-gray-900 dark:text-gray-100">{value}</span>
        </div>
    );
}
