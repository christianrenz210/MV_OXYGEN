import { Building2, MapPin, Phone, Mail, User, KeyRound, StickyNote } from 'lucide-react';

/**
 * The fields shown when looking at one supplier.
 *
 * Shared by the View modal on the supplier list and the standalone detail
 * page, so the two can never drift apart — which is exactly what happened
 * between the rentals list and the rentals detail page, where the same request
 * read differently depending on which screen you opened it from.
 */

export interface SupplierSummary {
    id: number;
    supplier_code: string | null;
    status: string;
    status_reason: string | null;
    name: string;
    plant_name: string | null;
    address: string;
    contact_person: string;
    contact_number: string;
    email: string | null;
    notes: string | null;
    portal_state: 'none' | 'invited' | 'active';
}

export const SUPPLIER_STATUS_LABELS: Record<string, string> = {
    active: 'Active',
    inactive: 'Inactive',
    archived: 'Archived',
};

export const SUPPLIER_STATUS_STYLES: Record<string, string> = {
    active: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300',
    inactive: 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-400',
    archived: 'bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300',
};

/**
 * The portal access line is hidden on request. Inviting a supplier was taken
 * off the interface, so there is nothing an admin can do about this state and
 * reporting it is only noise. The wording below and the data behind it are
 * left intact — showing it again is this one line.
 */
const SHOW_PORTAL_ACCESS = false;

const portalWording = (state: SupplierSummary['portal_state']) => {
    if (state === 'active') return 'Signed in — this supplier is using the portal';
    if (state === 'invited') return 'Account exists, but they have not signed in yet';
    return 'No portal account';
};

/** One labelled fact. Every field here says what it is. */
function Field({ icon: Icon, label, children }: {
    icon: React.ComponentType<{ className?: string }>;
    label: string;
    children: React.ReactNode;
}) {
    return (
        <div className="flex items-start gap-3">
            <Icon className="mt-0.5 h-4 w-4 flex-shrink-0 text-gray-400" />
            <div className="min-w-0">
                <p className="text-xs uppercase tracking-wide text-gray-400 dark:text-gray-500">{label}</p>
                <p className="break-words text-sm text-gray-800 dark:text-gray-200">{children}</p>
            </div>
        </div>
    );
}

export function SupplierArchivedNotice({ supplier }: { supplier: SupplierSummary }) {
    if (supplier.status !== 'archived' || !supplier.status_reason) {
        return null;
    }

    return (
        <div className="rounded-lg border border-orange-200 bg-orange-50 p-4 dark:border-orange-900/40 dark:bg-orange-900/20">
            <p className="text-sm text-orange-800 dark:text-orange-300">
                <strong>Archived.</strong> {supplier.status_reason}. Their products and order history
                are kept and they can be restored from the supplier list.
            </p>
        </div>
    );
}

export default function SupplierDetails({ supplier }: { supplier: SupplierSummary }) {
    return (
        <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field icon={Building2} label="Plant / Primary Location">
                    {supplier.plant_name || 'Not recorded'}
                </Field>
                <Field icon={MapPin} label="Primary Location Address">
                    {supplier.address}
                </Field>
                <Field icon={User} label="Primary Contact Person">
                    {supplier.contact_person}
                </Field>
                <Field icon={Phone} label="Contact Number">
                    {supplier.contact_number}
                </Field>
                <Field icon={Mail} label="Email">
                    {supplier.email || 'Not recorded'}
                </Field>
                {SHOW_PORTAL_ACCESS && (
                    <Field icon={KeyRound} label="Portal access">
                        {portalWording(supplier.portal_state)}
                    </Field>
                )}
            </div>

            {supplier.notes && (
                <div className="border-t pt-4 dark:border-gray-700">
                    <Field icon={StickyNote} label="Notes">{supplier.notes}</Field>
                </div>
            )}
        </div>
    );
}
