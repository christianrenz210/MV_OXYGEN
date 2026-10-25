import { AdminSettingsTabs } from '@/components/admin-settings-tabs';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { Dialog, Field, fieldClass, useFlashToasts } from '@/components/purchase-orders/shared';
import AppLayout from '@/layouts/app-layout';
import { type BreadcrumbItem } from '@/types';
import { Head, Link, router } from '@inertiajs/react';
import { AlertTriangle, Ban, Bot, Code, Eye, Globe, MapPin, RefreshCw, Search, ShieldAlert, ShieldCheck, Smartphone, Unlock, UserCheck, Users, Wifi } from 'lucide-react';
import { useEffect, useState } from 'react';

/**
 * Admin → Security: who is on the site now (signed in or not) with their real
 * IP address and device, every page opened by visitors who are not signed in,
 * and blocking by device, IP address or IP range — by hand, or automatically
 * for flooding. Visits are kept for {keepDays} days.
 */

interface DeviceFields {
    device_id: string | null;
    device_label: string | null;
    device_blocked: boolean;
}

interface OnlineRow extends DeviceFields {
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

interface VisitRow extends DeviceFields {
    id: number;
    at: string;
    ip: string;
    path: string;
    status: number;
    device: string;
    is_bot: boolean;
    referer: string | null;
    refused_reason: 'outside_ph' | 'vpn' | 'attack' | 'decoy' | 'flood_network' | null;
    blocked: boolean;
}

/** Vercel's Attack Challenge Mode, switched on by the app during a flood (App\Services\AttackShield). */
interface Shield {
    configured: boolean;
    checked_live: boolean;
    on: boolean;
    until: string | null;
    automatic: boolean;
    by: string | null;
    reason: string | null;
    minutes: number;
    refused_per_5_minutes: number;
    auto_blocks_per_5_minutes: number;
}

interface Protection {
    philippines_only: boolean;
    block_vpn: boolean;
    /** On unless switched off (SecuritySetting::blocksInspect()). */
    block_inspect: boolean;
    has_key: boolean;
    refused_outside_ph: number;
    refused_vpn: number;
    refused_attack: number;
    refused_decoy: number;
    refused_network: number;
    network_per_minute: number;
    network_slow_minutes: number;
    shield: Shield;
    lookups_today: number;
    lookup_limit: number;
}

interface BlockedRow {
    key: string;
    id: number;
    type: 'ip' | 'range' | 'device';
    value: string;
    detail: string | null;
    reason: string | null;
    source: 'manual' | 'auto_flood' | 'auto_device' | 'auto_scan';
    source_label: string;
    blocked_by: string;
    blocked_at: string;
    unblock_url: string;
}

/** What the Block dialog starts with: an IP, and the device seen with it if any. */
interface BlockTarget {
    ip: string;
    deviceId?: string | null;
    deviceLabel?: string | null;
}

interface Props {
    tab: 'online' | 'visits' | 'blocked';
    myIp: string;
    myDevice: string;
    floodPerMinute: number;
    onlineMinutes: number;
    keepDays: number;
    kpis: { online_users: number; online_visitors: number; visits_today: number; visitor_ips_today: number; blocked: number };
    online: OnlineRow[];
    visits: { data: VisitRow[]; links: { url: string | null; label: string; active: boolean }[]; total: number; from: number | null; to: number | null };
    filters: { ip: string; device: string; bots: boolean };
    blocked: BlockedRow[];
    protection: Protection;
}

const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Dashboard', href: '/dashboard' },
    { title: 'Admin Settings', href: '/admin/settings' },
    { title: 'Security', href: '/admin/settings/security' },
];

const ago = (s: number) => (s < 60 ? `${s}s ago` : `${Math.floor(s / 60)} min ago`);

export default function AdminSecurity({ tab, myIp, myDevice, floodPerMinute, onlineMinutes, keepDays, kpis, online, visits, filters, blocked, protection }: Props) {
    useFlashToasts();
    const [blocking, setBlocking] = useState<BlockTarget | null>(null);
    const [blockingDevice, setBlockingDevice] = useState<{ id: string; label: string } | null>(null);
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
        { key: 'blocked', label: `Blocked (${kpis.blocked})`, icon: <Ban className="h-4 w-4" /> },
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
                            Who is on the site, from which IP address and device — signed in or not. Visitor pages are kept for {keepDays} days.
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
                    <Kpi icon={<ShieldAlert className="h-5 w-5" />} tone="bg-red-50 text-red-600 dark:bg-red-900/30 dark:text-red-300" label="Blocked (devices + IPs)" value={kpis.blocked} />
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
                                            <DeviceTag row={o} myDevice={myDevice} />
                                        </td>
                                        <td className="max-w-[220px] truncate px-3 py-3 font-mono text-xs text-gray-600 dark:text-gray-300" title={o.page ?? ''}>
                                            {o.page ?? (o.signed_in ? '—' : '')}
                                        </td>
                                        <td className="px-3 py-3 whitespace-nowrap text-gray-600 dark:text-gray-300" title={o.last_active}>
                                            {ago(o.seconds_ago)}
                                        </td>
                                        <td className="px-5 py-3 text-right">
                                            <RowActions row={o} myIp={myIp} myDevice={myDevice} onBlockIp={setBlocking} onBlockDevice={setBlockingDevice} />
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
                                    go({ tab: 'visits', ip: ipFilter, device: filters.device, bots: filters.bots });
                                }}
                            >
                                <label className="relative">
                                    <Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-gray-400" />
                                    <input value={ipFilter} onChange={(e) => setIpFilter(e.target.value)} placeholder="Search IP address…" className={`${fieldClass} w-48 py-1.5 pl-8`} />
                                </label>
                                <label className="flex items-center gap-1.5 text-sm text-gray-600 dark:text-gray-300">
                                    <input type="checkbox" checked={filters.bots} onChange={(e) => go({ tab: 'visits', ip: ipFilter, device: filters.device, bots: e.target.checked })} />
                                    Show bots
                                </label>
                                {filters.device && (
                                    <button
                                        type="button"
                                        onClick={() => go({ tab: 'visits', ip: ipFilter, bots: filters.bots })}
                                        className="rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700 dark:bg-blue-900/30 dark:text-blue-300"
                                    >
                                        Device D-{filters.device.slice(0, 6).toUpperCase()} ✕
                                    </button>
                                )}
                            </form>
                        }
                    >
                        {visits.data.length === 0 ? (
                            <Empty text={filters.ip || filters.device ? 'No visit matches that filter.' : 'No visitor pages recorded yet.'} />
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
                                            <StatusChip
                                                status={v.status}
                                                decoy={v.refused_reason === 'attack' || v.refused_reason === 'decoy' || v.refused_reason === 'flood_network'}
                                            />
                                            {v.refused_reason && (
                                                <span
                                                    className={`mt-1 block w-fit rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                                        v.refused_reason === 'attack' || v.refused_reason === 'decoy' || v.refused_reason === 'flood_network'
                                                            ? 'bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300'
                                                            : 'bg-amber-50 text-amber-800 dark:bg-amber-900/30 dark:text-amber-200'
                                                    }`}
                                                >
                                                    {v.refused_reason === 'attack'
                                                        ? 'Attack'
                                                        : v.refused_reason === 'decoy'
                                                          ? 'Flood / auto-blocked'
                                                          : v.refused_reason === 'flood_network'
                                                            ? 'Flood (network)'
                                                            : v.refused_reason === 'vpn'
                                                            ? 'VPN'
                                                            : 'Outside PH'}
                                                </span>
                                            )}
                                        </td>
                                        <td className="px-3 py-2.5 text-gray-700 dark:text-gray-200">
                                            {v.device} {v.is_bot && <BotBadge />}
                                            <DeviceTag
                                                row={v}
                                                myDevice={myDevice}
                                                onFilter={v.device_id ? () => go({ tab: 'visits', device: v.device_id ?? '', bots: filters.bots }) : undefined}
                                            />
                                        </td>
                                        <td className="px-5 py-2.5 text-right">
                                            <RowActions row={v} myIp={myIp} myDevice={myDevice} onBlockIp={setBlocking} onBlockDevice={setBlockingDevice} />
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

                {tab === 'blocked' && <ProtectionCard protection={protection} />}

                {tab === 'blocked' && (
                    <Card
                        title="Blocked devices, IP addresses and ranges"
                        action={
                            <button type="button" onClick={() => setBlocking({ ip: '' })} className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-red-700">
                                <Ban className="h-4 w-4" /> Block an IP or range
                            </button>
                        }
                    >
                        {blocked.length === 0 ? (
                            <Empty text="Nothing is blocked." />
                        ) : (
                            <Table head={['Blocked', 'Source', 'Reason', 'Blocked by', 'Since', '']}>
                                {blocked.map((b) => (
                                    <tr key={b.key} className="align-top">
                                        <td className="px-5 py-3">
                                            <span className="inline-flex items-center gap-1.5">
                                                <TypeChip type={b.type} />
                                                <span className="font-mono font-semibold text-gray-900 dark:text-gray-100">{b.value}</span>
                                            </span>
                                            {b.detail && <span className="mt-0.5 block text-xs text-gray-500 dark:text-gray-400">{b.detail}</span>}
                                        </td>
                                        <td className="px-3 py-3">
                                            <span
                                                className={`rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${
                                                    b.source === 'manual'
                                                        ? 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200'
                                                        : 'bg-amber-50 text-amber-800 dark:bg-amber-900/30 dark:text-amber-200'
                                                }`}
                                            >
                                                {b.source_label}
                                            </span>
                                        </td>
                                        <td className="px-3 py-3 text-gray-700 dark:text-gray-200">{b.reason ?? '—'}</td>
                                        <td className="px-3 py-3 text-gray-600 dark:text-gray-300">{b.blocked_by}</td>
                                        <td className="px-3 py-3 whitespace-nowrap text-gray-600 dark:text-gray-300">{b.blocked_at}</td>
                                        <td className="px-5 py-3 text-right">
                                            <button
                                                type="button"
                                                onClick={() => router.delete(b.unblock_url, { preserveScroll: true })}
                                                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-green-700 ring-1 ring-green-200 hover:bg-green-50 dark:text-green-300 dark:ring-green-800"
                                            >
                                                <Unlock className="h-3.5 w-3.5" /> Unblock
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </Table>
                        )}
                        <div className="space-y-1 px-5 pb-4 text-xs text-gray-400">
                            <p>Blocked devices, addresses and ranges see an “Access blocked” page on every page of the site, including login.</p>
                            <p>
                                A blocked <strong>device</strong> stays blocked on any IP (mobile data, Wi-Fi, VPN), and every new IP it turns up on is blocked too. Unblocking the device
                                also unblocks those IPs.
                            </p>
                            <p>Automatic: more than {floodPerMinute} pages in one minute from one device or IP is blocked until you unblock it.</p>
                        </div>
                    </Card>
                )}
            </div>

            {blocking !== null && <BlockDialog target={blocking} myIp={myIp} myDevice={myDevice} onClose={() => setBlocking(null)} />}
            {blockingDevice !== null && <BlockDeviceDialog device={blockingDevice} onClose={() => setBlockingDevice(null)} />}
        </AppLayout>
    );
}

function BlockDialog({ target, myIp, myDevice, onClose }: { target: BlockTarget; myIp: string; myDevice: string; onClose: () => void }) {
    const [ip, setIp] = useState(target.ip);
    const [reason, setReason] = useState('');
    const canAlsoBlockDevice = !!target.deviceId && target.deviceId !== myDevice;
    const [alsoDevice, setAlsoDevice] = useState(canAlsoBlockDevice);
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [busy, setBusy] = useState(false);
    const value = ip.trim();
    const mine = value === myIp;
    const isRange = value.includes('/');

    return (
        <Dialog title="Block an IP address or range" subtitle="Every page will show “Access blocked” to it until you unblock it." onClose={onClose}>
            <div className="space-y-4">
                <Field label="IP address or range" required error={errors.ip || (mine ? 'This is your own current IP — blocking it would lock you out.' : undefined)}>
                    <input value={ip} onChange={(e) => setIp(e.target.value)} className={`${fieldClass} font-mono`} placeholder="e.g. 203.177.12.45 or 45.128.37.0/24" />
                </Field>
                {isRange && (
                    <p className="flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-900/30 dark:text-amber-200">
                        <AlertTriangle className="mt-0.5 h-4 w-4 flex-none" />
                        A range blocks every address in it. Mobile networks share their addresses between many customers, so a range from a mobile network (like 139.135.192.0/24)
                        can block real customers too. Ranges are best for VPN or server addresses.
                    </p>
                )}
                <Field label="Reason" error={errors.reason}>
                    <input value={reason} onChange={(e) => setReason(e.target.value)} className={fieldClass} placeholder="e.g. Repeated suspicious visits" />
                </Field>
                {canAlsoBlockDevice && (
                    <label className="flex items-start gap-2 text-sm text-gray-700 dark:text-gray-200">
                        <input type="checkbox" className="mt-0.5" checked={alsoDevice} onChange={(e) => setAlsoDevice(e.target.checked)} />
                        <span>
                            Also block device <span className="font-mono font-semibold">{target.deviceLabel}</span> on any IP
                            <span className="block text-xs text-gray-500 dark:text-gray-400">Recommended: phones change IP often (mobile data, VPN).</span>
                        </span>
                    </label>
                )}
                <div className="flex flex-col-reverse gap-2 border-t border-gray-100 pt-4 sm:flex-row sm:justify-end dark:border-gray-700">
                    <button type="button" onClick={onClose} className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 dark:border-gray-600 dark:text-gray-200">
                        Cancel
                    </button>
                    <button
                        type="button"
                        disabled={!value || mine || busy}
                        onClick={() => {
                            setBusy(true);
                            router.post(
                                '/admin/settings/security/blocked-ips',
                                { ip: value, reason, device_id: alsoDevice && canAlsoBlockDevice ? target.deviceId : null },
                                { preserveScroll: true, onError: (e) => setErrors(e), onSuccess: onClose, onFinish: () => setBusy(false) },
                            );
                        }}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                    >
                        <Ban className="h-4 w-4" /> {busy ? 'Blocking…' : isRange ? 'Block range' : 'Block IP'}
                    </button>
                </div>
            </div>
        </Dialog>
    );
}

/** "Philippines only" and "Block VPN and server IPs": off until the admin turns them on. "Block Inspect": on until turned off. */
function ProtectionCard({ protection: p }: { protection: Protection }) {
    const [busy, setBusy] = useState<string | null>(null);
    const toggle = (key: 'philippines_only' | 'block_vpn' | 'block_inspect', on: boolean) => {
        setBusy(key);
        router.post('/admin/settings/security/protection', { [key]: on }, { preserveScroll: true, onFinish: () => setBusy(null) });
    };

    return (
        <Card title="Protection">
            <div className="grid gap-4 p-5 md:grid-cols-2">
                <ProtectionSwitch
                    icon={<MapPin className="h-5 w-5" />}
                    title="Philippines only"
                    text="Visitors from outside the Philippines see “MV Oxygen Trading is only available in the Philippines”. Customers abroad (e.g. OFWs) are refused too."
                    on={p.philippines_only}
                    busy={busy === 'philippines_only'}
                    onChange={(on) => toggle('philippines_only', on)}
                    stat={`${p.refused_outside_ph} refused in the last 24 hours`}
                />
                <ProtectionSwitch
                    icon={<Wifi className="h-5 w-5" />}
                    title="Block VPN and server IPs"
                    text="Visitors on a VPN, proxy or server connection see “Please turn off your VPN or proxy”. Each new IP is checked once with proxycheck.io and remembered for 30 days."
                    on={p.block_vpn}
                    busy={busy === 'block_vpn'}
                    onChange={(on) => toggle('block_vpn', on)}
                    stat={`${p.refused_vpn} refused in the last 24 hours · ${p.lookups_today} / ${p.lookup_limit} lookups today`}
                />
                <ProtectionSwitch
                    icon={<Code className="h-5 w-5" />}
                    title="Block Inspect"
                    text="Turns off F12, Ctrl+Shift+I/J/C, Ctrl+U (View Source), Ctrl+S and the right-click menu on every page. The browser's own menu can still open its developer tools; the desktop app has them off for good."
                    on={p.block_inspect}
                    busy={busy === 'block_inspect'}
                    onChange={(on) => toggle('block_inspect', on)}
                    stat={p.block_inspect ? 'Right-click and Inspect shortcuts are off for everyone' : 'Right-click and Inspect shortcuts work normally'}
                />
            </div>
            <ShieldPanel shield={p.shield} />
            <p className="mx-5 mb-3 flex items-center gap-2 rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-700 dark:bg-gray-900/40 dark:text-gray-200">
                <Wifi className="h-4 w-4 flex-none" />
                Flooding networks slowed in the last 24 hours: <strong>{p.refused_network}</strong> pages refused
                <span className="text-xs text-gray-500 dark:text-gray-400">
                    · over {p.network_per_minute} pages a minute from one network (e.g. 139.135.192.x) gets the fake “site paused” for {p.network_slow_minutes}{' '}
                    minutes, then it ends by itself. Staff devices always pass.
                </span>
            </p>
            <p className="mx-5 mb-3 flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 dark:bg-red-900/20 dark:text-red-200">
                <ShieldAlert className="h-4 w-4 flex-none" />
                Attack scans blocked in the last 24 hours: <strong>{p.refused_attack}</strong>
                <span className="text-xs text-red-700/80 dark:text-red-300/80">· always on: scanner tools (OWASP ZAP, sqlmap…), attack payloads and trap paths</span>
            </p>
            <p className="mx-5 mb-3 flex items-center gap-2 rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-700 dark:bg-gray-900/40 dark:text-gray-200">
                <ShieldAlert className="h-4 w-4 flex-none" />
                Fake “site paused” answers in the last 24 hours: <strong>{p.refused_decoy}</strong>
                <span className="text-xs text-gray-500 dark:text-gray-400">
                    · floods, attack scans and automatically blocked devices see Vercel’s “deployment paused” error instead of “Access blocked”, so they think the
                    site is down. Devices you block by hand still see “Access blocked”.{' '}
                    <a href="/admin/settings/security/paused-preview" target="_blank" rel="noreferrer" className="font-medium text-blue-600 hover:underline dark:text-blue-400">
                        See what they see
                    </a>
                </span>
            </p>
            <p className="px-5 pb-4 text-xs text-gray-400">
                Never refused by these switches: staff devices (any browser that has signed in to a staff account, including this one), real Google and Bing
                crawlers, and the payment webhook. If a lookup fails or the day’s free lookups run out, visitors are let in.
            </p>
        </Card>
    );
}

/** The flood shield: Vercel's Attack Challenge Mode, on by itself during a flood, or by hand from here. */
function ShieldPanel({ shield: s }: { shield: Shield }) {
    const [busy, setBusy] = useState(false);
    const send = (on: boolean, hours?: number) => {
        setBusy(true);
        router.post('/admin/settings/security/shield', on ? { on, hours } : { on }, { preserveScroll: true, onFinish: () => setBusy(false) });
    };
    const button =
        'rounded-lg border px-3 py-1.5 text-sm font-medium disabled:opacity-50 border-gray-300 text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-700/50';

    return (
        <div
            className={`mx-5 mb-3 rounded-xl border p-4 ${s.on ? 'border-amber-300 bg-amber-50/70 dark:border-amber-800 dark:bg-amber-900/20' : 'border-gray-200 dark:border-gray-700'}`}
        >
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                    <span
                        className={`flex h-9 w-9 flex-none items-center justify-center rounded-lg ${s.on ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300' : 'bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-300'}`}
                    >
                        <ShieldCheck className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                        <p className="font-semibold text-gray-900 dark:text-gray-100">
                            Flood shield (Vercel Attack Challenge Mode):{' '}
                            <span className={s.on ? 'text-amber-700 dark:text-amber-300' : 'text-gray-500 dark:text-gray-400'}>{s.on ? 'ON' : 'OFF'}</span>
                        </p>
                        <p className="mt-0.5 text-sm text-gray-600 dark:text-gray-300">
                            {s.on
                                ? `${s.automatic ? 'On automatically' : `Turned on by ${s.by}`} until ${s.until} — every visitor gets a browser check for about a second; scripts are stopped at Vercel’s edge.`
                                : `Turns on by itself for ${s.minutes} minutes when there are over ${s.refused_per_5_minutes} refused requests, or ${s.auto_blocks_per_5_minutes} automatic blocks, in 5 minutes. Admins are emailed.`}
                        </p>
                        {s.reason && <p className="mt-0.5 text-xs text-amber-800 dark:text-amber-200">Set off by: {s.reason}</p>}
                        {!s.configured && (
                            <p className="mt-1 flex items-center gap-1.5 text-xs text-red-700 dark:text-red-300">
                                <AlertTriangle className="h-3.5 w-3.5 flex-none" />
                                Not connected to Vercel yet: add VERCEL_API_TOKEN and VERCEL_PROJECT_ID in Vercel’s environment settings. Until then a flood
                                only emails the admins.
                            </p>
                        )}
                        {s.configured && !s.checked_live && (
                            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Could not ask Vercel just now; showing what this site last set.</p>
                        )}
                    </div>
                </div>
                {s.configured && (
                    <div className="flex flex-wrap gap-2">
                        {s.on ? (
                            <>
                                <button type="button" disabled={busy} onClick={() => send(true, 24)} className={button}>
                                    Keep on 24 h
                                </button>
                                <button type="button" disabled={busy} onClick={() => send(false)} className={button}>
                                    Turn off now
                                </button>
                            </>
                        ) : (
                            <>
                                <button type="button" disabled={busy} onClick={() => send(true, 1)} className={button}>
                                    Turn on for 1 hour
                                </button>
                                <button type="button" disabled={busy} onClick={() => send(true, 24)} className={button}>
                                    Turn on for 24 h
                                </button>
                            </>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}

function ProtectionSwitch({
    icon,
    title,
    text,
    on,
    busy,
    disabled = false,
    onChange,
    stat,
    warning,
}: {
    icon: React.ReactNode;
    title: string;
    text: string;
    on: boolean;
    busy: boolean;
    disabled?: boolean;
    onChange: (on: boolean) => void;
    stat: string;
    warning?: string;
}) {
    return (
        <div className={`rounded-xl border p-4 ${on ? 'border-green-300 bg-green-50/60 dark:border-green-800 dark:bg-green-900/20' : 'border-gray-200 dark:border-gray-700'}`}>
            <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                    <span className={`flex h-9 w-9 flex-none items-center justify-center rounded-lg ${on ? 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300' : 'bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-300'}`}>
                        {icon}
                    </span>
                    <div>
                        <p className="font-semibold text-gray-900 dark:text-gray-100">{title}</p>
                        <p className="mt-0.5 text-sm text-gray-600 dark:text-gray-300">{text}</p>
                    </div>
                </div>
                <button
                    type="button"
                    role="switch"
                    aria-checked={on}
                    aria-label={title}
                    disabled={busy || disabled}
                    onClick={() => onChange(!on)}
                    className={`relative inline-flex h-6 w-11 flex-none items-center rounded-full transition-colors disabled:opacity-50 ${on ? 'bg-green-600' : 'bg-gray-300 dark:bg-gray-600'}`}
                >
                    <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${on ? 'translate-x-5' : 'translate-x-0.5'}`} />
                </button>
            </div>
            <p className="mt-3 text-xs font-medium text-gray-500 dark:text-gray-400">
                {on ? 'ON' : 'OFF'} · {stat}
            </p>
            {warning && (
                <p className="mt-2 flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-300">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-none" /> {warning}
                </p>
            )}
        </div>
    );
}

function BlockDeviceDialog({ device, onClose }: { device: { id: string; label: string }; onClose: () => void }) {
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);

    return (
        <Dialog title={`Block device ${device.label}`} subtitle="This browser is blocked on every IP — mobile data, Wi-Fi or VPN." onClose={onClose}>
            <div className="space-y-4">
                <p className="text-sm text-gray-600 dark:text-gray-300">
                    Every new IP this device turns up on is blocked as well. Unblocking the device later also unblocks those IPs.
                </p>
                <Field label="Reason">
                    <input value={reason} onChange={(e) => setReason(e.target.value)} className={fieldClass} placeholder="e.g. Came back on another IP after being blocked" />
                </Field>
                <div className="flex flex-col-reverse gap-2 border-t border-gray-100 pt-4 sm:flex-row sm:justify-end dark:border-gray-700">
                    <button type="button" onClick={onClose} className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 dark:border-gray-600 dark:text-gray-200">
                        Cancel
                    </button>
                    <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                            setBusy(true);
                            router.post(
                                '/admin/settings/security/blocked-devices',
                                { device_id: device.id, reason },
                                { preserveScroll: true, onSuccess: onClose, onFinish: () => setBusy(false) },
                            );
                        }}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                    >
                        <Smartphone className="h-4 w-4" /> {busy ? 'Blocking…' : 'Block device'}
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

/** Block IP (with the device ticked) and Block device, hidden for the admin's own and anything already blocked. */
function RowActions({
    row,
    myIp,
    myDevice,
    onBlockIp,
    onBlockDevice,
}: {
    row: { ip: string; blocked: boolean } & DeviceFields;
    myIp: string;
    myDevice: string;
    onBlockIp: (t: BlockTarget) => void;
    onBlockDevice: (d: { id: string; label: string }) => void;
}) {
    const ipButton = row.ip !== myIp && !row.blocked;
    const deviceButton = !!row.device_id && row.device_id !== myDevice && !row.device_blocked;
    if (!ipButton && !deviceButton) return null;

    return (
        <span className="inline-flex flex-wrap justify-end gap-1.5">
            {ipButton && (
                <button
                    type="button"
                    onClick={() => onBlockIp({ ip: row.ip, deviceId: row.device_blocked ? null : row.device_id, deviceLabel: row.device_label })}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium whitespace-nowrap text-red-700 ring-1 ring-red-200 hover:bg-red-50 dark:text-red-300 dark:ring-red-800"
                >
                    <Ban className="h-3.5 w-3.5" /> Block IP
                </button>
            )}
            {deviceButton && (
                <button
                    type="button"
                    onClick={() => onBlockDevice({ id: row.device_id as string, label: row.device_label ?? '' })}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium whitespace-nowrap text-red-700 ring-1 ring-red-200 hover:bg-red-50 dark:text-red-300 dark:ring-red-800"
                >
                    <Smartphone className="h-3.5 w-3.5" /> Block device
                </button>
            )}
        </span>
    );
}

function DeviceTag({ row, myDevice, onFilter }: { row: DeviceFields; myDevice: string; onFilter?: () => void }) {
    if (!row.device_label) return null;
    const label = (
        <span className="font-mono text-xs">{row.device_label}</span>
    );

    return (
        <span className="mt-0.5 flex flex-wrap items-center gap-1.5">
            {onFilter ? (
                <button type="button" onClick={onFilter} title="Show only this device" className="text-blue-700 hover:underline dark:text-blue-300">
                    {label}
                </button>
            ) : (
                <span className="text-gray-500 dark:text-gray-400">{label}</span>
            )}
            {row.device_id === myDevice && <span className="rounded-full bg-blue-50 px-1.5 text-[10px] font-semibold text-blue-700 dark:bg-blue-900/30 dark:text-blue-300">YOU</span>}
            {row.device_blocked && <span className="rounded-full bg-red-50 px-1.5 text-[10px] font-semibold text-red-700 dark:bg-red-900/30 dark:text-red-300">BLOCKED</span>}
        </span>
    );
}

function TypeChip({ type }: { type: BlockedRow['type'] }) {
    const label = type === 'device' ? 'Device' : type === 'range' ? 'Range' : 'IP';
    const tone =
        type === 'device'
            ? 'bg-violet-50 text-violet-700 dark:bg-violet-900/30 dark:text-violet-300'
            : type === 'range'
              ? 'bg-orange-50 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300'
              : 'bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300';
    return <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wide uppercase ${tone}`}>{label}</span>;
}

function BotBadge() {
    return (
        <span className="ml-1 inline-flex items-center gap-0.5 rounded-full bg-gray-100 px-1.5 text-[10px] font-semibold text-gray-600 dark:bg-gray-700 dark:text-gray-300">
            <Bot className="h-3 w-3" /> BOT
        </span>
    );
}

/** decoy: the attacker was shown a fake Vercel "deployment paused" (503) instead of being told they were blocked. */
function StatusChip({ status, decoy = false }: { status: number; decoy?: boolean }) {
    if (decoy && status === 503) {
        return <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium whitespace-nowrap text-red-700">503 Fake “paused”</span>;
    }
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
