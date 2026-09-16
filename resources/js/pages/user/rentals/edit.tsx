import AppLayout from '@/layouts/app-layout';
import { type BreadcrumbItem } from '@/types';
import { Head, router, usePage } from '@inertiajs/react';
import { Package, Calendar, MapPin, Phone, ArrowLeft, CheckCircle } from 'lucide-react';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useState, useEffect } from 'react';
import { sanitizePhoneDigits, formatPhoneNumber, stripCountryCode, isValidPhilippinePhone } from '@/utils/phone';

interface RentalRequest {
    id: number;
    recipient_name?: string;
    tank_type: string;
    tank_size?: string;
    quantity: number;
    start_date: string;
    end_date: string;
    purpose: string;
    contact_number: string;
    address: string;
    status: string;
    assigned_tank?: {
        tank_id: string;
        tank_type: string;
        quantity: number;
        status: string;
        image?: string;
    };
}

interface PageProps {
    rentalRequest: RentalRequest;
    breadcrumbs: BreadcrumbItem[];
    auth: {
        user: {
            id: number;
            name: string;
            email: string;
            role: string;
        };
    };
    [key: string]: any;
}

export default function RentalRequestEdit() {
    const { props } = usePage<PageProps>();
    const { rentalRequest, breadcrumbs, tankTypes = [], tankSizes = [] } = props;

    // Debug: Check if assigned_tank and image are received
    console.log('Edit page rentalRequest:', rentalRequest);
    console.log('Assigned tank:', rentalRequest.assigned_tank);
    console.log('Assigned tank image:', rentalRequest.assigned_tank?.image);
    
    const [formData, setFormData] = useState({
        request_type: rentalRequest.request_type || 'rental',
        tank_types: rentalRequest.tank_type ? rentalRequest.tank_type.split(', ') : [''],
        tank_sizes: rentalRequest.tank_size ? rentalRequest.tank_size.split(', ') : [''],
        purpose: rentalRequest.purpose || '',
        purpose_other: '',
        contact_number: rentalRequest.contact_number || '',
        location: 'General Tinio, Nueva Ecija',
        barangay: '',
        street: '',
        house_number: '',
        landmark: '',
        pickup_type: rentalRequest.address && rentalRequest.address !== 'Pickup at Store' ? 'delivery' : 'pickup',
        priority: 'normal'
    });

    const [errors, setErrors] = useState<Record<string, string>>({});
    const [showSuccessModal, setShowSuccessModal] = useState(false);

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();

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

        router.put(`/user/rentals/${rentalRequest.id}`, submitData, {
            onError: (errors) => {
                setErrors(errors as Record<string, string>);
            },
            onSuccess: () => {
                setShowSuccessModal(true);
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

    const removeTank = (index: number) => {
        if (formData.tank_types.length > 1) {
            const newTankTypes = formData.tank_types.filter((_, i) => i !== index);
            const newTankSizes = formData.tank_sizes.filter((_, i) => i !== index);
            setFormData(prev => ({ ...prev, tank_types: newTankTypes, tank_sizes: newTankSizes }));
        }
    };

    const handleTextAreaChange = (field: string, value: string) => {
        setFormData(prev => ({ ...prev, [field]: value }));
        if (errors[field]) {
            setErrors(prev => ({ ...prev, [field]: '' }));
        }
    };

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

    const availableTankTypes = tankTypes;

    // Calculate total price
    const totalPrice = formData.tank_types.reduce((sum, tankType) => {
        if (!tankType) return sum;
        const tank = availableTankTypes.find(t => t.type === tankType);
        return sum + (tank ? tank.price : 0);
    }, 0);

    // Calculate delivery fee (10% of total price for delivery)
    const deliveryFee = formData.pickup_type === 'delivery' ? totalPrice * 0.10 : 0;

    // Calculate total with delivery fee
    const totalWithDelivery = totalPrice + deliveryFee;

    return (
        <AppLayout>
            <Head title={`Edit Rental Request #${rentalRequest.id}`} />
            <div className="min-h-screen bg-gray-50 dark:bg-gray-900 p-4 sm:p-6 w-full">
                {/* Breadcrumbs */}
                <div className="flex items-center space-x-2 text-sm text-muted-foreground mb-6">
                    <Breadcrumbs breadcrumbs={breadcrumbs} />
                </div>

                {/* Header */}
                <div className="mb-8">
                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                        <div>
                            <h1 className="text-3xl font-bold text-gray-800 dark:text-gray-100 mb-2">Edit Rental Request</h1>
                            <p className="text-gray-600 dark:text-gray-400">Update your rental request details</p>
                        </div>
                        <a
                            href={`/user/rentals/${rentalRequest.id}`}
                            className="flex items-center text-gray-600 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200"
                        >
                            <ArrowLeft className="w-4 h-4 mr-2" />
                            Back to Request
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
                                <option value="rental">New Rental</option>
                            </select>
                            {errors.request_type && (
                                <p className="mt-1 text-sm text-red-600">{errors.request_type}</p>
                            )}
                        </div>

                        {/* Recipient Name (read-only) */}
                        <div>
                            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                                Recipient Name
                            </label>
                            <input
                                type="text"
                                value={rentalRequest.recipient_name || ''}
                                readOnly
                                className="w-full p-3 border border-gray-300 dark:border-gray-600 rounded-lg bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300"
                            />
                            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                                Recipient name cannot be changed here. Contact support if this needs to be updated.
                            </p>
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
                                <p className="mt-1 text-sm text-red-600">{errors.priority}</p>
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
                                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-3">
                                            <span className="text-sm font-medium text-gray-700 dark:text-gray-300">Tank #{index + 1}</span>
                                            {formData.tank_types.length > 1 && (
                                                <button
                                                    type="button"
                                                    onClick={() => removeTank(index)}
                                                    className="text-sm text-red-600 hover:text-red-800 dark:text-red-400 dark:hover:text-red-300 flex items-center gap-1"
                                                >
                                                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                                                    </svg>
                                                    Remove
                                                </button>
                                            )}
                                        </div>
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
                                                    {tankSizes.map((size: string) => (
                                                        <option key={size} value={size}>{size}</option>
                                                    ))}
                                                </select>
                                                {formData.tank_sizes[index] === '' && (
                                                    <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">Please select a tank size</p>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                ))}
                            </div>
                            {errors.tank_size && (
                                <p className="mt-2 text-sm text-red-600">{errors.tank_size}</p>
                            )}
                            {errors.tank_type && (
                                <p className="mt-2 text-sm text-red-600">{errors.tank_type}</p>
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
                                <p className="mt-1 text-sm text-red-600">{errors.pickup_type}</p>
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
                                <p className="mt-1 text-sm text-red-600">{errors.purpose}</p>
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
                                    <p className="mt-1 text-sm text-red-600">{errors.purpose_other}</p>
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
                                <p className="mt-1 text-sm text-red-600">{errors.contact_number}</p>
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
                                            <p className="mt-1 text-sm text-red-600">{errors.location}</p>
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
                                            <p className="mt-1 text-sm text-red-600">{errors.barangay}</p>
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
                                            <p className="mt-1 text-sm text-red-600">{errors.street}</p>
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
                                            <p className="mt-1 text-sm text-red-600">{errors.house_number}</p>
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
                                            <p className="mt-1 text-sm text-red-600">{errors.landmark}</p>
                                        )}
                                        <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">Helps our delivery team find your location easily</p>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* Submit Button */}
                        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
                            <a
                                href={`/user/rentals/${rentalRequest.id}`}
                                className="w-full sm:w-auto text-center px-6 py-3 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700"
                            >
                                Cancel
                            </a>
                            <button
                                type="submit"
                                className="w-full sm:w-auto justify-center px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors flex items-center"
                            >
                                <Package className="w-4 h-4 mr-2" />
                                Update Request
                            </button>
                        </div>
                    </form>
                </div>

                {/* Success Modal */}
                {showSuccessModal && (
                    <Dialog open={showSuccessModal} onOpenChange={setShowSuccessModal}>
                        <DialogContent>
                            <DialogHeader>
                                <DialogTitle>Success</DialogTitle>
                                <DialogDescription>
                                    Your rental request has been updated successfully.
                                </DialogDescription>
                            </DialogHeader>
                            <div className="flex justify-end mt-4">
                                <button
                                    onClick={() => {
                                        setShowSuccessModal(false);
                                        router.visit(`/user/rentals/${rentalRequest.id}`);
                                    }}
                                    className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                                >
                                    OK
                                </button>
                            </div>
                        </DialogContent>
                    </Dialog>
                )}
            </div>
        </AppLayout>
    );
}
