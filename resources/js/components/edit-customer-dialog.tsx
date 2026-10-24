import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Edit, AlertTriangle } from 'lucide-react';
import { useForm, usePage } from '@inertiajs/react';
import { formatPhoneNumber, stripCountryCode, sanitizePhoneDigits } from '@/utils/phone';
import { NAME_SUFFIXES } from '@/lib/utils';

interface Customer {
    id: number;
    name: string;
    first_name?: string | null;
    middle_name?: string | null;
    last_name?: string | null;
    suffix?: string | null;
    contact_number: string;
    address: string;
    house_no?: string | null;
    street?: string | null;
    barangay?: string | null;
    municipality?: string | null;
    province?: string | null;
    status: 'active' | 'inactive' | 'archived';
}

interface EditCustomerDialogProps {
    customer: Customer;
    onSuccess?: () => void;
}

const DEFAULT_REASONS = [
    'Duplicate Account',
    'Customer Request',
    'Policy Violation',
    'Non-payment',
    'No longer renting',
    'Other',
];

const STATUS_LABEL: Record<string, string> = {
    active: 'Active',
    inactive: 'Inactive (account disabled)',
    archived: 'Archived',
};

/**
 * Rows created before the name and address were split still only have the
 * combined values, so fall back to those rather than showing empty fields.
 */
function initialFrom(customer: Customer) {
    const parts = (customer.name ?? '').trim().split(/\s+/).filter(Boolean);

    return {
        first_name: customer.first_name ?? parts[0] ?? '',
        middle_name: customer.middle_name ?? (parts.length > 2 ? parts.slice(1, -1).join(' ') : ''),
        last_name: customer.last_name ?? (parts.length > 1 ? parts[parts.length - 1] : ''),
        // Anything outside the list ("n/a", "none") is not a suffix: start from None.
        suffix: NAME_SUFFIXES.includes(customer.suffix ?? '') ? customer.suffix! : '',
        contact_number: customer.contact_number ?? '',
        house_no: customer.house_no ?? '',
        // An older single-line address has nowhere better to go than Street,
        // where it stays visible and editable instead of being dropped.
        street: customer.street ?? (customer.municipality ? '' : customer.address ?? ''),
        barangay: customer.barangay ?? '',
        municipality: customer.municipality ?? '',
        province: customer.province ?? '',
        status: customer.status,
        status_reason: '',
        reason_detail: '',
    };
}

export default function EditCustomerDialog({ customer, onSuccess }: EditCustomerDialogProps) {
    const [open, setOpen] = useState(false);
    const [contactWarning, setContactWarning] = useState('');
    const [confirmed, setConfirmed] = useState(false);

    const reasons = usePage<{ status_reasons?: string[] }>().props.status_reasons ?? DEFAULT_REASONS;
    const { data, setData, put, processing, errors, setDefaults, reset, transform } = useForm(initialFrom(customer));

    // A status change has to be explained and confirmed; everything else on
    // this form saves as before.
    const statusChanging = data.status !== customer.status;
    const needsDetail = data.status_reason === 'Other';
    const reasonReady =
        !statusChanging || (data.status_reason !== '' && (!needsDetail || data.reason_detail.trim() !== ''));
    const canSubmit = reasonReady && (!statusChanging || confirmed);

    const validateContactNumber = (value: string) => {
        if (!value) return 'Contact number is required.';
        if (value.length !== 10) return 'Contact number must be exactly 10 digits (excluding +63).';
        if (!value.startsWith('9')) return 'Contact number must start with 9 (e.g., 9123456789).';
        return '';
    };

    const handleContactNumberChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const digits = sanitizePhoneDigits(e.target.value);
        setData('contact_number', formatPhoneNumber(digits));
        setContactWarning(digits ? validateContactNumber(digits) : '');
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();

        const rawDigits = sanitizePhoneDigits(stripCountryCode(data.contact_number));
        const warning = validateContactNumber(rawDigits);
        if (warning) {
            setContactWarning(warning);
            return;
        }

        // Only send a reason when the status is actually moving; the server
        // requires one in that case and ignores it otherwise.
        transform((d) => ({
            ...d,
            status_reason: !statusChanging
                ? ''
                : d.status_reason === 'Other'
                  ? `Other — ${d.reason_detail.trim()}`
                  : d.status_reason,
        }));

        put(`/customer/${customer.id}`, {
            preserveScroll: true,
            onSuccess: () => {
                setOpen(false);
                onSuccess?.();
            },
        });
    };

    const handleOpenChange = (next: boolean) => {
        setOpen(next);
        if (next) {
            // Re-seed from the row, so reopening never shows a stale edit.
            setDefaults(initialFrom(customer));
            reset();
            setConfirmed(false);
            setContactWarning('');
        }
    };

    const field = (
        id: keyof ReturnType<typeof initialFrom>,
        label: string,
        opts: { required?: boolean; placeholder?: string } = {},
    ) => (
        <div className="grid gap-1.5">
            <Label htmlFor={id}>
                {label} {opts.required && <span className="text-red-600">*</span>}
            </Label>
            <Input
                id={id}
                value={data[id] as string}
                onChange={(e) => setData(id, e.target.value)}
                placeholder={opts.placeholder}
                required={opts.required}
            />
            {errors[id] && <p className="text-sm text-red-600 dark:text-red-400">{errors[id]}</p>}
        </div>
    );

    return (
        <Dialog open={open} onOpenChange={handleOpenChange}>
            <DialogTrigger asChild>
                <Button variant="ghost" size="sm" title="Edit customer">
                    <Edit className="h-4 w-4" />
                </Button>
            </DialogTrigger>

            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[620px]">
                <DialogHeader>
                    <DialogTitle>Edit Customer</DialogTitle>
                    <DialogDescription>
                        Fields marked <span className="text-red-600">*</span> are required.
                    </DialogDescription>
                </DialogHeader>

                <form onSubmit={handleSubmit}>
                    <div className="space-y-5 py-3">
                        <section className="space-y-3">
                            <h4 className="text-sm font-semibold text-gray-900 dark:text-gray-100">Name</h4>
                            <div className="grid gap-3 sm:grid-cols-2">
                                {field('first_name', 'First Name', { required: true })}
                                {field('middle_name', 'Middle Name', { placeholder: 'Optional' })}
                                {field('last_name', 'Last Name', { required: true })}
                                <div className="grid gap-1.5">
                                    <Label htmlFor="suffix">Suffix</Label>
                                    <select
                                        id="suffix"
                                        value={data.suffix}
                                        onChange={(e) => setData('suffix', e.target.value)}
                                        className="border-input flex h-9 w-full rounded-md border bg-transparent px-3 py-1 text-base shadow-xs md:text-sm dark:bg-input/30"
                                    >
                                        <option value="">None</option>
                                        {NAME_SUFFIXES.map((x) => (
                                            <option key={x} value={x}>{x}</option>
                                        ))}
                                    </select>
                                    {errors.suffix && <p className="text-sm text-red-600">{errors.suffix}</p>}
                                </div>
                            </div>
                        </section>

                        <section className="space-y-3">
                            <h4 className="text-sm font-semibold text-gray-900 dark:text-gray-100">Contact</h4>
                            <div className="grid gap-1.5">
                                <Label htmlFor="contact_number">
                                    Contact Number <span className="text-red-600">*</span>
                                </Label>
                                <div className="flex items-center gap-2">
                                    <span className="text-sm font-medium text-gray-600 dark:text-gray-400">+63</span>
                                    <Input
                                        id="contact_number"
                                        type="tel"
                                        inputMode="numeric"
                                        maxLength={10}
                                        className={contactWarning ? 'border-orange-500 focus:border-orange-500' : ''}
                                        value={stripCountryCode(data.contact_number || '')}
                                        onChange={handleContactNumberChange}
                                        placeholder="9XXXXXXXXX"
                                        required
                                    />
                                </div>
                                {contactWarning && <p className="text-sm text-orange-600">{contactWarning}</p>}
                                {errors.contact_number && (
                                    <p className="text-sm text-red-600">{errors.contact_number}</p>
                                )}
                            </div>
                        </section>

                        <section className="space-y-3">
                            <h4 className="text-sm font-semibold text-gray-900 dark:text-gray-100">Address</h4>
                            <div className="grid gap-3 sm:grid-cols-2">
                                {field('house_no', 'House No. / Block & Lot')}
                                {field('street', 'Street')}
                                {field('barangay', 'Barangay')}
                                {field('municipality', 'Municipality', { required: true })}
                                {field('province', 'Province')}
                            </div>
                        </section>

                        <section className="space-y-3">
                            <h4 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                                Account Status
                            </h4>
                            <div className="grid gap-1.5">
                                <Label htmlFor="status">Status</Label>
                                <select
                                    id="status"
                                    value={data.status}
                                    onChange={(e) => {
                                        setData('status', e.target.value as Customer['status']);
                                        setConfirmed(false);
                                    }}
                                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                    <option value="active">Active</option>
                                    <option value="inactive">Inactive</option>
                                    <option value="archived">Archived</option>
                                </select>
                                <p className="text-xs text-muted-foreground">
                                    Inactive means the account has been deliberately disabled — not simply
                                    a customer who has not rented recently.
                                </p>
                                {errors.status && <p className="text-sm text-red-600">{errors.status}</p>}
                            </div>

                            {statusChanging && (
                                <div className="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-900/20">
                                    <p className="flex items-start gap-2 text-sm font-medium text-amber-900 dark:text-amber-200">
                                        <AlertTriangle className="mt-0.5 h-4 w-4 flex-none" />
                                        Changing status from {STATUS_LABEL[customer.status]} to{' '}
                                        {STATUS_LABEL[data.status]}.
                                    </p>

                                    <div className="grid gap-1.5">
                                        <Label htmlFor="status_reason">
                                            Reason <span className="text-red-600">*</span>
                                        </Label>
                                        <select
                                            id="status_reason"
                                            value={data.status_reason}
                                            onChange={(e) => setData('status_reason', e.target.value)}
                                            className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                                        >
                                            <option value="">Select a reason…</option>
                                            {reasons.map((reason) => (
                                                <option key={reason} value={reason}>
                                                    {reason}
                                                </option>
                                            ))}
                                        </select>
                                        {errors.status_reason && (
                                            <p className="text-sm text-red-600">{errors.status_reason}</p>
                                        )}
                                    </div>

                                    {needsDetail && (
                                        <div className="grid gap-1.5">
                                            <Label htmlFor="reason_detail">
                                                Please specify <span className="text-red-600">*</span>
                                            </Label>
                                            <Input
                                                id="reason_detail"
                                                value={data.reason_detail}
                                                onChange={(e) => setData('reason_detail', e.target.value)}
                                                maxLength={200}
                                            />
                                        </div>
                                    )}

                                    <label className="flex items-start gap-2 text-sm text-amber-900 dark:text-amber-200">
                                        <input
                                            type="checkbox"
                                            checked={confirmed}
                                            onChange={(e) => setConfirmed(e.target.checked)}
                                            className="mt-0.5 h-4 w-4 rounded border-amber-400"
                                        />
                                        I confirm this status change and the reason above.
                                    </label>
                                </div>
                            )}
                        </section>
                    </div>

                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                            Cancel
                        </Button>
                        <Button type="submit" disabled={processing || !canSubmit}>
                            {processing ? 'Updating…' : 'Update Customer'}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
