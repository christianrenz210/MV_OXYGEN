import { Chip } from '@/components/staff/staff-ui';
import CashierLayout from '@/layouts/cashier-layout';
import RiderLayout from '@/layouts/rider-layout';
import { showAlert } from '@/lib/toast';
import { Head, useForm, usePage } from '@inertiajs/react';
import { ClipboardList, ExternalLink, FileText, ShieldCheck, Upload } from 'lucide-react';
import { type FormEventHandler, type ReactNode, useEffect, useState } from 'react';

interface Requirement {
    key: string;
    label: string;
    hint: string | null;
    required: boolean;
    expires: boolean;
    types: string[];
    status: 'missing' | 'expired' | 'expiring' | 'pending' | 'verified';
    document: null | {
        id: number;
        document_type: string | null;
        file_name: string | null;
        expires_at: string | null;
        verified_at: string | null;
        uploaded_at: string | null;
        url: string;
    };
}

interface Props {
    role: 'cashier' | 'rider';
    requirements: Requirement[];
    summary: { required_total: number; required_on_file: number; complete: boolean };
}

const STATUS: Record<Requirement['status'], { label: string; tone: 'red' | 'gray' | 'amber' | 'blue' | 'green' }> = {
    missing: { label: 'Not uploaded yet', tone: 'red' },
    expired: { label: 'Expired', tone: 'red' },
    expiring: { label: 'Expiring soon', tone: 'amber' },
    pending: { label: 'Waiting for admin to verify', tone: 'blue' },
    verified: { label: 'Verified', tone: 'green' },
};

function RequirementCard({ r }: { r: Requirement }) {
    const [open, setOpen] = useState(r.status === 'missing');
    const { data, setData, post, processing, errors, reset } = useForm<{ file: File | null; document_type: string; expires_at: string }>({
        file: null,
        document_type: r.document?.document_type ?? '',
        expires_at: r.document?.expires_at ?? '',
    });
    const hasTypes = r.types.length > 0;
    const status = STATUS[r.status];

    const submit: FormEventHandler = (e) => {
        e.preventDefault();
        post(`/my-requirements/${r.key}`, {
            forceFormData: true,
            preserveScroll: true,
            onSuccess: () => {
                reset('file');
                setOpen(false);
            },
        });
    };

    const field = 'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100';

    return (
        <section className="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-gray-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-gray-900 dark:text-gray-100">{r.label}</h2>
                <Chip tone={status.tone}>{status.label}</Chip>
            </div>
            {r.hint && <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{r.hint}</p>}

            {r.document && (
                <div className="mt-3 rounded-xl bg-gray-50 p-3 text-sm dark:bg-gray-900/40">
                    {r.document.document_type && <p className="font-semibold text-gray-800 dark:text-gray-100">{r.document.document_type}</p>}
                    <a href={r.document.url} target="_blank" rel="noreferrer" className="mt-0.5 inline-flex items-center gap-1 font-medium text-blue-600 hover:underline dark:text-blue-400">
                        <FileText className="h-4 w-4" /> {r.document.file_name ?? 'Open document'} <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                    <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                        {r.document.verified_at ? (
                            <span className="inline-flex items-center gap-1 text-green-700 dark:text-green-400">
                                <ShieldCheck className="h-3.5 w-3.5" /> Verified {r.document.verified_at}
                            </span>
                        ) : (
                            <>Uploaded {r.document.uploaded_at}. An admin will check it against your original ID.</>
                        )}
                    </p>
                </div>
            )}

            {!open && (
                <button
                    type="button"
                    onClick={() => setOpen(true)}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-100 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-700"
                >
                    <Upload className="h-4 w-4" /> {r.document ? 'Upload a new one' : 'Upload'}
                </button>
            )}

            {open && (
                <form onSubmit={submit} className="mt-4 space-y-3">
                    {hasTypes && (
                        <div>
                            <label className="mb-1 block text-xs font-semibold text-gray-600 dark:text-gray-300">Which ID is it? *</label>
                            <select value={data.document_type} onChange={(e) => setData('document_type', e.target.value)} className={field}>
                                <option value="">Choose your ID</option>
                                {r.types.map((t) => (
                                    <option key={t} value={t}>
                                        {t}
                                    </option>
                                ))}
                            </select>
                            {errors.document_type && <p className="mt-1 text-xs text-red-600">{errors.document_type}</p>}
                        </div>
                    )}
                    <div>
                        <label className="mb-1 block text-xs font-semibold text-gray-600 dark:text-gray-300">Photo or scan of the ID *</label>
                        <input
                            type="file"
                            accept="image/*,application/pdf"
                            onChange={(e) => setData('file', e.target.files?.[0] ?? null)}
                            className="block w-full text-sm text-gray-700 file:mr-3 file:rounded-md file:border-0 file:bg-blue-600 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-white dark:text-gray-300"
                        />
                        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">JPG, PNG, WEBP or PDF, up to 10 MB. Make sure your name and photo are clear.</p>
                        {errors.file && <p className="mt-1 text-xs text-red-600">{errors.file}</p>}
                    </div>
                    {r.expires && (
                        <div>
                            <label className="mb-1 block text-xs font-semibold text-gray-600 dark:text-gray-300">Valid until *</label>
                            <input type="date" value={data.expires_at} onChange={(e) => setData('expires_at', e.target.value)} className={field} />
                            {errors.expires_at && <p className="mt-1 text-xs text-red-600">{errors.expires_at}</p>}
                        </div>
                    )}
                    <div className="flex flex-col gap-2 sm:flex-row">
                        <button
                            type="submit"
                            disabled={processing || !data.file || (hasTypes && !data.document_type)}
                            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                        >
                            <Upload className="h-4 w-4" /> {processing ? 'Uploading…' : 'Upload'}
                        </button>
                        {r.document && (
                            <button type="button" onClick={() => setOpen(false)} className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 dark:border-gray-600 dark:text-gray-200">
                                Cancel
                            </button>
                        )}
                    </div>
                </form>
            )}
        </section>
    );
}

export default function MyRequirements({ role, requirements, summary }: Props) {
    const { flash } = usePage<{ flash?: { success?: string; error?: string } }>().props;
    // The rider layout shows flash messages itself; the cashier's does not.
    useEffect(() => {
        if (role !== 'cashier') return;
        if (flash?.success) showAlert('Done', flash.success, 'success');
        if (flash?.error) showAlert('Could not continue', flash.error, 'error');
    }, [role, flash?.success, flash?.error]);

    const content: ReactNode = (
        <div className="mx-auto w-full max-w-2xl space-y-4 p-4 sm:p-6">
            <Head title="My Requirements" />
            <div>
                <h1 className="flex items-center gap-2 text-2xl font-bold text-gray-900 dark:text-gray-100">
                    <ClipboardList className="h-6 w-6 text-blue-600" /> My Requirements
                </h1>
                <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                    Upload a clear photo of your valid ID. Only MV Oxygen admins can open it, and they will verify it against your original.
                </p>
                <p className="mt-2 text-sm font-semibold text-gray-700 dark:text-gray-200">
                    {summary.required_on_file} of {summary.required_total} required on file
                </p>
            </div>
            {requirements.map((r) => (
                <RequirementCard key={r.key} r={r} />
            ))}
        </div>
    );

    return role === 'rider' ? <RiderLayout>{content}</RiderLayout> : <CashierLayout breadcrumbs={[{ title: 'My Requirements', href: '/my-requirements' }]}>{content}</CashierLayout>;
}
