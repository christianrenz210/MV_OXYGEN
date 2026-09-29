import { Label } from '@/components/ui/label';
import InputError from '@/components/input-error';
import { SupplierGcashFields } from '@/components/supplier-gcash-fields';
import { Wallet } from 'lucide-react';

/**
 * How this supplier is paid, and the details that go with it.
 *
 * The GCash fields used to sit in the form unconditionally, so every supplier
 * was asked for a GCash name, number and QR whether or not they take GCash.
 * The panelists asked for them to move under Payment Information and become
 * conditional — they now appear only when GCash is one of the chosen methods,
 * and the server rejects them outright when it is not.
 */
export function SupplierPaymentFields({
    methods,
    selected,
    gcashName,
    gcashNumber,
    gcashQr,
    onToggleMethod,
    onChange,
    errors,
}: {
    /** { cash: 'Cash', gcash: 'GCash' } — from Supplier::PAYMENT_METHODS. */
    methods: Record<string, string>;
    selected: string[];
    gcashName: string;
    gcashNumber: string;
    gcashQr: string;
    onToggleMethod: (method: string, checked: boolean) => void;
    onChange: (field: string, value: string) => void;
    errors: Record<string, string | undefined>;
}) {
    const acceptsGcash = selected.includes('gcash');

    return (
        <div className="space-y-4 rounded-lg border border-gray-200 p-4 dark:border-gray-700">
            <div className="flex items-start gap-2">
                <Wallet className="mt-0.5 h-4 w-4 flex-shrink-0 text-gray-400" />
                <div>
                    <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                        Payment Information
                    </h3>
                    <p className="mt-0.5 text-xs text-gray-600 dark:text-gray-400">
                        How this supplier is paid when a purchase order is settled.
                    </p>
                </div>
            </div>

            <div className="space-y-2">
                <Label>
                    Payment methods <span className="text-red-600">*</span>
                </Label>
                <div className="flex flex-wrap gap-4">
                    {Object.entries(methods).map(([value, label]) => (
                        <label key={value} className="flex items-center gap-2 text-sm">
                            <input
                                type="checkbox"
                                checked={selected.includes(value)}
                                onChange={(e) => onToggleMethod(value, e.target.checked)}
                                className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 dark:border-gray-600 dark:bg-gray-900"
                            />
                            {label}
                        </label>
                    ))}
                </div>
                <InputError message={errors.payment_methods} />
            </div>

            {acceptsGcash && (
                <SupplierGcashFields
                    gcashName={gcashName}
                    gcashNumber={gcashNumber}
                    gcashQr={gcashQr}
                    onChange={onChange}
                    errors={errors}
                />
            )}
        </div>
    );
}

export default SupplierPaymentFields;
