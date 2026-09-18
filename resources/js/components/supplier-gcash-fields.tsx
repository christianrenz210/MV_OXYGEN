import { useRef } from 'react';
import { Upload, X, QrCode } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import InputError from '@/components/input-error';
import { sanitizePhoneDigits, formatPhoneNumber, stripCountryCode } from '@/utils/phone';

/**
 * How we pay a supplier over GCash.
 *
 * The QR is held as a data URI rather than an uploaded file: this app runs on a
 * read-only filesystem where uploaded files vanish between requests, so a saved
 * path would point at nothing. Reading the image in the browser and storing the
 * result keeps the QR working wherever the app is deployed.
 */

const MAX_QR_BYTES = 400 * 1024;

interface Props {
    gcashName: string;
    gcashNumber: string;
    gcashQr: string;
    onChange: (field: 'gcash_name' | 'gcash_number' | 'gcash_qr', value: string) => void;
    errors?: Partial<Record<'gcash_name' | 'gcash_number' | 'gcash_qr', string>>;
}

export function SupplierGcashFields({ gcashName, gcashNumber, gcashQr, onChange, errors = {} }: Props) {
    const fileRef = useRef<HTMLInputElement>(null);

    const readQr = (file: File) => {
        if (file.size > MAX_QR_BYTES) {
            onChange('gcash_qr', '');
            window.alert('That QR image is too large. Please use one under 400 KB.');
            return;
        }
        const reader = new FileReader();
        reader.onload = () => onChange('gcash_qr', String(reader.result ?? ''));
        reader.readAsDataURL(file);
    };

    return (
        <div className="space-y-4 rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50/50 dark:bg-blue-900/10 p-4">
            <div>
                <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">GCash Details</h3>
                <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">
                    Used when paying this supplier from a purchase order. The QR is shown to staff to
                    scan, and the account name is checked against the receipt.
                </p>
            </div>

            <div>
                <Label htmlFor="gcash_name">GCash Account Name</Label>
                <Input
                    id="gcash_name"
                    value={gcashName}
                    onChange={(e) => onChange('gcash_name', e.target.value)}
                    placeholder="Exactly as it appears on a GCash receipt"
                />
                <InputError message={errors.gcash_name} />
            </div>

            <div>
                <Label htmlFor="gcash_number">GCash Number</Label>
                <div className="relative flex items-center">
                    <span className="absolute left-3 text-gray-600 dark:text-gray-400 text-sm font-medium">+63</span>
                    <Input
                        id="gcash_number"
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        className="pl-12"
                        value={stripCountryCode(gcashNumber)}
                        onChange={(e) => onChange('gcash_number', formatPhoneNumber(sanitizePhoneDigits(e.target.value)))}
                        placeholder="9XXXXXXXXX"
                    />
                </div>
                <InputError message={errors.gcash_number} />
            </div>

            <div>
                <Label>GCash QR Code</Label>
                <input
                    ref={fileRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) readQr(file);
                    }}
                />

                {gcashQr ? (
                    <div className="mt-1 flex items-start gap-3">
                        <img
                            src={gcashQr}
                            alt="Supplier GCash QR code"
                            className="w-24 h-24 object-contain rounded-md border border-gray-200 dark:border-gray-700 bg-white"
                        />
                        <div className="flex flex-col gap-2">
                            <button
                                type="button"
                                onClick={() => fileRef.current?.click()}
                                className="text-xs font-semibold text-[#0b57c6] dark:text-blue-300 hover:underline text-left"
                            >
                                Replace QR image
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    onChange('gcash_qr', '');
                                    if (fileRef.current) fileRef.current.value = '';
                                }}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 dark:text-red-400 hover:underline"
                            >
                                <X className="w-3 h-3" />
                                Remove
                            </button>
                        </div>
                    </div>
                ) : (
                    <button
                        type="button"
                        onClick={() => fileRef.current?.click()}
                        className="mt-1 w-full rounded-lg border-2 border-dashed border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-4 py-5 flex flex-col items-center gap-1.5 hover:border-blue-400 transition-colors"
                    >
                        <Upload className="w-6 h-6 text-gray-400 dark:text-gray-500" />
                        <span className="text-sm font-semibold text-gray-700 dark:text-gray-200">
                            Upload the supplier's GCash QR
                        </span>
                        <span className="text-xs text-gray-500 dark:text-gray-400 flex items-center gap-1">
                            <QrCode className="w-3 h-3" />
                            Screenshot from their GCash app · under 400 KB
                        </span>
                    </button>
                )}
                <InputError message={errors.gcash_qr} />
            </div>
        </div>
    );
}

export default SupplierGcashFields;
