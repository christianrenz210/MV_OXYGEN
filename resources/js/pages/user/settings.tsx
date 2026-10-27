import React from 'react';
import { Head } from '@inertiajs/react';
import { usePage } from '@inertiajs/react';
import AppLayout from '@/layouts/app-layout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { User, Mail, Phone, MapPin, Shield } from 'lucide-react';
import { type BreadcrumbItem } from '@/types';
import { router } from '@inertiajs/react';
import { useAppearance } from '@/hooks/use-appearance';
import { sanitizePhoneDigits, formatPhoneNumber, stripCountryCode } from '@/utils/phone';
import { storageUrl } from '@/utils/storage';
import { SecuritySettingsCard, type SecuritySettings } from '@/components/security-settings-card';
import { nameOnly } from '@/lib/utils';
import { addressPartError } from '@/lib/address';

interface UserProfile {
    id: number;
    name: string;
    email: string;
    role: string;
    /** The account's number. "contact_number" below is only the form field's name. */
    phone?: string | null;
    contact_number?: string;
    address?: string;
    profile_image?: string;
    email_verified_at?: string;
    created_at: string;
    updated_at: string;
}

interface PageProps {
    user: UserProfile;
    address?: { barangay: string | null; street: string | null; house_no: string | null };
    barangays?: string[];
    streetSuggestions?: Record<string, string[]>;
    breadcrumbs: BreadcrumbItem[];
    auth: {
        user: {
            id: number;
            name: string;
            email: string;
            role: string;
        };
    };
    security: SecuritySettings;
    [key: string]: any; // Add index signature for Inertia
}

export default function UserSettings() {
    const { props } = usePage<PageProps>();
    const { user, breadcrumbs, auth, security, address, barangays = [], streetSuggestions = {} } = props;
    const { appearance, updateAppearance } = useAppearance();

    // Get flash messages from Inertia
    const flash = usePage().props.flash as any;
    const [addressErrors, setAddressErrors] = React.useState<{ street: string; house_no: string }>({ street: '', house_no: '' });
    const [successMessage, setSuccessMessage] = React.useState(flash?.success || '');
    
    // Clear success message after 3 seconds
    React.useEffect(() => {
        if (successMessage) {
            const timer = setTimeout(() => {
                setSuccessMessage('');
            }, 3000);
            return () => clearTimeout(timer);
        }
    }, [successMessage]);

    const [formData, setFormData] = React.useState({
        name: user.name || '',
        email: user.email || '',
        // users has no contact_number column; the number lives on phone, so
        // reading contact_number left the field blank on every visit.
        contact_number: user.phone || user.contact_number || '',
        barangay: address?.barangay || '',
        street: address?.street || '',
        house_no: address?.house_no || '',
        profile_image: null as File | null,
    });
    const [isUploadingImage, setIsUploadingImage] = React.useState(false);

    const handleProfileUpdate = (e: React.FormEvent) => {
        e.preventDefault();

        // The address parts are checked here first, as the server does.
        const street = addressPartError(formData.street, 'street');
        const house = addressPartError(formData.house_no, 'house');
        setAddressErrors({ street, house_no: house });
        if (street || house) return;

        const data = new FormData();
        data.append('name', formData.name);
        data.append('contact_number', formData.contact_number);
        data.append('barangay', formData.barangay);
        data.append('street', formData.street);
        data.append('house_no', formData.house_no);
        if (formData.profile_image) {
            data.append('profile_image', formData.profile_image);
        }

        router.post('/user/settings/profile', data, {
            onSuccess: () => {
                // Show success message (handled by flash session)
                router.reload();
            },
            onError: (errors) => {
                setAddressErrors({ street: errors.street ?? '', house_no: errors.house_no ?? '' });
            }
        });
    };

    const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const { name, value } = e.target;
        setFormData(prev => ({
            ...prev,
            [name]: name === 'name' ? nameOnly(value) : value
        }));
    };

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title="Settings" />

            <div className="w-full space-y-6 p-4 sm:p-6">
                {/* Success Message */}
                {successMessage && (
                    <div className="bg-green-50 border border-green-200 text-green-800 px-4 py-3 rounded-lg dark:bg-green-900/20 dark:border-green-800 dark:text-green-300">
                        {successMessage}
                    </div>
                )}

                {/* Header */}
                <div>
                    <h1 className="text-3xl font-bold text-gray-800 dark:text-gray-100">Settings</h1>
                    <p className="text-gray-600 dark:text-gray-400">Manage your account settings and preferences</p>
                </div>

                {/* Profile Information */}
                <Card>
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2">
                            <User className="w-5 h-5" />
                            Profile Information
                        </CardTitle>
                    </CardHeader>
                    <CardContent>
                        <form onSubmit={handleProfileUpdate} className="space-y-4">
                            {/* Profile Image Upload */}
                            <div className="flex items-center gap-4">
                                <div className="relative">
                                    {user.profile_image ? (
                                        <img
                                            src={storageUrl(user.profile_image)}
                                            alt="Profile"
                                            className="w-24 h-24 rounded-full object-cover border-2 border-gray-200 dark:border-gray-700"
                                            onError={(e) => {
                                                e.currentTarget.style.display = 'none';
                                                e.currentTarget.nextElementSibling?.classList.remove('hidden');
                                            }}
                                        />
                                    ) : null}
                                    <div className={`w-24 h-24 rounded-full bg-gray-200 dark:bg-gray-700 flex items-center justify-center border-2 border-gray-200 dark:border-gray-700 ${user.profile_image ? 'hidden' : ''}`}>
                                        <User className="w-12 h-12 text-gray-400 dark:text-gray-500" />
                                    </div>
                                </div>
                                <div>
                                    <p className="text-sm text-gray-600 dark:text-gray-400">User Profile</p>
                                    <p className="text-xs text-gray-500 mt-1 dark:text-gray-400">Manage your profile information</p>
                                    <div className="mt-3 flex gap-2">
                                        <input
                                            type="file"
                                            id="profile_image"
                                            accept="image/*"
                                            onChange={(e) => {
                                                const file = e.target.files?.[0];
                                                if (file) {
                                                    setFormData({ ...formData, profile_image: file });
                                                }
                                            }}
                                            className="hidden"
                                        />
                                        <label
                                            htmlFor="profile_image"
                                            className="px-3 py-1 text-xs bg-blue-600 text-white rounded-lg hover:bg-blue-700 cursor-pointer"
                                        >
                                            Choose Image
                                        </label>
                                        {formData.profile_image && (
                                            <Button
                                                type="button"
                                                size="sm"
                                                onClick={(e) => {
                                                    e.preventDefault();
                                                    handleProfileUpdate(e);
                                                }}
                                                disabled={isUploadingImage}
                                                className="text-xs"
                                            >
                                                {isUploadingImage ? 'Uploading...' : 'Upload'}
                                            </Button>
                                        )}
                                    </div>
                                    {formData.profile_image && (
                                        <p className="text-xs text-gray-500 mt-1 dark:text-gray-400">Selected: {formData.profile_image.name}</p>
                                    )}
                                </div>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                    <Label htmlFor="name">Full Name</Label>
                                    <Input
                                        id="name"
                                        name="name"
                                        type="text"
                                        value={formData.name}
                                        onChange={handleInputChange}
                                        className="mt-1"
                                    />
                                </div>
                                <div>
                                    <Label htmlFor="email">Email Address</Label>
                                    <Input
                                        id="email"
                                        name="email"
                                        type="email"
                                        value={formData.email}
                                        onChange={handleInputChange}
                                        className="mt-1"
                                        disabled
                                    />
                                    <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Your email cannot be changed: it is how you sign in and where your codes are sent.</p>
                                </div>
                                <div>
                                    <Label htmlFor="contact_number">Contact Number</Label>
                                    <div className="mt-1 flex items-center gap-2">
                                        <span className="text-gray-600 text-sm font-medium dark:text-gray-400">+63</span>
                                        <Input
                                            id="contact_number"
                                            name="contact_number"
                                            type="tel"
                                            inputMode="numeric"
                                            maxLength={10}
                                            value={stripCountryCode(formData.contact_number)}
                                            onChange={(e) => setFormData(prev => ({ ...prev, contact_number: formatPhoneNumber(sanitizePhoneDigits(e.target.value)) }))}
                                            placeholder="9XXXXXXXXX"
                                        />
                                    </div>
                                </div>
                                {/* The default delivery address, by its parts, as at sign-up. */}
                                <div className="md:col-span-2 rounded-lg border border-gray-200 p-3 dark:border-gray-700">
                                    <p className="text-sm font-medium">Delivery Address</p>
                                    <p className="mb-2 text-xs text-gray-500 dark:text-gray-400">Your default address in General Tinio, Nueva Ecija, used for "Use Saved Address" when you order.</p>
                                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                        <div>
                                            <Label htmlFor="barangay">Barangay</Label>
                                            <select
                                                id="barangay"
                                                value={formData.barangay}
                                                onChange={(e) => setFormData((prev) => ({ ...prev, barangay: e.target.value }))}
                                                className="mt-1 h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm dark:bg-gray-900"
                                            >
                                                <option value="">Select barangay</option>
                                                {barangays.map((b) => (
                                                    <option key={b} value={b}>{b}</option>
                                                ))}
                                            </select>
                                        </div>
                                        <div>
                                            <Label htmlFor="street">Street</Label>
                                            <Input
                                                id="street"
                                                list="settings-street-suggestions"
                                                value={formData.street}
                                                disabled={!formData.barangay}
                                                onChange={(e) => setFormData((prev) => ({ ...prev, street: e.target.value }))}
                                                placeholder={formData.barangay ? 'e.g., Rizal Street' : 'Choose your barangay first'}
                                                className="mt-1"
                                                aria-invalid={!!addressErrors.street}
                                            />
                                            {addressErrors.street && <p className="mt-1 text-sm text-red-600 dark:text-red-400">{addressErrors.street}</p>}
                                            <datalist id="settings-street-suggestions">
                                                {(streetSuggestions[formData.barangay] ?? []).map((st) => (
                                                    <option key={st} value={st} />
                                                ))}
                                            </datalist>
                                        </div>
                                        <div>
                                            <Label htmlFor="house_no">House No. / Block / Lot</Label>
                                            <Input
                                                id="house_no"
                                                value={formData.house_no}
                                                onChange={(e) => setFormData((prev) => ({ ...prev, house_no: e.target.value }))}
                                                placeholder="e.g., Block 1 Lot 23"
                                                className="mt-1"
                                                aria-invalid={!!addressErrors.house_no}
                                            />
                                            {addressErrors.house_no && <p className="mt-1 text-sm text-red-600 dark:text-red-400">{addressErrors.house_no}</p>}
                                        </div>
                                    </div>
                                </div>
                            </div>
                            <div className="flex justify-end pt-4">
                                <Button type="submit">Update Profile</Button>
                            </div>
                        </form>
                    </CardContent>
                </Card>

                {security && <SecuritySettingsCard security={security} />}
            </div>
        </AppLayout>
    );
}
