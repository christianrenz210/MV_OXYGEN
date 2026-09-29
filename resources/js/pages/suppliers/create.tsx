import AppLayout from '@/layouts/app-layout';
import { type BreadcrumbItem } from '@/types';
import { Head, Link, useForm } from '@inertiajs/react';
import { Building2, MapPin, Phone, Mail, AlertCircle, ArrowLeft, Eye, EyeOff, CheckCircle, AlertTriangle as AlertTriangleIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import InputError from '@/components/input-error';
import { SupplierPaymentFields } from '@/components/supplier-payment-fields';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { useState, useEffect } from 'react';
import { sanitizePhoneDigits, formatPhoneNumber, stripCountryCode } from '@/utils/phone';

const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Dashboard', href: '/dashboard' },
    { title: 'Suppliers', href: '/suppliers' },
    { title: 'Add Supplier', href: '/suppliers/create' },
];

export default function SupplierCreate({ paymentMethods }: { paymentMethods: Record<string, string> }) {
    const { data, setData, post, processing, errors } = useForm({
        name: '',
        plant_name: '',
        address: '',
        contact_person: '',
        contact_number: '',
        email: '',
        notes: '',
        gcash_name: '',
        gcash_number: '',
        gcash_qr: '',
        payment_methods: ['cash'] as string[],
    });

    /**
     * Unticking GCash clears its details: the server rejects them when GCash
     * is not a chosen method, so leaving them behind would fail validation on
     * a field the form is no longer showing.
     */
    const toggleMethod = (method: string, checked: boolean) => {
        const next = checked
            ? [...data.payment_methods, method]
            : data.payment_methods.filter((m) => m !== method);

        setData((current) => ({
            ...current,
            payment_methods: next,
            ...(method === 'gcash' && !checked
                ? { gcash_name: '', gcash_number: '', gcash_qr: '' }
                : {}),
        }));
    };


    // A supplier is a company record. Portal access is granted separately
    // through Invite, which emails a set-password link, so no password is
    // chosen here and the strength meter that served it is gone.
    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        post(route('suppliers.store'));
    };

    return (
        <AppLayout>
            <Head title="Add Supplier - MV Oxygen Trading" />

            <div className="p-4 sm:p-6 space-y-6">
                {/* Breadcrumbs at the bottom */}
            <div className="flex items-center space-x-2 text-sm text-muted-foreground">
                <Breadcrumbs breadcrumbs={breadcrumbs} />
            </div>
                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
                    <Link href={route('suppliers.index')}>
                        <Button variant="outline" size="icon">
                            <ArrowLeft className="w-4 h-4" />
                        </Button>
                    </Link>
                    <div>
                        <h1 className="text-3xl font-bold text-gray-900 dark:text-gray-100">Add Supplier</h1>
                        <p className="mt-2 text-gray-600 dark:text-gray-400">Company details only — portal access is granted separately with Invite</p>
                    </div>
                </div>

                <div className="bg-white dark:bg-gray-800 rounded-lg shadow p-6">
                    <form onSubmit={handleSubmit} className="space-y-6">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                                <Label htmlFor="name">Supplier Name *</Label>
                                <Input
                                    id="name"
                                    type="text"
                                    value={data.name}
                                    onChange={(e) => setData('name', e.target.value)}
                                    placeholder="e.g., Oxygen Supply Co."
                                    required
                                />
                                <InputError message={errors.name} />
                            </div>

                            <div>
                                <Label htmlFor="plant_name">Plant / Primary Location</Label>
                                <Input
                                    id="plant_name"
                                    type="text"
                                    value={data.plant_name}
                                    onChange={(e) => setData('plant_name', e.target.value)}
                                    placeholder="e.g., Main Plant"
                                />
                                <InputError message={errors.plant_name} />
                            </div>
                        </div>

                        <div>
                            <Label htmlFor="address">Primary Location Address *</Label>
                            <div className="relative">
                                <MapPin className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 dark:text-gray-500 w-4 h-4" />
                                <Input
                                    id="address"
                                    type="text"
                                    value={data.address}
                                    onChange={(e) => setData('address', e.target.value)}
                                    placeholder="e.g., 123 Main St, City"
                                    className="pl-10"
                                    required
                                />
                            </div>
                            <InputError message={errors.address} />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                                <Label htmlFor="contact_person">Primary Contact Person *</Label>
                                <div className="relative">
                                    <AlertCircle className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 dark:text-gray-500 w-4 h-4" />
                                    <Input
                                        id="contact_person"
                                        type="text"
                                        value={data.contact_person}
                                        onChange={(e) => setData('contact_person', e.target.value)}
                                        placeholder="e.g., John Doe"
                                        className="pl-10"
                                        required
                                    />
                                </div>
                                <InputError message={errors.contact_person} />
                            </div>

                            <div>
                                <Label htmlFor="contact_number">Contact Number *</Label>
                                <div className="relative flex items-center">
                                    <Phone className="absolute left-3 text-gray-400 dark:text-gray-500 w-4 h-4 pointer-events-none" />
                                    <span className="absolute left-9 text-gray-600 dark:text-gray-400 text-sm font-medium">+63</span>
                                    <Input
                                        id="contact_number"
                                        type="tel"
                                        inputMode="numeric"
                                        maxLength={10}
                                        value={stripCountryCode(data.contact_number)}
                                        onChange={(e) => setData('contact_number', formatPhoneNumber(sanitizePhoneDigits(e.target.value)))}
                                        placeholder="9XXXXXXXXX"
                                        className="pl-16"
                                        required
                                    />
                                </div>
                                <InputError message={errors.contact_number} />
                            </div>

                            <SupplierPaymentFields
                                methods={paymentMethods}
                                selected={data.payment_methods}
                                gcashName={data.gcash_name}
                                gcashNumber={data.gcash_number}
                                gcashQr={data.gcash_qr}
                                onToggleMethod={toggleMethod}
                                onChange={(field, value) => setData(field as never, value as never)}
                                errors={errors}
                            />

                        </div>

                        <div>
                            <Label htmlFor="email">Email Address *</Label>
                            <div className="relative">
                                <Mail className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 dark:text-gray-500 w-4 h-4" />
                                <Input
                                    id="email"
                                    type="email"
                                    value={data.email}
                                    onChange={(e) => setData('email', e.target.value)}
                                    placeholder="e.g., supplier@example.com"
                                    className="pl-10"
                                    required
                                />
                            </div>
                            <InputError message={errors.email} />
                        </div>

                        <div>
                            <Label htmlFor="notes">Notes (Optional)</Label>
                            <textarea
                                id="notes"
                                value={data.notes}
                                onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setData('notes', e.target.value)}
                                placeholder="Additional notes about this supplier..."
                                rows={3}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 dark:bg-gray-900 dark:border-gray-600 dark:text-gray-100"
                            />
                            <InputError message={errors.notes} />
                        </div>

                        <div className="flex flex-col-reverse sm:flex-row gap-3">
                            <Link href={route('suppliers.index')} className="w-full sm:w-auto">
                                <Button variant="outline" type="button" className="w-full sm:w-auto">
                                    Cancel
                                </Button>
                            </Link>
                            <Button type="submit" disabled={processing} className="w-full sm:w-auto">
                                {processing ? 'Creating...' : 'Create Supplier'}
                            </Button>
                        </div>
                    </form>
                </div>
            </div>
        </AppLayout>
    );
}
