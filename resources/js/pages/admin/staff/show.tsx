import AppLayout from '@/layouts/app-layout';
import { Breadcrumbs } from '@/components/breadcrumbs';
import PromptModal from '@/components/prompt-modal';
import { type BreadcrumbItem } from '@/types';
import { Head, Link, router, useForm, usePage } from '@inertiajs/react';
import { ArrowLeft, Bike, CalendarDays, CheckCircle2, ClipboardList, ExternalLink, FileText, IdCard, Mail, Pencil, Phone, RotateCcw, ShieldCheck, Trash2, Upload, UserX } from 'lucide-react';
import { FormEventHandler, useEffect, useState } from 'react';
import { showAlert } from '@/lib/toast';
import { storageUrl } from '@/utils/storage';
import { formatPhoneNumber, sanitizePhoneDigits, stripCountryCode } from '@/utils/phone';
import { Chip, RoleBadge, StaffAvatar } from '@/components/staff/staff-ui';

interface Profile {
    address: string | null;
    birthdate: string | null;
    date_hired: string | null;
    emergency_contact_name: string | null;
    emergency_contact_number: string | null;
    sss_no: string | null;
    philhealth_no: string | null;
    pagibig_no: string | null;
    tin_no: string | null;
    license_no: string | null;
    license_expiry: string | null;
    vehicle_type: string | null;
    plate_no: string | null;
    notes: string | null;
}

interface Staff {
    id: number;
    code: string;
    name: string;
    first_name: string | null;
    middle_name: string | null;
    last_name: string | null;
    suffix: string | null;
    email: string;
    phone: string | null;
    role: 'cashier' | 'rider';
    role_label: string;
    status: string;
    profile_image: string | null;
    joined: string | null;
    profile: Profile;
}

interface Requirement {
    key: string;
    label: string;
    hint: string | null;
    required: boolean;
    expires: boolean;
    // The kinds of document accepted (the Valid ID's list), picked when uploading.
    types: string[];
    status: 'missing' | 'expired' | 'expiring' | 'pending' | 'verified';
    document: null | {
        id: number;
        document_type: string | null;
        file_name: string | null;
        is_image: boolean;
        expires_at: string | null;
        verified_at: string | null;
        verified_by: string | null;
        uploaded_at: string | null;
        notes: string | null;
        url: string;
    };
}

type Activity =
    | {
          type: 'cashier';
          total_shifts: number;
          open_shift: string | null;
          shifts: { code: string; started_at: string; ended_at: string | null; opening_cash: number; counted_cash: number | null; difference: number | null; start_selfie: string | null }[];
      }
    | {
          type: 'rider';
          completed: number;
          failed: number;
          open: number;
          tasks: { code: string; type: string; status: string; scheduled_date: string | null; completed_at: string | null; customer: string | null; rental_request_id: number | null }[];
      };

interface Props {
    staff: Staff;
    requirements: Requirement[];
    activity: Activity;
    breadcrumbs: BreadcrumbItem[];
}

const peso = (n: number) => `₱${n.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const date = (d: string | null) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric' }) : null);

const STATUS: Record<Requirement['status'], { label: string; tone: 'red' | 'gray' | 'amber' | 'blue' | 'green' }> = {
    missing: { label: 'Missing', tone: 'gray' },
    expired: { label: 'Expired', tone: 'red' },
    expiring: { label: 'Expiring soon', tone: 'amber' },
    pending: { label: 'To verify', tone: 'blue' },
    verified: { label: 'Verified', tone: 'green' },
};

const ARCHIVE_REASONS = ['Resigned', 'End of contract', 'Terminated', 'On extended leave', 'Duplicate account'];

export default function StaffShow({ staff, requirements, activity, breadcrumbs }: Props) {
    const { flash } = usePage<{ flash?: { success?: string; error?: string } }>().props;
    useEffect(() => {
        if (flash?.success) showAlert('Done', flash.success, 'success');
        if (flash?.error) showAlert('Could not continue', flash.error, 'error');
    }, [flash?.success, flash?.error]);

    const [editing, setEditing] = useState(false);
    const [archiveOpen, setArchiveOpen] = useState(false);
    const archived = staff.status === 'archived';
    const required = requirements.filter((r) => r.required);
    const onFile = required.filter((r) => ['pending', 'verified', 'expiring'].includes(r.status)).length;

    return (
        <AppLayout>
            <Head title={`${staff.name} — Staff`} />
            <div className="w-full space-y-5 px-4 py-6 sm:px-6 lg:px-8">
                <div className="flex items-center space-x-2 text-sm text-muted-foreground">
                    <Breadcrumbs breadcrumbs={breadcrumbs} />
                </div>
                <Link href="/admin/staff" className="inline-flex items-center gap-1.5 text-sm text-blue-600 hover:underline dark:text-blue-400">
                    <ArrowLeft className="h-4 w-4" /> All staff
                </Link>

                {/* Who */}
                <div className="flex flex-col gap-4 rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-gray-800 md:flex-row md:items-center md:justify-between">
                    <div className="flex items-center gap-4">
                        <StaffAvatar name={staff.name} image={staff.profile_image} size="h-16 w-16" />
                        <div>
                            <div className="flex flex-wrap items-center gap-2">
                                <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">{staff.name}</h1>
                                <RoleBadge role={staff.role} label={staff.role_label} />
                                {archived ? <Chip tone="red">Archived</Chip> : <Chip tone="green">Active</Chip>}
                            </div>
                            <p className="text-sm text-gray-500 dark:text-gray-400">{staff.code} · Account since {staff.joined}</p>
                            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-gray-700 dark:text-gray-300">
                                <span className="inline-flex items-center gap-1.5"><Phone className="h-4 w-4 text-gray-400" />{staff.phone ?? 'No number'}</span>
                                <a href={`mailto:${staff.email}`} className="inline-flex items-center gap-1.5 hover:underline"><Mail className="h-4 w-4 text-gray-400" />{staff.email}</a>
                            </div>
                        </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        <button type="button" onClick={() => setEditing((v) => !v)} className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-100 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-700">
                            <Pencil className="h-4 w-4" /> {editing ? 'Close editing' : 'Edit details'}
                        </button>
                        {archived ? (
                            <button type="button" onClick={() => router.post(`/admin/staff/${staff.id}/restore`, {}, { preserveScroll: true })} className="inline-flex items-center gap-1.5 rounded-lg border border-green-300 bg-green-50 px-3 py-2 text-sm font-semibold text-green-700 hover:bg-green-100 dark:border-green-800 dark:bg-green-900/20 dark:text-green-300">
                                <RotateCcw className="h-4 w-4" /> Restore
                            </button>
                        ) : (
                            <button type="button" onClick={() => setArchiveOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-900/20 dark:text-rose-300">
                                <UserX className="h-4 w-4" /> Archive
                            </button>
                        )}
                    </div>
                </div>

                <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
                    {editing ? <DetailsForm staff={staff} onDone={() => setEditing(false)} /> : <DetailsCard staff={staff} />}

                    {/* Requirements */}
                    <section className="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-gray-800">
                        <div className="flex items-center justify-between">
                            <h2 className="flex items-center gap-2 text-[15px] font-bold text-gray-900 dark:text-gray-100"><ClipboardList className="h-5 w-5 text-blue-600" /> Requirements</h2>
                            <span className={`text-sm font-semibold ${onFile === required.length ? 'text-green-700 dark:text-green-400' : 'text-amber-700 dark:text-amber-400'}`}>
                                {onFile} of {required.length} required on file
                            </span>
                        </div>
                        <p className="mt-0.5 text-[12.5px] text-gray-500 dark:text-gray-400">Scans or photos of each document. Only admins can open them.</p>
                        <ul className="mt-4 divide-y divide-gray-100 dark:divide-gray-700">
                            {requirements.map((r) => <RequirementRow key={r.key} staffId={staff.id} r={r} />)}
                        </ul>
                    </section>
                </div>

                <ActivitySection activity={activity} />
            </div>

            <PromptModal
                isOpen={archiveOpen}
                onClose={() => setArchiveOpen(false)}
                onConfirm={(reason) => {
                    setArchiveOpen(false);
                    router.post(`/admin/staff/${staff.id}/archive`, { reason }, { preserveScroll: true });
                }}
                title={`Archive ${staff.name}?`}
                message="They will no longer be able to sign in. Their shifts, deliveries and documents are kept, and you can restore the account later."
                options={ARCHIVE_REASONS}
                confirmText="Archive"
                type="danger"
            />
        </AppLayout>
    );
}

function Item({ label, value, warn }: { label: string; value: React.ReactNode; warn?: boolean }) {
    return (
        <div>
            <dt className="text-xs font-medium text-gray-500 dark:text-gray-400">{label}</dt>
            <dd className={`text-sm ${warn ? 'font-semibold text-red-600 dark:text-red-400' : 'text-gray-900 dark:text-gray-100'}`}>
                {value || <span className="italic text-gray-400">Not recorded</span>}
            </dd>
        </div>
    );
}

function DetailsCard({ staff }: { staff: Staff }) {
    const p = staff.profile;
    const licenseLapsed = !!p.license_expiry && new Date(`${p.license_expiry}T23:59:59`) < new Date();
    return (
        <section className="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-gray-800">
            <h2 className="flex items-center gap-2 text-[15px] font-bold text-gray-900 dark:text-gray-100"><IdCard className="h-5 w-5 text-blue-600" /> Details</h2>
            <dl className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Item label="Address" value={p.address} />
                <Item label="Birthdate" value={date(p.birthdate)} />
                <Item label="Date Hired" value={date(p.date_hired)} />
                <Item label="Emergency Contact" value={p.emergency_contact_name ? `${p.emergency_contact_name}${p.emergency_contact_number ? ` · ${p.emergency_contact_number}` : ''}` : null} />
            </dl>
            <h3 className="mt-5 text-xs font-bold uppercase tracking-wide text-gray-400">Government Numbers</h3>
            <dl className="mt-2 grid grid-cols-2 gap-4">
                <Item label="SSS" value={p.sss_no} />
                <Item label="PhilHealth" value={p.philhealth_no} />
                <Item label="Pag-IBIG" value={p.pagibig_no} />
                <Item label="TIN" value={p.tin_no} />
            </dl>
            {staff.role === 'rider' && (
                <>
                    <h3 className="mt-5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-gray-400"><Bike className="h-3.5 w-3.5" /> License &amp; Vehicle</h3>
                    <dl className="mt-2 grid grid-cols-2 gap-4">
                        <Item label="Driver's License No." value={p.license_no} />
                        <Item label="License Valid Until" value={p.license_expiry ? `${date(p.license_expiry)}${licenseLapsed ? ' — expired' : ''}` : null} warn={licenseLapsed} />
                        <Item label="Vehicle" value={p.vehicle_type} />
                        <Item label="Plate No." value={p.plate_no} />
                    </dl>
                </>
            )}
            {p.notes && (
                <>
                    <h3 className="mt-5 text-xs font-bold uppercase tracking-wide text-gray-400">Notes</h3>
                    <p className="mt-1 whitespace-pre-line text-sm text-gray-700 dark:text-gray-300">{p.notes}</p>
                </>
            )}
        </section>
    );
}

function DetailsForm({ staff, onDone }: { staff: Staff; onDone: () => void }) {
    const p = staff.profile;
    const { data, setData, put, processing, errors } = useForm({
        first_name: staff.first_name ?? '',
        middle_name: staff.middle_name ?? '',
        last_name: staff.last_name ?? '',
        suffix: staff.suffix ?? '',
        email: staff.email,
        phone: staff.phone ?? '',
        address: p.address ?? '',
        birthdate: p.birthdate ?? '',
        date_hired: p.date_hired ?? '',
        emergency_contact_name: p.emergency_contact_name ?? '',
        emergency_contact_number: p.emergency_contact_number ?? '',
        sss_no: p.sss_no ?? '',
        philhealth_no: p.philhealth_no ?? '',
        pagibig_no: p.pagibig_no ?? '',
        tin_no: p.tin_no ?? '',
        license_no: p.license_no ?? '',
        license_expiry: p.license_expiry ?? '',
        vehicle_type: p.vehicle_type ?? '',
        plate_no: p.plate_no ?? '',
        notes: p.notes ?? '',
    });

    const submit: FormEventHandler = (e) => {
        e.preventDefault();
        put(`/admin/staff/${staff.id}`, { preserveScroll: true, onSuccess: onDone });
    };

    const field = 'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100';
    const input = (key: keyof typeof data, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
        <div>
            <label className="mb-1 block text-xs font-semibold text-gray-600 dark:text-gray-300">{label}</label>
            <input className={field} value={data[key]} onChange={(e) => setData(key, e.target.value)} {...props} />
            {errors[key] && <p className="mt-1 text-xs text-red-600">{errors[key]}</p>}
        </div>
    );
    const phone = (key: 'phone' | 'emergency_contact_number', label: string) => (
        <div>
            <label className="mb-1 block text-xs font-semibold text-gray-600 dark:text-gray-300">{label}</label>
            <div className="flex items-center gap-2">
                <span className="text-sm text-gray-500">+63</span>
                <input className={field} inputMode="numeric" maxLength={10} placeholder="9XXXXXXXXX" value={stripCountryCode(data[key])} onChange={(e) => setData(key, formatPhoneNumber(sanitizePhoneDigits(e.target.value)))} />
            </div>
            {errors[key] && <p className="mt-1 text-xs text-red-600">{errors[key]}</p>}
        </div>
    );

    return (
        <form onSubmit={submit} className="rounded-2xl border border-blue-200 bg-white p-5 dark:border-blue-900 dark:bg-gray-800">
            <h2 className="flex items-center gap-2 text-[15px] font-bold text-gray-900 dark:text-gray-100"><Pencil className="h-5 w-5 text-blue-600" /> Edit Details</h2>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {input('first_name', 'First Name *', { required: true })}
                {input('middle_name', 'Middle Name')}
                {input('last_name', 'Last Name *', { required: true })}
                <div>
                    <label className="mb-1 block text-xs font-semibold text-gray-600 dark:text-gray-300">Suffix</label>
                    <select className={field} value={data.suffix} onChange={(e) => setData('suffix', e.target.value)}>
                        <option value="">None</option>
                        {['Jr.', 'Sr.', 'II', 'III', 'IV', 'V'].map((x) => <option key={x} value={x}>{x}</option>)}
                    </select>
                </div>
                {input('email', 'Email *', { type: 'email', required: true })}
                {phone('phone', 'Mobile Number')}
                <div className="sm:col-span-2">{input('address', 'Address')}</div>
                {input('birthdate', 'Birthdate', { type: 'date' })}
                {input('date_hired', 'Date Hired', { type: 'date' })}
                {input('emergency_contact_name', 'Emergency Contact Name')}
                {phone('emergency_contact_number', 'Emergency Contact Number')}
                {input('sss_no', 'SSS No.', { placeholder: '34-1234567-8' })}
                {input('philhealth_no', 'PhilHealth No.')}
                {input('pagibig_no', 'Pag-IBIG No.')}
                {input('tin_no', 'TIN')}
                {staff.role === 'rider' && (
                    <>
                        {input('license_no', "Driver's License No.")}
                        {input('license_expiry', 'License Valid Until', { type: 'date' })}
                        {input('vehicle_type', 'Vehicle', { placeholder: 'e.g. Motorcycle' })}
                        {input('plate_no', 'Plate No.')}
                    </>
                )}
                <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-gray-600 dark:text-gray-300">Notes</label>
                    <textarea className={field} rows={3} value={data.notes} onChange={(e) => setData('notes', e.target.value)} />
                </div>
            </div>
            <div className="mt-4 flex justify-end gap-2">
                <button type="button" onClick={onDone} className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 dark:border-gray-600 dark:text-gray-200">Cancel</button>
                <button type="submit" disabled={processing} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">{processing ? 'Saving…' : 'Save details'}</button>
            </div>
        </form>
    );
}

function RequirementRow({ staffId, r }: { staffId: number; r: Requirement }) {
    const [open, setOpen] = useState(false);
    const { data, setData, post, processing, errors, reset } = useForm<{ file: File | null; expires_at: string; document_type: string; notes: string }>({
        file: null,
        expires_at: r.document?.expires_at ?? '',
        document_type: r.document?.document_type ?? '',
        notes: '',
    });
    const hasTypes = r.types.length > 0;
    const status = STATUS[r.status];

    const submit: FormEventHandler = (e) => {
        e.preventDefault();
        post(`/admin/staff/${staffId}/requirements/${r.key}`, {
            forceFormData: true,
            preserveScroll: true,
            onSuccess: () => {
                reset();
                setOpen(false);
            },
        });
    };

    return (
        <li className="py-3">
            {/* Text on the left, buttons kept on the right however long the details run. */}
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-gray-900 dark:text-gray-100">
                        {r.label}
                        {!r.required && <span className="text-[11px] font-normal text-gray-400">(if applicable)</span>}
                        <Chip tone={status.tone}>{status.label}</Chip>
                    </p>
                    {r.document?.document_type && <p className="mt-0.5 text-xs font-medium text-gray-700 dark:text-gray-200">{r.document.document_type}</p>}
                    {r.document ? (
                        <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                            <a href={r.document.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-blue-600 hover:underline dark:text-blue-400">
                                <FileText className="h-3.5 w-3.5" /> {r.document.file_name ?? 'Open document'} <ExternalLink className="h-3 w-3" />
                            </a>
                            {r.document.expires_at && <> · valid until {date(r.document.expires_at)}</>}
                            {r.document.verified_at ? <> · verified by {r.document.verified_by ?? 'an admin'}</> : <> · uploaded {r.document.uploaded_at}</>}
                        </p>
                    ) : (
                        r.hint && <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{r.hint}</p>
                    )}
                    {r.document?.notes && <p className="mt-0.5 text-xs italic text-gray-500 dark:text-gray-400">“{r.document.notes}”</p>}
                </div>
                <div className="flex shrink-0 flex-wrap gap-1.5">
                    {r.document && r.status !== 'expired' && (
                        <button
                            type="button"
                            onClick={() => router.post(`/admin/staff/${staffId}/documents/${r.document!.id}/verify`, {}, { preserveScroll: true })}
                            // A new visit would cancel the upload still being saved.
                            disabled={processing}
                            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold disabled:opacity-50 ${
                                r.document.verified_at ? 'border border-gray-300 text-gray-600 dark:border-gray-600 dark:text-gray-300' : 'bg-green-600 text-white hover:bg-green-700'
                            }`}
                            title={r.document.verified_at ? 'Take back the verified mark' : 'You have checked it against the original'}
                        >
                            {r.document.verified_at ? 'Unverify' : <><ShieldCheck className="h-3.5 w-3.5" /> Verify</>}
                        </button>
                    )}
                    <button type="button" onClick={() => setOpen((v) => !v)} className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-2.5 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-100 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-700">
                        <Upload className="h-3.5 w-3.5" /> {r.document ? 'Replace' : 'Upload'}
                    </button>
                    {r.document && (
                        <button
                            type="button"
                            onClick={() => {
                                if (window.confirm(`Remove the ${r.label} on file?`)) {
                                    router.delete(`/admin/staff/${staffId}/documents/${r.document!.id}`, { preserveScroll: true });
                                }
                            }}
                            disabled={processing}
                            className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-900 dark:hover:bg-rose-900/20"
                            aria-label={`Remove ${r.label}`}
                        >
                            <Trash2 className="h-3.5 w-3.5" />
                        </button>
                    )}
                </div>
            </div>

            {open && (
                <form onSubmit={submit} className="mt-3 grid grid-cols-1 gap-2 rounded-xl bg-gray-50 p-3 dark:bg-gray-900/40 sm:grid-cols-[1fr_auto]">
                    <div className="space-y-2">
                        {hasTypes && (
                            <>
                                <select
                                    value={data.document_type}
                                    onChange={(e) => setData('document_type', e.target.value)}
                                    aria-label={`Which ${r.label}`}
                                    className="w-full rounded-md border border-gray-300 bg-white px-2 py-1.5 text-xs text-gray-800 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100"
                                >
                                    <option value="">Choose the ID *</option>
                                    {r.types.map((t) => (
                                        <option key={t} value={t}>
                                            {t}
                                        </option>
                                    ))}
                                </select>
                                {errors.document_type && <p className="text-xs text-red-600">{errors.document_type}</p>}
                            </>
                        )}
                        <input type="file" accept="image/*,application/pdf" onChange={(e) => setData('file', e.target.files?.[0] ?? null)} className="block w-full text-xs text-gray-700 file:mr-2 file:rounded-md file:border-0 file:bg-blue-600 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white dark:text-gray-300" />
                        {errors.file && <p className="text-xs text-red-600">{errors.file}</p>}
                        {r.expires && (
                            <label className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-300">
                                <CalendarDays className="h-3.5 w-3.5" /> Valid until *
                                <input type="date" value={data.expires_at} onChange={(e) => setData('expires_at', e.target.value)} className="rounded-md border border-gray-300 bg-white px-2 py-1 text-xs dark:border-gray-600 dark:bg-gray-900" />
                            </label>
                        )}
                        {errors.expires_at && <p className="text-xs text-red-600">{errors.expires_at}</p>}
                        <input value={data.notes} onChange={(e) => setData('notes', e.target.value)} placeholder="Note (optional), e.g. clearance no." className="w-full rounded-md border border-gray-300 bg-white px-2 py-1 text-xs dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100" />
                    </div>
                    <button type="submit" disabled={processing || !data.file || (hasTypes && !data.document_type)} className="self-end rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
                        {processing ? 'Saving…' : 'Save'}
                    </button>
                </form>
            )}
        </li>
    );
}

function ActivitySection({ activity }: { activity: Activity }) {
    const th = 'px-2 pb-2.5 text-left text-[11.5px] font-bold uppercase tracking-wide text-gray-400';
    const td = 'px-2 py-2.5 text-gray-700 dark:text-gray-300';

    if (activity.type === 'cashier') {
        return (
            <section className="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-gray-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-[15px] font-bold text-gray-900 dark:text-gray-100">Shifts</h2>
                    <div className="flex gap-2">
                        {activity.open_shift && <Chip tone="green">On shift now · {activity.open_shift}</Chip>}
                        <Chip tone="gray">{activity.total_shifts} shifts in total</Chip>
                    </div>
                </div>
                <p className="mt-0.5 text-[12.5px] text-gray-500 dark:text-gray-400">The latest 15, with the selfie taken to time in.</p>
                {activity.shifts.length === 0 ? (
                    <p className="py-8 text-center text-sm text-gray-500 dark:text-gray-400">No shifts yet.</p>
                ) : (
                    <div className="mt-3 overflow-x-auto">
                        <table className="w-full text-[13.5px]">
                            <thead><tr className="border-b border-gray-200 dark:border-gray-700">{['Time-in', 'Shift', 'Started', 'Ended', 'Opening', 'Counted', 'Difference'].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
                            <tbody>
                                {activity.shifts.map((s) => (
                                    <tr key={s.code} className="border-b border-gray-100 last:border-0 dark:border-gray-700">
                                        <td className={td}>
                                            {s.start_selfie ? (
                                                <a href={storageUrl(s.start_selfie)} target="_blank" rel="noreferrer"><img src={storageUrl(s.start_selfie)} alt="Time-in selfie" className="h-9 w-9 rounded-full object-cover" /></a>
                                            ) : (
                                                <span className="text-xs italic text-gray-400">—</span>
                                            )}
                                        </td>
                                        <td className={`${td} font-mono text-xs`}>{s.code}</td>
                                        <td className={td}>{s.started_at}</td>
                                        <td className={td}>{s.ended_at ?? <Chip tone="green">Open</Chip>}</td>
                                        <td className={td}>{peso(s.opening_cash)}</td>
                                        <td className={td}>{s.counted_cash !== null ? peso(s.counted_cash) : '—'}</td>
                                        <td className={`${td} font-semibold ${s.difference === null ? '' : Math.abs(s.difference) < 0.01 ? 'text-green-600' : s.difference > 0 ? 'text-amber-600' : 'text-red-600'}`}>
                                            {s.difference === null ? '—' : Math.abs(s.difference) < 0.01 ? 'Balanced' : s.difference > 0 ? `Over ${peso(s.difference)}` : `Short ${peso(-s.difference)}`}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>
        );
    }

    return (
        <section className="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-gray-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[15px] font-bold text-gray-900 dark:text-gray-100">Deliveries &amp; Pickups</h2>
                <div className="flex flex-wrap gap-2">
                    {activity.open > 0 && <Chip tone="blue">{activity.open} open</Chip>}
                    <Chip tone="green"><CheckCircle2 className="mr-1 inline h-3 w-3" />{activity.completed} completed</Chip>
                    {activity.failed > 0 && <Chip tone="red">{activity.failed} failed</Chip>}
                </div>
            </div>
            <p className="mt-0.5 text-[12.5px] text-gray-500 dark:text-gray-400">The latest 15 tasks assigned to this rider.</p>
            {activity.tasks.length === 0 ? (
                <p className="py-8 text-center text-sm text-gray-500 dark:text-gray-400">No tasks assigned yet.</p>
            ) : (
                <div className="mt-3 overflow-x-auto">
                    <table className="w-full text-[13.5px]">
                        <thead><tr className="border-b border-gray-200 dark:border-gray-700">{['Task', 'Type', 'Customer', 'Scheduled', 'Status', 'Completed'].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
                        <tbody>
                            {activity.tasks.map((t) => (
                                <tr key={t.code} className="border-b border-gray-100 last:border-0 dark:border-gray-700">
                                    <td className={`${td} font-mono text-xs`}>
                                        {t.rental_request_id ? <Link href={`/rentals/${t.rental_request_id}`} className="text-blue-600 hover:underline dark:text-blue-400">{t.code}</Link> : t.code}
                                    </td>
                                    <td className={`${td} capitalize`}>{t.type}</td>
                                    <td className={td}>{t.customer ?? '—'}</td>
                                    <td className={td}>{t.scheduled_date ?? '—'}</td>
                                    <td className={td}>
                                        <Chip tone={t.status === 'completed' ? 'green' : t.status === 'failed' ? 'red' : t.status === 'in_progress' ? 'blue' : 'gray'}>{t.status.replace('_', ' ')}</Chip>
                                    </td>
                                    <td className={td}>{t.completed_at ?? '—'}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </section>
    );
}
