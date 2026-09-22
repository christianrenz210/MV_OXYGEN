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
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Archive, AlertTriangle } from 'lucide-react';
import { useForm, usePage } from '@inertiajs/react';

interface Customer {
    id: number;
    name: string;
}

interface ArchiveCustomerDialogProps {
    customer: Customer;
    onSuccess?: () => void;
}

/** Fallback only — the list normally arrives from the server. */
const DEFAULT_REASONS = [
    'Duplicate Account',
    'Customer Request',
    'Policy Violation',
    'Non-payment',
    'No longer renting',
    'Other',
];

/**
 * Archiving takes an account out of service, so the panelists asked for a
 * reason to be recorded rather than the action happening on one click. The
 * reason is stored on the customer and written to the activity log with who
 * did it and when, so a deactivation can be accounted for afterwards.
 */
export default function ArchiveCustomerDialog({ customer, onSuccess }: ArchiveCustomerDialogProps) {
    const [open, setOpen] = useState(false);
    const page = usePage<{ status_reasons?: string[] }>().props;
    const reasons = page.status_reasons?.length ? page.status_reasons : DEFAULT_REASONS;

    const { data, setData, post, processing, errors, reset, clearErrors, transform } = useForm({
        reason: '',
        reason_detail: '',
    });

    const needsDetail = data.reason === 'Other';
    const canSubmit = data.reason !== '' && (!needsDetail || data.reason_detail.trim() !== '');

    const handleArchive = () => {
        // "Other" is only meaningful with the note the admin typed, so that is
        // what gets sent in its place.
        transform((d) => ({
            reason: d.reason === 'Other' ? `Other — ${d.reason_detail.trim()}` : d.reason,
        }));

        post(`/customer/${customer.id}/archive`, {
            preserveScroll: true,
            onSuccess: () => {
                setOpen(false);
                reset();
                onSuccess?.();
            },
        });
    };

    return (
        <Dialog
            open={open}
            onOpenChange={(next) => {
                setOpen(next);
                if (!next) {
                    reset();
                    clearErrors();
                }
            }}
        >
            <DialogTrigger asChild>
                <Button
                    variant="ghost"
                    size="sm"
                    className="text-orange-600 hover:text-orange-700"
                    title="Archive customer"
                >
                    <Archive className="h-4 w-4" />
                </Button>
            </DialogTrigger>

            <DialogContent className="sm:max-w-[460px]">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2 text-orange-600">
                        <AlertTriangle className="h-5 w-5" />
                        Archive Customer
                    </DialogTitle>
                    <DialogDescription>
                        <strong>{customer.name}</strong> will be hidden from the active list and their
                        login disabled. They can be restored later, and their rental history is kept.
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-3 py-1">
                    <div className="space-y-1.5">
                        <Label htmlFor="archive-reason">
                            Reason <span className="text-red-600">*</span>
                        </Label>
                        <select
                            id="archive-reason"
                            value={data.reason}
                            onChange={(e) => setData('reason', e.target.value)}
                            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                        >
                            <option value="">Select a reason…</option>
                            {reasons.map((reason) => (
                                <option key={reason} value={reason}>
                                    {reason}
                                </option>
                            ))}
                        </select>
                        {errors.reason && <p className="text-sm text-red-600">{errors.reason}</p>}
                    </div>

                    {needsDetail && (
                        <div className="space-y-1.5">
                            <Label htmlFor="archive-reason-detail">
                                Please specify <span className="text-red-600">*</span>
                            </Label>
                            <Input
                                id="archive-reason-detail"
                                value={data.reason_detail}
                                onChange={(e) => setData('reason_detail', e.target.value)}
                                placeholder="Briefly describe the reason"
                                maxLength={200}
                            />
                        </div>
                    )}
                </div>

                <DialogFooter>
                    <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                        Cancel
                    </Button>
                    <Button
                        variant="destructive"
                        className="bg-orange-600 hover:bg-orange-700"
                        onClick={handleArchive}
                        disabled={processing || !canSubmit}
                    >
                        {processing ? 'Archiving…' : 'Archive Customer'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
