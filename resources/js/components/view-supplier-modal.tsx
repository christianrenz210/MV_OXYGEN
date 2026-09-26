import { useState } from 'react';
import { Link } from '@inertiajs/react';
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
import { Eye, Edit } from 'lucide-react';
import SupplierDetails, {
    SupplierArchivedNotice,
    SUPPLIER_STATUS_LABELS,
    SUPPLIER_STATUS_STYLES,
    type SupplierSummary,
} from '@/components/supplier-details';

/**
 * A quick look at one supplier, without leaving the list.
 *
 * No request is made: the supplier list already carries every field shown
 * here, so the modal opens on data the browser is holding. The fields
 * themselves come from SupplierDetails, which the standalone detail page also
 * uses, so the two cannot say different things about the same supplier.
 */
export default function ViewSupplierModal({ supplier }: { supplier: SupplierSummary }) {
    const [open, setOpen] = useState(false);

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
                <button
                    type="button"
                    title="View supplier"
                    className="flex-1 flex items-center justify-center gap-1 rounded-lg bg-blue-50 px-3 py-2 text-sm font-medium text-blue-700 transition-colors hover:bg-blue-100 dark:bg-blue-900/20 dark:text-blue-300 dark:hover:bg-blue-900/40"
                >
                    <Eye className="h-4 w-4" />
                    View
                </button>
            </DialogTrigger>

            <DialogContent className="sm:max-w-[620px]">
                <DialogHeader>
                    <DialogTitle className="flex flex-wrap items-center gap-3">
                        {supplier.name}
                        <span
                            className={`rounded-full px-2 py-1 text-xs font-normal ${
                                SUPPLIER_STATUS_STYLES[supplier.status] ?? SUPPLIER_STATUS_STYLES.inactive
                            }`}
                        >
                            {SUPPLIER_STATUS_LABELS[supplier.status] ?? supplier.status}
                        </span>
                    </DialogTitle>
                    {supplier.supplier_code && (
                        <DialogDescription className="font-mono">
                            {supplier.supplier_code}
                        </DialogDescription>
                    )}
                </DialogHeader>

                <div className="space-y-4 py-1">
                    <SupplierArchivedNotice supplier={supplier} />
                    <SupplierDetails supplier={supplier} />
                </div>

                <DialogFooter>
                    <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                        Close
                    </Button>
                    {supplier.status !== 'archived' && (
                        <Link href={route('suppliers.edit', supplier.id)}>
                            <Button className="flex items-center gap-2">
                                <Edit className="h-4 w-4" />
                                Edit
                            </Button>
                        </Link>
                    )}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
