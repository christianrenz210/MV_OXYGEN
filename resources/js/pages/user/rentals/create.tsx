import AppLayout from '@/layouts/app-layout';
import { type BreadcrumbItem } from '@/types';
import { Head, router } from '@inertiajs/react';
import { Package, Calendar, MapPin, Phone, ArrowLeft, CheckCircle, User, QrCode, AlertTriangle } from 'lucide-react';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useState, useEffect } from 'react';
import { sanitizePhoneDigits, formatPhoneNumber, stripCountryCode, isValidPhilippinePhone } from '@/utils/phone';
import { GcashScanToPay } from '@/components/gcash-scan-to-pay';
import { GcashReceiptUpload } from '@/components/gcash-receipt-upload';
import { AirwallexGcashPayment } from '@/components/airwallex-gcash-payment';

interface Props {
    breadcrumbs?: BreadcrumbItem[];
    approved_rental_requests?: string[];
    tankTypes?: { type: string; price: number; quantity: number; image?: string | null }[];
    tankSizes?: string[];
    gcashMerchantKeywords?: string[];
    gcashEnforceMerchant?: boolean;
    flash?: {
        success?: string;
        error?: string;
        new_request_id?: number;
        new_tracking_number?: string;
    };
}

export default function RentalRequestCreate({ breadcrumbs = [{ title: 'Dashboard', href: '/user/dashboard' }], approved_rental_requests = [], tankTypes = [], tankSizes = [], gcashMerchantKeywords = [], gcashEnforceMerchant = false, flash }: Props) {
    const [formData, setFormData] = useState({
        request_type: 'rental',
        recipient_name: '',
        tank_types: [''],
        tank_sizes: [''],
        quantity: '1',
        purpose: '',
        purpose_other: '',
        contact_number: '',
        location: 'General Tinio, Nueva Ecija',
        barangay: '',
        street: '',
        house_number: '',
        landmark: '',
        pickup_type: 'delivery',
        priority: 'normal',
        payment_type: 'partial',
        payment_method: 'cash',
        amount_paid: '',
        cash_amount: '',
        reference_number: ''
    });

    const [errors, setErrors] = useState<Record<string, string>>({});
    const [showSuccessModal, setShowSuccessModal] = useState(false);
    const [showGcashQrModal, setShowGcashQrModal] = useState(false);
    // Falls back to the manual receipt flow when the gateway isn't configured.
    const [onlineGcashAvailable, setOnlineGcashAvailable] = useState(true);
    const [onlinePaymentDone, setOnlinePaymentDone] = useState(false);
    const [processing, setProcessing] = useState(false);
    const [submitError, setSubmitError] = useState('');

    // Show success modal if there's a success message from backend
    useEffect(() => {
        if (flash?.success) {
            setShowSuccessModal(true);
        }
    }, [flash]);

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();

        if (hasInsufficientStock) {
            setErrors(prev => ({
                ...prev,
                quantity: `Only ${availableStock} of this tank are available.`,
            }));
            setSubmitError('There is not enough stock for the quantity you selected.');
            return;
        }

        // No reference number means the GCash payment was never verified, so the
        // request must not go through.
        if (formData.payment_method === 'gcash' && !formData.reference_number) {
            setErrors(prev => ({
                ...prev,
                reference_number: 'Upload a GCash receipt screenshot showing the reference number before submitting.',
            }));
            setSubmitError('Your GCash payment cannot be processed without a reference number.');
            return;
        }

        // Remove address fields if pickup type is selected
        const submitData: any = { ...formData };
        if (submitData.pickup_type === 'pickup') {
            delete submitData.location;
            delete submitData.barangay;
            delete submitData.street;
            delete submitData.house_number;
            delete submitData.landmark;
        } else {
            // Combine address fields for submission
            const addressParts = [submitData.house_number, submitData.street, submitData.barangay, submitData.location];
            if (submitData.landmark) {
                addressParts.push(`(Near: ${submitData.landmark})`);
            }
            submitData.address = addressParts.join(', ');
            // Remove individual fields after combining
            delete submitData.location;
            delete submitData.barangay;
            delete submitData.street;
            delete submitData.house_number;
            delete submitData.landmark;
            // Calculate delivery fee (10% of total)
            const calculatedDeliveryFee = totalPrice * 0.10;
            submitData.delivery_fee = calculatedDeliveryFee;
        }

        // Combine purpose and purpose_other if "Others" is selected
        submitData.purpose = submitData.purpose === 'Others' ? submitData.purpose_other : submitData.purpose;

        // Convert tank_types/tank_sizes arrays to comma-separated strings, keeping
        // them index-aligned so each size stays paired with its tank.
        const selectedTankIndexes = submitData.tank_types
            .map((t: string, i: number) => (t !== '' ? i : -1))
            .filter((i: number) => i !== -1);
        submitData.tank_type = selectedTankIndexes.map((i: number) => submitData.tank_types[i]).join(', ');
        submitData.tank_size = selectedTankIndexes.map((i: number) => submitData.tank_sizes[i] ?? '').join(', ');
        delete submitData.tank_types;
        delete submitData.tank_sizes;

        // Remove the payment field that doesn't apply to the selected payment method
        if (submitData.payment_method === 'cash') {
            delete submitData.reference_number;
        } else {
            delete submitData.cash_amount;
        }

        // Convert payment amounts to numbers
        submitData.amount_paid = parseFloat(submitData.amount_paid) || 0;
        if (submitData.cash_amount !== undefined) {
            submitData.cash_amount = parseFloat(submitData.cash_amount) || 0;
        }

        setSubmitError('');
        setProcessing(true);

        router.post('/user/rentals', submitData, {
            onError: (errors) => {
                setErrors(errors as Record<string, string>);
                setSubmitError('Some details need your attention below. Please review and try again.');
            },
            onSuccess: () => {
                setShowSuccessModal(true);
                // Reset form after successful submission
                setFormData({
                    request_type: 'rental',
                    recipient_name: '',
                    tank_types: [''],
                    tank_sizes: [''],
                    quantity: '1',
                    purpose: '',
                    purpose_other: '',
                    contact_number: '',
                    location: 'General Tinio, Nueva Ecija',
                    barangay: '',
                    street: '',
                    house_number: '',
                    landmark: '',
                    pickup_type: 'delivery',
                    priority: 'normal',
                    payment_type: 'partial',
                    payment_method: 'cash',
                    amount_paid: '',
                    cash_amount: '',
                    reference_number: ''
                });
            },
            onFinish: () => {
                setProcessing(false);
            }
        });
    };

    const handleChange = (field: string, value: string | number) => {
        if (field === 'contact_number') {
            const rawInput = value as string;
            const formatted = formatPhoneNumber(sanitizePhoneDigits(rawInput));

            setFormData(prev => ({ ...prev, [field]: formatted }));

            if (formatted.length > 3) {
                setErrors(prev => ({
                    ...prev,
                    contact_number: isValidPhilippinePhone(formatted) ? '' : 'Enter a valid 10-digit mobile number starting with 9'
                }));
            } else {
                setErrors(prev => ({ ...prev, contact_number: '' }));
            }
        } else if (field === 'payment_method') {
            const payingWithGcash = value === 'gcash';

            setFormData(prev => ({
                ...prev,
                payment_method: value as string,
                // Clear the field that doesn't apply to the newly selected method.
                cash_amount: payingWithGcash ? '' : prev.cash_amount,
                reference_number: payingWithGcash ? prev.reference_number : '',
                // GCash settles the whole balance in one scan, so charge the full total.
                payment_type: payingWithGcash ? 'full' : prev.payment_type,
                amount_paid: payingWithGcash && totalPrice > 0 ? totalPrice.toFixed(2) : prev.amount_paid,
            }));
            setErrors(prev => ({ ...prev, payment_method: '', cash_amount: '', reference_number: '' }));

            if (payingWithGcash && totalPrice > 0) {
                setShowGcashQrModal(true);
            }
        } else {
            setFormData(prev => ({ ...prev, [field]: value }));
            if (errors[field]) {
                setErrors(prev => ({ ...prev, [field]: '' }));
            }
        }

        // Clear tank types when switching request type
        if (field === 'request_type') {
            setFormData(prev => ({ ...prev, tank_types: [''], tank_sizes: [''] }));
        }
    };

    const handleTankTypeChange = (index: number, value: string) => {
        const newTankTypes = [...formData.tank_types];
        newTankTypes[index] = value;
        setFormData(prev => ({ ...prev, tank_types: newTankTypes }));

        // Auto-fill purpose when tank type changes (only for the first tank)
        if (index === 0) {
            setFormData(prev => ({
                ...prev,
                purpose: getAutoPurpose(value),
                purpose_other: ''
            }));
        }
    };

    const handleTankSizeChange = (index: number, value: string) => {
        const newTankSizes = [...formData.tank_sizes];
        newTankSizes[index] = value;
        setFormData(prev => ({ ...prev, tank_sizes: newTankSizes }));
        if (errors.tank_size) {
            setErrors(prev => ({ ...prev, tank_size: '' }));
        }
    };

    const handleTextAreaChange = (field: string, value: string) => {
        setFormData(prev => ({ ...prev, [field]: value }));
        if (errors[field]) {
            setErrors(prev => ({ ...prev, [field]: '' }));
        }
    };

    const breadcrumbsWithCreate: BreadcrumbItem[] = [
        ...breadcrumbs,
        { title: 'New Rental Request', href: '/user/rentals/create' }
    ];

    // Filter tank types based on request type
    const availableTankTypes = formData.request_type === 'refill'
        ? tankTypes.filter(tank => approved_rental_requests.includes(tank.type))
        : tankTypes;

    // Calculate total price: unit price x quantity
    const quantityNum = Math.max(parseInt(formData.quantity, 10) || 0, 0);
    const selectedTankStock = availableTankTypes.find(t => t.type === formData.tank_types[0]);
    const unitPrice = selectedTankStock?.price ?? 0;
    const totalPrice = unitPrice * quantityNum;

    // Ordering more than the shelf holds can't be fulfilled, so block it early.
    const availableStock = selectedTankStock?.quantity ?? 0;
    const hasInsufficientStock = Boolean(formData.tank_types[0]) && quantityNum > availableStock;

    // Calculate delivery fee (10% of total price for delivery)
    const deliveryFee = formData.pickup_type === 'delivery' ? totalPrice * 0.10 : 0;

    // Calculate total with delivery fee
    const totalWithDelivery = totalPrice + deliveryFee;

    // Payment calculations
    const amountPaidNum = parseFloat(formData.amount_paid) || 0;
    const outstandingBalance = Math.max(totalPrice - amountPaidNum, 0);
    const cashAmountNum = parseFloat(formData.cash_amount) || 0;
    const changeAmount = Math.max(cashAmountNum - amountPaidNum, 0);

    // Auto-fill amount paid with the full order total when Full Payment is selected
    useEffect(() => {
        if (formData.payment_type === 'full' && totalPrice > 0) {
            setFormData(prev => ({ ...prev, amount_paid: totalPrice.toFixed(2) }));
        }
    }, [formData.payment_type, totalPrice]);

    const getAutoPurpose = (tankType: string): string => {
        const lowerTankType = tankType.toLowerCase();
        if (lowerTankType.includes('medical') || lowerTankType.includes('oxygen')) {
            return 'Medical Use';
        } else if (lowerTankType.includes('industrial')) {
            return 'Industrial Use';
        } else if (lowerTankType.includes('welding') || lowerTankType.includes('argon') || lowerTankType.includes('acetylene')) {
            return 'Welding';
        } else if (lowerTankType.includes('construction')) {
            return 'Construction';
        } else if (lowerTankType.includes('laboratory') || lowerTankType.includes('nitro')) {
            return 'Laboratory';
        } else {
            return 'Others';
        }
    };

    return (
        <AppLayout>
            <Head title="New Rental Request" />
            <div className="min-h-screen bg-gray-50 dark:bg-gray-900 p-4 sm:p-6 w-full">
                {/* Breadcrumbs */}
                <div className="flex items-center space-x-2 text-sm text-muted-foreground mb-6">
                    <Breadcrumbs breadcrumbs={breadcrumbsWithCreate} />
                </div>

                {/* Header */}
                <div className="mb-8">
                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                        <div>
                            <h1 className="text-3xl font-bold text-gray-800 dark:text-gray-100 mb-2">New Rental Request</h1>
                            <p className="text-gray-600 dark:text-gray-400">Submit a request for oxygen tank rental</p>
                        </div>
                        <a
                            href="/user/dashboard"
                            className="flex items-center text-gray-600 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200"
                        >
                            <ArrowLeft className="w-4 h-4 mr-2" />
                            Back to Dashboard
                        </a>
                    </div>
                </div>

                {/* Form */}
                <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
                    <form onSubmit={handleSubmit} className="space-y-6">
                        {/* Request Type */}
                        <div>
                            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                                Request Type *
                            </label>
                            <select
                                value={formData.request_type}
                                onChange={(e) => handleChange('request_type', e.target.value)}
                                className={`w-full p-3 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 dark:bg-gray-900 dark:text-gray-100 ${
                                    errors.request_type ? 'border-red-500' : 'border-gray-300 dark:border-gray-600'
                                }`}
                                required
                            >
                                <option value="rental">Rent</option>
                            </select>
                            {errors.request_type && (
                                <p className="mt-1 text-sm text-red-600 dark:text-red-400">{errors.request_type}</p>
                            )}
                        </div>

                        {/* Recipient Name */}
                        <div>
                            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                                Recipient Name *
                            </label>
                            <div className="relative">
                                <User className="absolute left-3 top-3 w-4 h-4 text-gray-400 dark:text-gray-500" />
                                <input
                                    type="text"
                                    value={formData.recipient_name}
                                    onChange={(e) => handleChange('recipient_name', e.target.value)}
                                    className={`w-full p-3 pl-10 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 dark:bg-gray-900 dark:text-gray-100 ${
                                        errors.recipient_name ? 'border-red-500' : 'border-gray-300 dark:border-gray-600'
                                    }`}
                                    placeholder="Full name of the person receiving the delivery"
                                    required
                                />
                            </div>
                            {errors.recipient_name && (
                                <p className="mt-1 text-sm text-red-600 dark:text-red-400">{errors.recipient_name}</p>
                            )}
                            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">This may be different from your own name</p>
                        </div>

                        {/* Priority */}
                        <div>
                            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                                Priority Level *
                            </label>
                            <select
                                value={formData.priority}
                                onChange={(e) => handleChange('priority', e.target.value)}
                                className={`w-full p-3 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 dark:bg-gray-900 dark:text-gray-100 ${
                                    errors.priority ? 'border-red-500' : 'border-gray-300 dark:border-gray-600'
                                }`}
                                required
                            >
                                <option value="low">Low</option>
                                <option value="normal">Normal</option>
                                <option value="high">High</option>
                                <option value="urgent">Urgent</option>
                            </select>
                            {errors.priority && (
                                <p className="mt-1 text-sm text-red-600 dark:text-red-400">{errors.priority}</p>
                            )}
                        </div>

                        {/* Tank Type */}
                        <div>
                            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-3">
                                Tank Type *
                            </label>

                            {/* Multiple Tank Selections */}
                            <div className="space-y-6">
                                {formData.tank_types.map((selectedTank, index) => (
                                    <div key={index} className="border border-gray-200 dark:border-gray-700 rounded-lg p-4 bg-gray-50 dark:bg-gray-900/50">
                                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                                            {availableTankTypes.map(tank => (
                                                <div
                                                    key={tank.type}
                                                    onClick={() => handleTankTypeChange(index, tank.type)}
                                                    className={`relative cursor-pointer rounded-lg border-2 transition-all ${
                                                        selectedTank === tank.type
                                                            ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20'
                                                            : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50 bg-white dark:border-gray-700 dark:hover:border-gray-600 dark:hover:bg-gray-700 dark:bg-gray-800'
                                                    }`}
                                                >
                                                    <div className="p-4">
                                                        {tank.image ? (
                                                            <div className="w-full h-32 bg-gray-100 dark:bg-gray-700 rounded-md mb-3 overflow-hidden flex items-center justify-center">
                                                                <img
                                                                    src={tank.image}
                                                                    alt={tank.type}
                                                                    className="w-full h-full object-contain"
                                                                    onError={(e) => {
                                                                        e.currentTarget.style.display = 'none';
                                                                        e.currentTarget.parentElement?.classList.add('hidden');
                                                                        e.currentTarget.parentElement?.nextElementSibling?.classList.remove('hidden');
                                                                    }}
                                                                />
                                                            </div>
                                                        ) : null}
                                                        <div className={`w-full h-32 bg-gray-200 dark:bg-gray-700 rounded-md mb-3 flex items-center justify-center ${tank.image ? 'hidden' : ''}`}>
                                                            <Package className="w-10 h-10 text-gray-400 dark:text-gray-500" />
                                                        </div>
                                                        <h3 className="font-semibold text-gray-800 dark:text-gray-100 mb-1 text-sm">{tank.type}</h3>
                                                        <p className="text-sm text-gray-600 dark:text-gray-400 mb-1">₱{tank.price.toFixed(2)}</p>
                                                        <p className="text-xs text-gray-500 dark:text-gray-400">Stock: {tank.quantity}</p>
                                                    </div>
                                                    {selectedTank === tank.type && (
                                                        <div className="absolute top-2 right-2 w-6 h-6 bg-blue-500 rounded-full flex items-center justify-center">
                                                            <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                                                            </svg>
                                                        </div>
                                                    )}
                                                </div>
                                            ))}
                                        </div>
                                        {selectedTank === '' && (
                                            <p className="text-sm text-gray-500 dark:text-gray-400 mt-2">Please select a tank type</p>
                                        )}

                                        {selectedTank !== '' && (
                                            <div className="mt-4">
                                                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                                                    Tank Size / Capacity <span className="text-red-500">*</span>
                                                </label>
                                                <select
                                                    value={formData.tank_sizes[index] ?? ''}
                                                    onChange={(e) => handleTankSizeChange(index, e.target.value)}
                                                    required
                                                    className="w-full sm:w-64 px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                                                >
                                                    <option value="">Select size</option>
                                                    {tankSizes.map(size => (
                                                        <option key={size} value={size}>{size}</option>
                                                    ))}
                                                </select>
                                                {formData.tank_sizes[index] === '' && (
                                                    <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">Please select a tank size</p>
                                                )}
                                            </div>
                                        )}

                                        {selectedTank !== '' && (
                                            <div className="mt-4">
                                                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                                                    Quantity <span className="text-red-500">*</span>
                                                </label>
                                                <input
                                                    type="number"
                                                    min="1"
                                                    max={availableTankTypes.find(t => t.type === selectedTank)?.quantity ?? 99}
                                                    step="1"
                                                    value={formData.quantity}
                                                    onChange={(e) => handleChange('quantity', e.target.value)}
                                                    required
                                                    className="w-full sm:w-40 px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                                                />
                                                {hasInsufficientStock ? (
                                                    <div className="mt-2 flex items-start gap-2 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-900/25 px-3 py-2">
                                                        <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 flex-none mt-0.5" />
                                                        <div>
                                                            <p className="text-sm font-semibold text-red-700 dark:text-red-300">
                                                                Not enough stock
                                                            </p>
                                                            <p className="text-xs text-red-600 dark:text-red-400 mt-0.5">
                                                                You asked for {quantityNum}, but only {availableStock} {availableStock === 1 ? 'tank is' : 'tanks are'} available.
                                                                Lower the quantity or choose another tank type.
                                                            </p>
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                                                        {availableStock} available in stock
                                                    </p>
                                                )}
                                                {errors.quantity && (
                                                    <p className="mt-1 text-sm text-red-600 dark:text-red-400">{errors.quantity}</p>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                ))}
                            </div>
                            {errors.tank_type && (
                                <p className="mt-2 text-sm text-red-600">{errors.tank_type}</p>
                            )}
                            {errors.tank_size && (
                                <p className="mt-2 text-sm text-red-600">{errors.tank_size}</p>
                            )}
                        </div>

                        {/* Total Price */}
                        {totalPrice > 0 && (
                            <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 dark:bg-blue-900/20 dark:border-blue-800">
                                <div className="space-y-2">
                                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                                        <span className="text-lg font-medium text-gray-700 dark:text-gray-300">Subtotal:</span>
                                        <span className="text-xl font-semibold text-gray-800 dark:text-gray-100">₱{totalPrice.toFixed(2)}</span>
                                    </div>
                                    {formData.pickup_type === 'delivery' && (
                                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                                            <span className="text-lg font-medium text-gray-700 dark:text-gray-300">Delivery Fee (10%):</span>
                                            <span className="text-xl font-semibold text-gray-800 dark:text-gray-100">₱{deliveryFee.toFixed(2)}</span>
                                        </div>
                                    )}
                                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 pt-2 border-t border-blue-300 dark:border-blue-800">
                                        <span className="text-xl font-bold text-gray-800 dark:text-gray-100">Total:</span>
                                        <span className="text-2xl font-bold text-blue-600 dark:text-blue-400">₱{totalWithDelivery.toFixed(2)}</span>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* Payment Information */}
                        {totalPrice > 0 && (
                            <div className="border border-gray-200 rounded-lg p-4 bg-gray-50 space-y-4 dark:border-gray-700 dark:bg-gray-900/50">
                                <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300">Payment Information</h3>

                                {/* Payment Type */}
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                                        Payment Type *
                                    </label>
                                    <div className="space-y-2">
                                        <label className={`flex items-center ${formData.payment_method === 'gcash' ? 'opacity-50 cursor-not-allowed' : ''}`}>
                                            <input
                                                type="radio"
                                                name="payment_type"
                                                value="partial"
                                                checked={formData.payment_type === 'partial'}
                                                onChange={(e) => handleChange('payment_type', e.target.value)}
                                                disabled={formData.payment_method === 'gcash'}
                                                className="mr-2"
                                            />
                                            <span>Partial Payment</span>
                                        </label>
                                        <label className="flex items-center">
                                            <input
                                                type="radio"
                                                name="payment_type"
                                                value="full"
                                                checked={formData.payment_type === 'full'}
                                                onChange={(e) => handleChange('payment_type', e.target.value)}
                                                className="mr-2"
                                            />
                                            <span>Full Payment</span>
                                        </label>
                                    </div>
                                    {formData.payment_method === 'gcash' && (
                                        <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
                                            GCash settles the full balance in one scan, so the amount is set to the order total.
                                        </p>
                                    )}
                                    {errors.payment_type && (
                                        <p className="mt-1 text-sm text-red-600 dark:text-red-400">{errors.payment_type}</p>
                                    )}
                                </div>

                                {/* Payment Method */}
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                                        Payment Method *
                                    </label>
                                    <div className="space-y-2">
                                        <label className="flex items-center">
                                            <input
                                                type="radio"
                                                name="payment_method"
                                                value="cash"
                                                checked={formData.payment_method === 'cash'}
                                                onChange={(e) => handleChange('payment_method', e.target.value)}
                                                className="mr-2"
                                            />
                                            <span>Cash</span>
                                        </label>
                                        <label className="flex items-center">
                                            <input
                                                type="radio"
                                                name="payment_method"
                                                value="gcash"
                                                checked={formData.payment_method === 'gcash'}
                                                onChange={(e) => handleChange('payment_method', e.target.value)}
                                                className="mr-2"
                                            />
                                            <span>GCash</span>
                                        </label>
                                    </div>
                                    {errors.payment_method && (
                                        <p className="mt-1 text-sm text-red-600 dark:text-red-400">{errors.payment_method}</p>
                                    )}
                                </div>

                                {/* Amount Paid */}
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                                        Amount Paid (₱) *
                                    </label>
                                    <input
                                        type="number"
                                        step="0.01"
                                        min="0"
                                        max={totalPrice}
                                        value={formData.amount_paid}
                                        onChange={(e) => handleChange('amount_paid', e.target.value)}
                                        disabled={formData.payment_type === 'full'}
                                        className={`w-full p-3 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 dark:bg-gray-900 dark:text-gray-100 ${
                                            formData.payment_type === 'full' ? 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400' : ''
                                        } ${errors.amount_paid ? 'border-red-500' : 'border-gray-300 dark:border-gray-600'}`}
                                        placeholder="0.00"
                                        required
                                    />
                                    {errors.amount_paid && (
                                        <p className="mt-1 text-sm text-red-600 dark:text-red-400">{errors.amount_paid}</p>
                                    )}
                                    {formData.payment_type === 'full' && (
                                        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Auto-filled with the full order total</p>
                                    )}
                                </div>

                                {/* Cash Amount - only when paying with cash */}
                                {formData.payment_method === 'cash' && (
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                                            Cash Amount *
                                        </label>
                                        <input
                                            type="number"
                                            step="0.01"
                                            min="0"
                                            value={formData.cash_amount}
                                            onChange={(e) => handleChange('cash_amount', e.target.value)}
                                            className={`w-full p-3 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 dark:bg-gray-900 dark:text-gray-100 ${
                                                errors.cash_amount ? 'border-red-500' : 'border-gray-300 dark:border-gray-600'
                                            }`}
                                            placeholder="Amount of cash you will bring"
                                            required
                                        />
                                        {errors.cash_amount && (
                                            <p className="mt-1 text-sm text-red-600 dark:text-red-400">{errors.cash_amount}</p>
                                        )}
                                        {cashAmountNum > 0 && (
                                            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Change: ₱{changeAmount.toFixed(2)}</p>
                                        )}
                                    </div>
                                )}

                                {/* Scan-to-pay QR opens in a modal when GCash is chosen */}
                                {formData.payment_method === 'gcash' && (
                                    <button
                                        type="button"
                                        onClick={() => setShowGcashQrModal(true)}
                                        className="mb-4 w-full flex items-center justify-center gap-2 rounded-lg border border-blue-300 dark:border-blue-800 bg-blue-50 dark:bg-blue-900/30 px-4 py-3 text-sm font-semibold text-[#0b57c6] dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors"
                                    >
                                        <QrCode className="w-4 h-4" />
                                        Show GCash QR to pay
                                    </button>
                                )}

                                {/* Reference Number - only when paying with GCash */}
                                {formData.payment_method === 'gcash' && (
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                                            {onlinePaymentDone ? 'GCash Payment' : 'GCash Reference Number *'}
                                        </label>

                                        {onlinePaymentDone ? (
                                            <div className="flex items-start gap-2 rounded-lg border border-green-200 dark:border-green-900 bg-green-50 dark:bg-green-900/25 px-3 py-3">
                                                <CheckCircle className="w-5 h-5 text-green-600 dark:text-green-400 flex-none mt-0.5" />
                                                <div className="min-w-0">
                                                    <p className="text-sm font-semibold text-green-800 dark:text-green-300">
                                                        Payment confirmed by GCash
                                                    </p>
                                                    <p className="font-mono text-xs text-gray-600 dark:text-gray-400 break-all mt-0.5">
                                                        {formData.reference_number}
                                                    </p>
                                                </div>
                                            </div>
                                        ) : !onlineGcashAvailable ? (
                                            <GcashReceiptUpload
                                                onReferenceDetected={(ref) => handleChange('reference_number', ref)}
                                                merchantKeywords={gcashMerchantKeywords}
                                                enforceMerchant={gcashEnforceMerchant}
                                                expectedAmount={parseFloat(formData.amount_paid) || 0}
                                            />
                                        ) : (
                                            <p className="text-sm text-gray-500 dark:text-gray-400">
                                                Open the GCash QR above and complete your payment — this fills in
                                                automatically once GCash confirms it.
                                            </p>
                                        )}

                                        {errors.reference_number && (
                                            <p className="mt-2 text-sm text-red-600 dark:text-red-400">{errors.reference_number}</p>
                                        )}
                                    </div>
                                )}

                                {/* Outstanding Balance */}
                                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 pt-2 border-t border-gray-300 dark:border-gray-600">
                                    <span className="text-sm font-medium text-gray-700 dark:text-gray-300">Outstanding Balance:</span>
                                    <span className="text-lg font-bold text-amber-600 dark:text-amber-400">₱{outstandingBalance.toFixed(2)}</span>
                                </div>
                            </div>
                        )}

                        {/* Pickup Type */}
                        <div>
                            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                                Pickup Type *
                            </label>
                            <div className="space-y-2">
                                <label className="flex items-center">
                                    <input
                                        type="radio"
                                        name="pickup_type"
                                        value="delivery"
                                        checked={formData.pickup_type === 'delivery'}
                                        onChange={(e) => handleChange('pickup_type', e.target.value)}
                                        className="mr-2"
                                    />
                                    <span>Delivery</span>
                                </label>
                                <label className="flex items-center">
                                    <input
                                        type="radio"
                                        name="pickup_type"
                                        value="pickup"
                                        checked={formData.pickup_type === 'pickup'}
                                        onChange={(e) => handleChange('pickup_type', e.target.value)}
                                        className="mr-2"
                                    />
                                    <span>Pickup</span>
                                </label>
                            </div>
                            {errors.pickup_type && (
                                <p className="mt-1 text-sm text-red-600 dark:text-red-400">{errors.pickup_type}</p>
                            )}
                        </div>

                        {/* Purpose */}
                        <div>
                            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                                Purpose *
                            </label>
                            <select
                                value={formData.purpose}
                                onChange={(e) => handleChange('purpose', e.target.value)}
                                className={`w-full p-3 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 dark:bg-gray-900 dark:text-gray-100 ${
                                    errors.purpose ? 'border-red-500' : 'border-gray-300 dark:border-gray-600'
                                }`}
                                required
                            >
                                <option value="">Select Purpose</option>
                                <option value="Medical Use">Medical Use</option>
                                <option value="Industrial Use">Industrial Use</option>
                                <option value="Construction">Construction</option>
                                <option value="Welding">Welding</option>
                                <option value="Laboratory">Laboratory</option>
                                <option value="Emergency">Emergency</option>
                                <option value="Others">Others</option>
                            </select>
                            {errors.purpose && (
                                <p className="mt-1 text-sm text-red-600 dark:text-red-400">{errors.purpose}</p>
                            )}
                        </div>

                        {/* Purpose Other - Only show when Others is selected */}
                        {formData.purpose === 'Others' && (
                            <div>
                                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                                    Please Specify *
                                </label>
                                <textarea
                                    value={formData.purpose_other}
                                    onChange={(e) => handleTextAreaChange('purpose_other', e.target.value)}
                                    rows={3}
                                    className={`w-full p-3 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 dark:bg-gray-900 dark:text-gray-100 ${
                                    errors.purpose_other ? 'border-red-500' : 'border-gray-300 dark:border-gray-600'
                                }`}
                                    placeholder="Please describe the purpose of your rental request..."
                                    required
                                />
                                {errors.purpose_other && (
                                    <p className="mt-1 text-sm text-red-600 dark:text-red-400">{errors.purpose_other}</p>
                                )}
                            </div>
                        )}

                        {/* Contact Information */}
                        <div>
                            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                                Contact Number *
                            </label>
                            <div className="relative">
                                <div className="absolute left-3 top-3 text-gray-600 dark:text-gray-400 font-medium">+63</div>
                                <Phone className="absolute left-16 top-3 w-4 h-4 text-gray-400 dark:text-gray-500" />
                                <input
                                    type="tel"
                                    inputMode="numeric"
                                    value={stripCountryCode(formData.contact_number)}
                                    onChange={(e) => handleChange('contact_number', e.target.value)}
                                    className={`w-full p-3 pl-20 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 dark:bg-gray-900 dark:text-gray-100 ${
                                        errors.contact_number ? 'border-red-500' : 'border-gray-300 dark:border-gray-600'
                                    }`}
                                    placeholder="9XXXXXXXXX"
                                    maxLength={10}
                                    required
                                />
                            </div>
                            {errors.contact_number && (
                                <p className="mt-1 text-sm text-red-600 dark:text-red-400">{errors.contact_number}</p>
                            )}
                            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Format: +63 9XXXXXXXXX (starts with 9, not 0)</p>
                        </div>

                        {/* Delivery Address - Only show when delivery is selected */}
                        {formData.pickup_type === 'delivery' && (
                            <div>
                                <div className="flex items-center mb-3">
                                    <MapPin className="w-4 h-4 text-gray-600 dark:text-gray-400 mr-2" />
                                    <label className="text-sm font-medium text-gray-700 dark:text-gray-300">
                                        Delivery Address *
                                    </label>
                                </div>
                                
                                <div className="space-y-4">
                                    {/* Location */}
                                    <div>
                                        <label className="block text-sm font-medium text-gray-600 dark:text-gray-400 mb-1">
                                            Location/Municipality *
                                        </label>
                                        <input
                                            type="text"
                                            value={formData.location}
                                            readOnly
                                            className={`w-full p-3 border rounded-lg bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300 ${
                                                errors.location ? 'border-red-500' : 'border-gray-300 dark:border-gray-600'
                                            }`}
                                            placeholder="General Tinio, Nueva Ecija"
                                            required={formData.pickup_type === 'delivery'}
                                        />
                                        <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">Fixed to General Tinio, Nueva Ecija</p>
                                        {errors.location && (
                                            <p className="mt-1 text-sm text-red-600 dark:text-red-400">{errors.location}</p>
                                        )}
                                    </div>

                                    {/* Barangay */}
                                    <div>
                                        <label className="block text-sm font-medium text-gray-600 dark:text-gray-400 mb-1">
                                            Barangay *
                                        </label>
                                        <select
                                            value={formData.barangay}
                                            onChange={(e) => handleChange('barangay', e.target.value)}
                                            className={`w-full p-3 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 dark:bg-gray-900 dark:text-gray-100 ${
                                                errors.barangay ? 'border-red-500' : 'border-gray-300 dark:border-gray-600'
                                            }`}
                                            required={formData.pickup_type === 'delivery'}
                                        >
                                            <option value="">Select Barangay</option>
                                            <option value="Padolina">Padolina</option>
                                            <option value="Concepcion">Concepcion</option>
                                            <option value="Rio Chico">Rio Chico</option>
                                            <option value="Pias">Pias</option>
                                            <option value="Nazareth">Nazareth</option>
                                            <option value="San Pedro">San Pedro</option>
                                            <option value="Poblacion West">Poblacion West</option>
                                            <option value="Poblacion Central">Poblacion Central</option>
                                            <option value="Sampaguita">Sampaguita</option>
                                            <option value="Bago">Bago</option>
                                            <option value="Poblacion East">Poblacion East</option>
                                            <option value="Pulong Matong">Pulong Matong</option>
                                            <option value="Palale">Palale</option>
                                        </select>
                                        {errors.barangay && (
                                            <p className="mt-1 text-sm text-red-600 dark:text-red-400">{errors.barangay}</p>
                                        )}
                                    </div>


                                    {/* Street */}
                                    <div>
                                        <label className="block text-sm font-medium text-gray-600 dark:text-gray-400 mb-1">
                                            Street *
                                        </label>
                                        <input
                                            type="text"
                                            value={formData.street}
                                            onChange={(e) => handleChange('street', e.target.value)}
                                            className={`w-full p-3 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 dark:bg-gray-900 dark:text-gray-100 ${
                                                errors.street ? 'border-red-500' : 'border-gray-300 dark:border-gray-600'
                                            }`}
                                            placeholder="e.g., Rizal Street"
                                            required={formData.pickup_type === 'delivery'}
                                        />
                                        {errors.street && (
                                            <p className="mt-1 text-sm text-red-600 dark:text-red-400">{errors.street}</p>
                                        )}
                                    </div>

                                    {/* House Number */}
                                    <div>
                                        <label className="block text-sm font-medium text-gray-600 dark:text-gray-400 mb-1">
                                            House Number/Block/Lot *
                                        </label>
                                        <input
                                            type="text"
                                            value={formData.house_number}
                                            onChange={(e) => handleChange('house_number', e.target.value)}
                                            className={`w-full p-3 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 dark:bg-gray-900 dark:text-gray-100 ${
                                                errors.house_number ? 'border-red-500' : 'border-gray-300 dark:border-gray-600'
                                            }`}
                                            placeholder="e.g., Block 1 Lot 23, House No. 45"
                                            required={formData.pickup_type === 'delivery'}
                                        />
                                        {errors.house_number && (
                                            <p className="mt-1 text-sm text-red-600 dark:text-red-400">{errors.house_number}</p>
                                        )}
                                    </div>

                                    {/* Landmark */}
                                    <div>
                                        <label className="block text-sm font-medium text-gray-600 dark:text-gray-400 mb-1">
                                            Landmark (Optional)
                                        </label>
                                        <input
                                            type="text"
                                            value={formData.landmark}
                                            onChange={(e) => handleChange('landmark', e.target.value)}
                                            className={`w-full p-3 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 dark:bg-gray-900 dark:text-gray-100 ${
                                                errors.landmark ? 'border-red-500' : 'border-gray-300 dark:border-gray-600'
                                            }`}
                                            placeholder="e.g., Near school, beside church, in front of market"
                                        />
                                        {errors.landmark && (
                                            <p className="mt-1 text-sm text-red-600 dark:text-red-400">{errors.landmark}</p>
                                        )}
                                        <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">Helps our delivery team find your location easily</p>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* Submit error banner */}
                        {submitError && (
                            <div className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4 dark:bg-red-900/20 dark:border-red-800">
                                <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-red-100 dark:bg-red-900/40">
                                    <span className="text-red-600 dark:text-red-300 font-bold">!</span>
                                </div>
                                <div>
                                    <p className="font-semibold text-red-800 dark:text-red-300">Something went wrong</p>
                                    <p className="text-sm text-red-700 mt-0.5 dark:text-red-400">{submitError}</p>
                                </div>
                            </div>
                        )}

                        {/* Submit Button */}
                        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
                            <a
                                href="/user/dashboard"
                                className="w-full sm:w-auto text-center px-6 py-3 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700"
                            >
                                Cancel
                            </a>
                            <button
                                type="submit"
                                disabled={processing}
                                className="w-full sm:w-auto justify-center px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors flex items-center disabled:opacity-60 disabled:cursor-not-allowed"
                            >
                                {processing ? (
                                    <>
                                        <svg className="w-4 h-4 mr-2 animate-spin" viewBox="0 0 24 24" fill="none">
                                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                                        </svg>
                                        Submitting...
                                    </>
                                ) : (
                                    <>
                                        <Package className="w-4 h-4 mr-2" />
                                        Submit Request
                                    </>
                                )}
                            </button>
                        </div>
                    </form>
                </div>

                {/* Success Modal — confirms the order and points to the next step */}
                <Dialog open={showGcashQrModal} onOpenChange={setShowGcashQrModal}>
                    <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto p-0 gap-0">
                        <DialogHeader className="sr-only">
                            <DialogTitle>Pay with GCash</DialogTitle>
                            <DialogDescription>Scan the QR code with your GCash app, then enter the reference number.</DialogDescription>
                        </DialogHeader>
                        <AirwallexGcashPayment
                            amount={parseFloat(formData.amount_paid) || 0}
                            onUnavailable={() => setOnlineGcashAvailable(false)}
                            onPaid={(intentId) => {
                                setOnlinePaymentDone(true);
                                handleChange('reference_number', intentId);
                            }}
                            fallback={
                                <GcashScanToPay
                                    amount={parseFloat(formData.amount_paid) || 0}
                                    footer={
                                        <button
                                            type="button"
                                            onClick={() => setShowGcashQrModal(false)}
                                            className="w-full rounded-lg bg-[#0b57c6] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0a4aa0] transition-colors"
                                        >
                                            I've paid — upload my receipt
                                        </button>
                                    }
                                />
                            }
                        />
                        {onlinePaymentDone && (
                            <div className="p-4 pt-0">
                                <button
                                    type="button"
                                    onClick={() => setShowGcashQrModal(false)}
                                    className="w-full rounded-lg bg-green-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-green-700 transition-colors"
                                >
                                    Continue
                                </button>
                            </div>
                        )}
                    </DialogContent>
                </Dialog>

                <Dialog open={showSuccessModal} onOpenChange={setShowSuccessModal}>
                    <DialogContent>
                        <DialogHeader>
                            <div className="flex flex-col items-center text-center">
                                <div className="w-16 h-16 bg-green-100 dark:bg-green-900/40 rounded-full flex items-center justify-center mb-4">
                                    <CheckCircle className="w-8 h-8 text-green-600 dark:text-green-300" />
                                </div>
                                <DialogTitle className="text-2xl">Order Placed!</DialogTitle>
                                <DialogDescription className="text-base mt-2">
                                    {flash?.new_tracking_number ? (
                                        <>Your order <span className="font-semibold text-gray-800 dark:text-gray-100">#{flash.new_tracking_number}</span> has been submitted.</>
                                    ) : (
                                        'Your rental request has been submitted successfully.'
                                    )}
                                </DialogDescription>
                            </div>
                        </DialogHeader>

                        <div className="mt-2 rounded-lg border border-blue-100 bg-blue-50 p-4 text-sm text-blue-800 dark:bg-blue-900/20 dark:border-blue-800 dark:text-blue-300">
                            <p className="font-semibold">What happens next</p>
                            <p className="mt-1">Our team will review and confirm your order shortly. You'll be notified as it moves through Confirmed → Preparing → Out for Delivery.</p>
                        </div>

                        <div className="flex flex-col-reverse sm:flex-row gap-3 mt-6">
                            <a
                                href="/user/rentals"
                                className="w-full sm:w-auto text-center px-6 py-3 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700"
                            >
                                View My Rentals
                            </a>
                            {flash?.new_request_id ? (
                                <a
                                    href={`/user/rentals/${flash.new_request_id}`}
                                    className="w-full sm:w-auto text-center px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                                >
                                    Track Order
                                </a>
                            ) : (
                                <button
                                    onClick={() => setShowSuccessModal(false)}
                                    className="w-full sm:w-auto px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                                >
                                    Close
                                </button>
                            )}
                        </div>
                    </DialogContent>
                </Dialog>
            </div>
        </AppLayout>
    );
}
