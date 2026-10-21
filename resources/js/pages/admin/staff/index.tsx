import AppLayout from '@/layouts/app-layout';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { type BreadcrumbItem } from '@/types';
import { Head, Link, useForm, usePage } from '@inertiajs/react';
import { AlertTriangle, Bike, CheckCircle2, Clock, Eye, EyeOff, FileWarning, Plus, Search, ShoppingCart, UserCog, Users, X } from 'lucide-react';
import { FormEventHandler, useEffect, useMemo, useState } from 'react';
import { showAlert } from '@/lib/toast';
import { Chip, RoleBadge, StaffAvatar } from '@/components/staff/staff-ui';
import { formatPhoneNumber, sanitizePhoneDigits, stripCountryCode } from '@/utils/phone';
import { nameOnly } from '@/lib/utils';

interface RequirementSummary {
    required_total: number;
    required_on_file: number;
    complete: boolean;
    missing: string[];
    expired: string[];
    expiring: string[];
    pending: string[];
}

interface CashierActivity {
    on_duty: boolean;
    shift_code: string | null;
    shift_since: string | null;
    last_shift: string | null;
}

interface RiderActivity {
    on_duty: boolean;
    today_total: number;
    today_done: number;
    in_progress: number;
    completed: number;
}

export interface StaffRow {
    id: number;
    code: string;
    name: string;
    email: string;
    phone: string | null;
    role: 'cashier' | 'rider';
    role_label: string;
    status: string;
    profile_image: string | null;
    date_hired: string | null;
    joined: string | null;
    requirements: RequirementSummary;
    activity: CashierActivity | RiderActivity;
}

interface Props {
    staff: StaffRow[];
    roles: Record<string, string>;
    stats: { total: number; cashiers: number; riders: number; on_duty: number; incomplete: number };
    breadcrumbs: BreadcrumbItem[];
}

type Tab = 'all' | 'cashier' | 'rider' | 'archived';

function RequirementsCell({ r }: { r: RequirementSummary }) {
    const pct = r.required_total ? Math.round((r.required_on_file / r.required_total) * 100) : 0;
    return (
        <div className="min-w-[170px]">
            <div className="flex items-center justify-between text-xs">
                <span className={`font-semibold ${r.complete ? 'text-green-700 dark:text-green-400' : 'text-gray-700 dark:text-gray-300'}`}>
                    {r.required_on_file} of {r.required_total} on file
                </span>
                {r.complete && <CheckCircle2 className="h-4 w-4 text-green-600" />}
            </div>
            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700">
                <div className={`h-full rounded-full ${r.complete ? 'bg-green-500' : 'bg-amber-500'}`} style={{ width: `${pct}%` }} />
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1">
                {r.expired.length > 0 && <Chip tone="red" title={r.expired.join(', ')}>{r.expired.length} expired</Chip>}
                {r.missing.length > 0 && <Chip tone="gray" title={r.missing.join(', ')}>{r.missing.length} missing</Chip>}
                {r.expiring.length > 0 && <Chip tone="amber" title={r.expiring.join(', ')}>{r.expiring.length} expiring</Chip>}
                {r.pending.length > 0 && <Chip tone="blue" title={r.pending.join(', ')}>{r.pending.length} to verify</Chip>}
            </div>
        </div>
    );
}

function ActivityCell({ row }: { row: StaffRow }) {
    if (row.status === 'archived') return <span className="text-xs italic text-gray-400">Archived</span>;
    if (row.role === 'cashier') {
        const a = row.activity as CashierActivity;
        return a.on_duty ? (
            <div className="text-xs">
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                    <span className="h-2 w-2 rounded-full bg-emerald-500" /> On shift since {a.shift_since}
                </span>
                <p className="text-gray-500 dark:text-gray-400">{a.shift_code}</p>
            </div>
        ) : (
            <div className="text-xs text-gray-500 dark:text-gray-400">{a.last_shift ? `Last shift ${a.last_shift}` : 'No shifts yet'}</div>
        );
    }
    const a = row.activity as RiderActivity;
    return (
        <div className="text-xs">
            {a.on_duty ? (
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                    <span className="h-2 w-2 rounded-full bg-emerald-500" /> {a.in_progress} out on the road
                </span>
            ) : (
                <span className="text-gray-600 dark:text-gray-300">{a.today_total ? `${a.today_done} of ${a.today_total} tasks done today` : 'No tasks today'}</span>
            )}
            <p className="text-gray-500 dark:text-gray-400">{a.completed} completed in total</p>
        </div>
    );
}

export default function StaffIndex({ staff, roles, stats, breadcrumbs }: Props) {
    const { flash } = usePage<{ flash?: { success?: string; error?: string } }>().props;
    useEffect(() => {
        if (flash?.success) showAlert('Done', flash.success, 'success');
        if (flash?.error) showAlert('Could not continue', flash.error, 'error');
    }, [flash?.success, flash?.error]);

    const [tab, setTab] = useState<Tab>('all');
    const [search, setSearch] = useState('');
    const [showAdd, setShowAdd] = useState(false);

    const visible = useMemo(() => {
        const q = search.trim().toLowerCase();
        return staff.filter((s) => {
            if (tab === 'archived' ? s.status !== 'archived' : s.status === 'archived') return false;
            if ((tab === 'cashier' || tab === 'rider') && s.role !== tab) return false;
            if (!q) return true;
            return [s.name, s.email, s.phone ?? '', s.code].some((v) => v.toLowerCase().includes(q));
        });
    }, [staff, tab, search]);

    const archivedCount = staff.filter((s) => s.status === 'archived').length;
    const tabs: { key: Tab; label: string; count: number }[] = [
        { key: 'all', label: 'All Staff', count: stats.total },
        { key: 'cashier', label: 'Cashiers', count: stats.cashiers },
        { key: 'rider', label: 'Delivery Riders', count: stats.riders },
        { key: 'archived', label: 'Archived', count: archivedCount },
    ];

    return (
        <AppLayout>
            <Head title="Staff" />
            <div className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8">
                <div className="flex items-center space-x-2 text-sm text-muted-foreground">
                    <Breadcrumbs breadcrumbs={breadcrumbs} />
                </div>

                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                        <h1 className="text-3xl font-bold tracking-tight">Staff</h1>
                        <p className="text-muted-foreground">Cashiers and delivery riders — their details, requirements and what they are doing today.</p>
                    </div>
                    <button
                        type="button"
                        onClick={() => setShowAdd(true)}
                        className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
                    >
                        <Plus className="h-4 w-4" /> Add Staff
                    </button>
                </div>

                {/* Summary */}
                <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
                    {[
                        { label: 'Active Staff', value: stats.total, icon: Users, tone: 'border-indigo-500 text-indigo-600' },
                        { label: 'Cashiers', value: stats.cashiers, icon: ShoppingCart, tone: 'border-violet-500 text-violet-600' },
                        { label: 'Delivery Riders', value: stats.riders, icon: Bike, tone: 'border-sky-500 text-sky-600' },
                        { label: 'On Duty Now', value: stats.on_duty, icon: Clock, tone: 'border-emerald-500 text-emerald-600' },
                        { label: 'Incomplete Requirements', value: stats.incomplete, icon: FileWarning, tone: 'border-amber-500 text-amber-600' },
                    ].map(({ label, value, icon: Icon, tone }) => (
                        <div key={label} className={`rounded-xl border-l-4 bg-white p-4 shadow dark:bg-gray-800 ${tone.split(' ')[0]}`}>
                            <div className="flex items-center justify-between">
                                <div>
                                    <p className="text-sm text-gray-500 dark:text-gray-400">{label}</p>
                                    <p className={`text-2xl font-bold ${tone.split(' ')[1]}`}>{value}</p>
                                </div>
                                <Icon className={`h-6 w-6 ${tone.split(' ')[1]}`} />
                            </div>
                        </div>
                    ))}
                </div>

                <div className="rounded-2xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800">
                    <div className="flex flex-col gap-3 border-b border-gray-200 p-4 dark:border-gray-700 lg:flex-row lg:items-center lg:justify-between">
                        <div className="flex flex-wrap gap-2">
                            {tabs.map((t) => (
                                <button
                                    key={t.key}
                                    type="button"
                                    onClick={() => setTab(t.key)}
                                    className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                                        tab === t.key ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-700 dark:text-gray-200'
                                    }`}
                                >
                                    {t.label} <span className="opacity-75">({t.count})</span>
                                </button>
                            ))}
                        </div>
                        <div className="relative w-full lg:w-72">
                            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                            <input
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                placeholder="Search name, email, number, ID…"
                                className="w-full rounded-lg border border-gray-300 bg-white py-2 pl-9 pr-3 text-sm dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100"
                            />
                        </div>
                    </div>

                    {visible.length === 0 ? (
                        <div className="py-16 text-center text-sm text-gray-500 dark:text-gray-400">
                            <UserCog className="mx-auto mb-3 h-10 w-10 text-gray-300" />
                            {staff.length === 0 ? 'No staff yet. Click "Add Staff" to create a cashier or rider account.' : 'No staff match this view.'}
                        </div>
                    ) : (
                        <>
                            {/* Wide screens: everyone, every detail, side by side */}
                            <div className="hidden overflow-x-auto lg:block">
                                <table className="w-full text-sm">
                                    <thead>
                                        <tr className="border-b border-gray-200 text-left text-[11.5px] font-bold uppercase tracking-wide text-gray-400 dark:border-gray-700">
                                            <th className="px-4 py-3">Staff</th>
                                            <th className="px-4 py-3">Role</th>
                                            <th className="px-4 py-3">Contact</th>
                                            <th className="px-4 py-3">Requirements</th>
                                            <th className="px-4 py-3">Today</th>
                                            <th className="px-4 py-3">Hired</th>
                                            <th className="px-4 py-3 text-right">Action</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {visible.map((s) => (
                                            <tr key={s.id} className="border-b border-gray-100 last:border-0 hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-700/40">
                                                <td className="px-4 py-3">
                                                    <div className="flex items-center gap-3">
                                                        <StaffAvatar name={s.name} image={s.profile_image} />
                                                        <div>
                                                            <p className="font-semibold text-gray-900 dark:text-gray-100">{s.name}</p>
                                                            <p className="text-xs text-gray-500 dark:text-gray-400">{s.code}</p>
                                                        </div>
                                                    </div>
                                                </td>
                                                <td className="px-4 py-3"><RoleBadge role={s.role} label={s.role_label} /></td>
                                                <td className="px-4 py-3 text-xs">
                                                    <p className="font-mono text-gray-800 dark:text-gray-200">{s.phone ?? <span className="font-sans italic text-gray-400">No number</span>}</p>
                                                    <p className="text-gray-500 dark:text-gray-400">{s.email}</p>
                                                </td>
                                                <td className="px-4 py-3"><RequirementsCell r={s.requirements} /></td>
                                                <td className="px-4 py-3"><ActivityCell row={s} /></td>
                                                <td className="px-4 py-3 text-xs text-gray-600 dark:text-gray-300">{s.date_hired ?? s.joined ?? '—'}</td>
                                                <td className="px-4 py-3 text-right">
                                                    <Link href={`/admin/staff/${s.id}`} className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-100 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-700">
                                                        <Eye className="h-3.5 w-3.5" /> View
                                                    </Link>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>

                            {/* Phones and tablets: one card each */}
                            <div className="grid gap-3 p-4 sm:grid-cols-2 lg:hidden">
                                {visible.map((s) => (
                                    <Link key={s.id} href={`/admin/staff/${s.id}`} className="rounded-xl border border-gray-200 p-4 hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-700/40">
                                        <div className="flex items-center gap-3">
                                            <StaffAvatar name={s.name} image={s.profile_image} />
                                            <div className="min-w-0">
                                                <p className="truncate font-semibold text-gray-900 dark:text-gray-100">{s.name}</p>
                                                <RoleBadge role={s.role} label={s.role_label} />
                                            </div>
                                        </div>
                                        <p className="mt-3 font-mono text-xs text-gray-700 dark:text-gray-300">{s.phone ?? '—'} · <span className="font-sans">{s.email}</span></p>
                                        <div className="mt-3"><RequirementsCell r={s.requirements} /></div>
                                        <div className="mt-3"><ActivityCell row={s} /></div>
                                    </Link>
                                ))}
                            </div>
                        </>
                    )}
                </div>

                {stats.incomplete > 0 && (
                    <p className="flex items-center gap-2 text-sm text-amber-700 dark:text-amber-400">
                        <AlertTriangle className="h-4 w-4" />
                        {stats.incomplete} active staff {stats.incomplete === 1 ? 'is' : 'are'} missing a required document or {stats.incomplete === 1 ? 'has' : 'have'} one that expired. Open their profile to upload it.
                    </p>
                )}
            </div>

            {showAdd && <AddStaffDialog roles={roles} onClose={() => setShowAdd(false)} />}
        </AppLayout>
    );
}

function AddStaffDialog({ roles, onClose }: { roles: Record<string, string>; onClose: () => void }) {
    const { data, setData, post, processing, errors } = useForm({
        role: 'cashier',
        first_name: '',
        middle_name: '',
        last_name: '',
        suffix: '',
        email: '',
        phone: '',
        date_hired: '',
        password: '',
        password_confirmation: '',
    });
    const [showPassword, setShowPassword] = useState(false);

    // Escape closes it, like the other dialogs on the site.
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !processing && onClose();
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose, processing]);

    const submit: FormEventHandler = (e) => {
        e.preventDefault();
        post('/admin/staff', { preserveScroll: true });
    };

    const field = 'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100';
    const label = 'mb-1 block text-xs font-semibold text-gray-600 dark:text-gray-300';
    const err = (m?: string) => (m ? <p className="mt-1 text-xs text-red-600">{m}</p> : null);

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
            <form onSubmit={submit} className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl dark:bg-gray-800">
                <div className="mb-4 flex items-start justify-between">
                    <div>
                        <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">Add Staff</h3>
                        <p className="text-sm text-gray-500 dark:text-gray-400">Creates a sign-in for a cashier or delivery rider.</p>
                    </div>
                    <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-600" aria-label="Close"><X className="h-5 w-5" /></button>
                </div>

                <div className="mb-4 grid grid-cols-2 gap-2">
                    {Object.entries(roles).map(([key, name]) => (
                        <button
                            key={key}
                            type="button"
                            onClick={() => setData('role', key)}
                            className={`flex items-center justify-center gap-2 rounded-xl border-2 px-3 py-3 text-sm font-semibold ${
                                data.role === key ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300' : 'border-gray-200 text-gray-600 dark:border-gray-600 dark:text-gray-300'
                            }`}
                        >
                            {key === 'rider' ? <Bike className="h-4 w-4" /> : <ShoppingCart className="h-4 w-4" />} {name}
                        </button>
                    ))}
                </div>
                {err(errors.role)}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                        <label className={label}>First Name *</label>
                        <input className={field} value={data.first_name} onChange={(e) => setData('first_name', nameOnly(e.target.value))} required />
                        {err(errors.first_name)}
                    </div>
                    <div>
                        <label className={label}>Middle Name</label>
                        <input className={field} value={data.middle_name} onChange={(e) => setData('middle_name', nameOnly(e.target.value))} />
                    </div>
                    <div>
                        <label className={label}>Last Name *</label>
                        <input className={field} value={data.last_name} onChange={(e) => setData('last_name', nameOnly(e.target.value))} required />
                        {err(errors.last_name)}
                    </div>
                    <div>
                        <label className={label}>Suffix</label>
                        <select className={field} value={data.suffix} onChange={(e) => setData('suffix', e.target.value)}>
                            <option value="">None</option>
                            {['Jr.', 'Sr.', 'II', 'III', 'IV', 'V'].map((x) => <option key={x} value={x}>{x}</option>)}
                        </select>
                    </div>
                    <div className="sm:col-span-2">
                        <label className={label}>Email (used to sign in) *</label>
                        <input type="email" className={field} value={data.email} onChange={(e) => setData('email', e.target.value)} required />
                        {err(errors.email)}
                    </div>
                    <div>
                        <label className={label}>Mobile Number</label>
                        <div className="flex items-center gap-2">
                            <span className="text-sm text-gray-500">+63</span>
                            <input
                                className={field}
                                inputMode="numeric"
                                maxLength={10}
                                placeholder="9XXXXXXXXX"
                                value={stripCountryCode(data.phone)}
                                onChange={(e) => setData('phone', formatPhoneNumber(sanitizePhoneDigits(e.target.value)))}
                            />
                        </div>
                        {err(errors.phone)}
                    </div>
                    <div>
                        <label className={label}>Date Hired</label>
                        <input type="date" className={field} value={data.date_hired} onChange={(e) => setData('date_hired', e.target.value)} />
                        {err(errors.date_hired)}
                    </div>
                    <div>
                        <label className={label}>Temporary Password *</label>
                        <div className="relative">
                            <input type={showPassword ? 'text' : 'password'} className={`${field} pr-9`} value={data.password} onChange={(e) => setData('password', e.target.value.replace(/\s/g, ''))} required autoComplete="new-password" />
                            <button type="button" onClick={() => setShowPassword((v) => !v)} className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400" aria-label="Show password">
                                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                            </button>
                        </div>
                        {err(errors.password)}
                    </div>
                    <div>
                        <label className={label}>Confirm Password *</label>
                        <input type={showPassword ? 'text' : 'password'} className={field} value={data.password_confirmation} onChange={(e) => setData('password_confirmation', e.target.value.replace(/\s/g, ''))} required autoComplete="new-password" />
                    </div>
                </div>
                <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">At least 8 characters with letters and numbers. Give it to the staff member in person; after signing in they can change it at /settings/password, or use "Forgot password" on the login page.</p>

                <div className="mt-5 flex justify-end gap-2">
                    <button type="button" onClick={onClose} className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 dark:border-gray-600 dark:text-gray-200">Cancel</button>
                    <button type="submit" disabled={processing} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
                        {processing ? 'Adding…' : `Add ${roles[data.role] ?? 'Staff'}`}
                    </button>
                </div>
            </form>
        </div>
    );
}
