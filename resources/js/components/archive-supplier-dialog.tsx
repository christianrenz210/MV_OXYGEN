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
import { useForm } from '@inertiajs/react';

interface Supplier {
    id: number;
    name: string;
    supplier_code: string | null;
}

interface ArchiveSupplierDialogProps {
    supplier: Supplier;
    reasons: string[];
    onSuccess?: () => void;
}

/**
 * Archiving replaced deleting a supplier.
 *
 * Deleting was a hard delete, and supplier_products cascades on it, so it took
 * the supplier's entire product catalogue and order history with it. Archiving
 * keeps all of that and records who retired the supplier and why.
 *
 * Same shape as archive-customer-dialog, so the two read alike.
 */
export default function ArchiveSupplierDialog({ supplier, reasons, onSuccess }: ArchiveSupplierDialogProps) {
    const [open, setOpen] = useState(false);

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

        post(`/suppliers/${supplier.id}/archive`, {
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
                {/* Shaped like View and Edit beside it. An icon on its own read
                    as decoration next to two labelled buttons. */}
                <button
                    type="button"
                    title="Archive supplier"
                    className="flex-1 flex items-center justify-center gap-1 rounded-lg bg-orange-50 px-3 py-2 text-sm font-medium text-orange-700 transition-colors hover:bg-orange-100 dark:bg-orange-900/20 dark:text-orange-300 dark:hover:bg-orange-900/40"
                >
                    <Archive className="h-4 w-4" />
                    Archive
                </button>
            </DialogTrigger>

            <DialogContent className="sm:max-w-[460px]">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2 text-orange-600">
                        <AlertTriangle className="h-5 w-5" />
                        Archive Supplier
                    </DialogTitle>
                    <DialogDescription>
                        <strong>{supplier.name}</strong>
                        {supplier.supplier_code ? ` (${supplier.supplier_code})` : ''} will be hidden
                        from the supplier list and can no longer be ordered from. Their products,
                        prices and order history are kept, and they can be restored later.
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-3 py-1">
                    <div className="space-y-1.5">
                        <Label htmlFor="archive-supplier-reason">
                            Reason <span className="text-red-600">*</span>
                        </Label>
                        <select
                            id="archive-supplier-reason"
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
                            <Label htmlFor="archive-supplier-detail">
                                Please specify <span className="text-red-600">*</span>
                            </Label>
                            <Input
                                id="archive-supplier-detail"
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
                        {processing ? 'Archiving…' : 'Archive Supplier'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
