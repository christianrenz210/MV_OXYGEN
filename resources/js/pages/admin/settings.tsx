import React from 'react';
import { Head } from '@inertiajs/react';
import { usePage } from '@inertiajs/react';
import AppLayout from '@/layouts/app-layout';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Database, Download, Upload, AlertCircle, User, Mail, Phone, MapPin } from 'lucide-react';
import { type BreadcrumbItem } from '@/types';
import { router } from '@inertiajs/react';
import { sanitizePhoneDigits, formatPhoneNumber, stripCountryCode } from '@/utils/phone';
import { storageUrl } from '@/utils/storage';
import { SecuritySettingsCard, type SecuritySettings } from '@/components/security-settings-card';
import { AdminSettingsTabs } from '@/components/admin-settings-tabs';

interface PageProps {
    breadcrumbs: BreadcrumbItem[];
    auth: {
        user: {
            id: number;
            name: string;
            email: string;
            role: string;
            phone?: string;
            address?: string;
            profile_image?: string;
        };
    };
    security?: SecuritySettings;
    [key: string]: any;
}

export default function AdminSettings() {
    const { props } = usePage<PageProps>();
    const { breadcrumbs, auth } = props;
    
    // Log for debugging
    
    const [isBackingUp, setIsBackingUp] = React.useState(false);
    const [isRestoring, setIsRestoring] = React.useState(false);
    const [successMessage, setSuccessMessage] = React.useState('');
    const [backupError, setBackupError] = React.useState('');
    const [restoreFile, setRestoreFile] = React.useState<File | null>(null);
    const [profileImage, setProfileImage] = React.useState<File | null>(null);
    const [isUploadingImage, setIsUploadingImage] = React.useState(false);
    const [formData, setFormData] = React.useState({
        name: auth.user.name || '',
        email: auth.user.email || '',
        phone: formatPhoneNumber(auth.user.phone || ''),
        address: auth.user.address || '',
    });

    // The whole database as a .sql file (AdminController::backup). Fetched rather
    // than linked, so the button can say when it is ready or why it failed.
    const handleBackup = async () => {
        setIsBackingUp(true);
        setBackupError('');
        try {
            const response = await fetch('/admin/backup', { credentials: 'same-origin', headers: { Accept: 'application/sql' } });
            const type = response.headers.get('Content-Type') ?? '';
            if (!response.ok || !type.includes('application/sql')) {
                throw new Error(response.ok ? 'The server did not send a backup file.' : `The server answered ${response.status}.`);
            }
            const filename =
                /filename="([^"]+)"/.exec(response.headers.get('Content-Disposition') ?? '')?.[1] ??
                `mv-oxygen-backup_${new Date().toISOString().slice(0, 10)}.sql`;
            const url = URL.createObjectURL(await response.blob());
            const link = document.createElement('a');
            link.href = url;
            link.download = filename;
            document.body.appendChild(link);
            link.click();
            link.remove();
            URL.revokeObjectURL(url);

            const tables = response.headers.get('X-Backup-Tables');
            const rows = response.headers.get('X-Backup-Rows');
            setSuccessMessage(`Backup downloaded: ${filename}${tables ? ` (${tables} tables, ${rows} rows)` : ''}.`);
            setTimeout(() => setSuccessMessage(''), 6000);
        } catch (error) {
            setBackupError(`Could not create the backup. ${error instanceof Error ? error.message : ''} Please try again.`);
        } finally {
            setIsBackingUp(false);
        }
    };

    const handleProfileUpdate = (e: React.FormEvent) => {
        e.preventDefault();
        const submissionData = {
            ...formData,
            phone: formatPhoneNumber(formData.phone),
        };

        router.post('/admin/settings/profile', submissionData, {
            onSuccess: () => {
            },
        });
    };

    const handleProfileImageUpload = (e: React.FormEvent) => {
        e.preventDefault();
        if (!profileImage) {
            return;
        }

        setIsUploadingImage(true);
        const formData = new FormData();
        formData.append('profile_image', profileImage);

        router.post('/admin/settings/profile-image', formData, {
            onSuccess: () => {
                setSuccessMessage('Profile image updated successfully!');
                setTimeout(() => setSuccessMessage(''), 3000);
                setProfileImage(null);
                router.reload();
            },
            onError: (errors) => {
                console.error('Profile image upload failed:', errors);
            },
            onFinish: () => setIsUploadingImage(false),
        });
    };

    // Restore, in pieces. Vercel refuses a request body over 4.5 MB (413
    // FUNCTION_PAYLOAD_TOO_LARGE), so the file is sent chunk by chunk to
    // /admin/restore/chunk, then run whole by /admin/restore/commit. The
    // server takes a safety backup of the current database before anything
    // is touched, downloadable after (handleSafetyDownload).
    const [uploadProgress, setUploadProgress] = React.useState(0);
    const [restorePhase, setRestorePhase] = React.useState<'idle' | 'uploading' | 'restoring'>('idle');
    const [restoreError, setRestoreError] = React.useState('');
    const [safetyUrl, setSafetyUrl] = React.useState('');

    const postJson = async (url: string, body: unknown) => {
        const response = await fetch(url, {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
                'Content-Type': 'application/json',
                'X-CSRF-TOKEN': (document.querySelector('meta[name="csrf-token"]') as HTMLMetaElement)?.content ?? '',
            },
            body: JSON.stringify(body),
        });
        const json = await response.json().catch(() => ({}));
        if (!response.ok) {
            throw new Error(json.message ?? `The server answered ${response.status}.`);
        }
        return json;
    };

    const handleRestore = async (e: React.FormEvent) => {
        e.preventDefault();
        const file = restoreFile;
        if (!file) {
            return;
        }

        setIsRestoring(true);
        setRestoreError('');
        setSafetyUrl('');
        setUploadProgress(0);
        setRestorePhase('uploading');
        try {
            const { token, chunk_size, safety } = await postJson('/admin/restore/start', {});
            const size = typeof chunk_size === 'number' && chunk_size > 0 ? chunk_size : 2_000_000;
            const total = Math.max(1, Math.ceil(file.size / size));

            for (let index = 0; index < total; index++) {
                const text = await new Promise<string>((resolve, reject) => {
                    const reader = new FileReader();
                    reader.onload = () => resolve(String(reader.result).slice(String(reader.result).indexOf(',') + 1));
                    reader.onerror = () => reject(new Error('The file could not be read.'));
                    reader.readAsDataURL(file.slice(index * size, Math.min((index + 1) * size, file.size)));
                });
                await postJson('/admin/restore/chunk', { token, index, total, data: text });
                setUploadProgress(Math.round(((index + 1) / total) * 100));
            }

            setRestorePhase('restoring');
            const result = await postJson('/admin/restore/commit', { token });
            setSafetyUrl(result.safety_url ?? '');
            setSuccessMessage(
                `Database restored successfully! (${result.tables ?? safety?.tables ?? '?'} tables, ${result.rows ?? safety?.rows ?? '?'} rows) The data from before the restore is available below, in case something looks wrong.`,
            );
            setTimeout(() => setSuccessMessage(''), 10000);
            setRestoreFile(null);
            setTimeout(() => router.reload(), 1500);
        } catch (error) {
            setRestoreError(`Restore failed. ${error instanceof Error ? error.message : ''} Nothing was changed if the file had not run yet. Please try again.`);
        } finally {
            setIsRestoring(false);
            setRestorePhase('idle');
        }
    };

    const handleSafetyDownload = () => {
        if (!safetyUrl) {
            return;
        }
        const link = document.createElement('a');
        link.href = safetyUrl;
        link.download = 'safety-backup-before-restore.sql.gz';
        document.body.appendChild(link);
        link.click();
        link.remove();
    };

    const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const { name, value } = e.target;

        if (name === 'phone') {
            const digits = sanitizePhoneDigits(value);
            setFormData(prev => ({
                ...prev,
                phone: formatPhoneNumber(digits),
            }));
            return;
        }

        setFormData(prev => ({
            ...prev,
            [name]: value
        }));
    };

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title="Admin Settings" />

            <div className="w-full space-y-6 p-4 sm:p-6">
                {/* Success Message */}
                {successMessage && (
                    <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 text-green-800 dark:text-green-300 px-4 py-3 rounded-lg">
                        {successMessage}
                    </div>
                )}

                {/* Header */}
                <div className="animate-fadeInUp">
                    <h1 className="text-3xl font-bold text-gray-800 dark:text-gray-100">Admin Settings</h1>
                    <p className="text-gray-600 dark:text-gray-400">Manage system settings and data</p>
                </div>

                <AdminSettingsTabs active="general" />

                {/* Profile Information */}
                <Card className="animate-fadeInUp" style={{ animationDelay: '0.1s' }}>
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2">
                            <User className="w-5 h-5" />
                            Profile Information
                        </CardTitle>
                    </CardHeader>
                    <CardContent>
                        <form onSubmit={handleProfileUpdate} className="space-y-4">
                            <div className="flex items-center gap-4">
                                <div className="relative">
                                    {auth.user.profile_image ? (
                                        <img
                                            src={storageUrl(auth.user.profile_image)}
                                            alt="Profile"
                                            className="w-24 h-24 rounded-full object-cover border-2 border-gray-200 dark:border-gray-700"
                                            onError={(e) => {
                                                e.currentTarget.style.display = 'none';
                                                e.currentTarget.nextElementSibling?.classList.remove('hidden');
                                            }}
                                        />
                                    ) : null}
                                    <div className={`w-24 h-24 rounded-full bg-gray-200 dark:bg-gray-700 flex items-center justify-center border-2 border-gray-200 dark:border-gray-700 ${auth.user.profile_image ? 'hidden' : ''}`}>
                                        <User className="w-12 h-12 text-gray-400 dark:text-gray-500" />
                                    </div>
                                </div>
                                <div>
                                    <p className="text-sm text-gray-600 dark:text-gray-400">Admin Profile</p>
                                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">Manage your admin account information</p>
                                    <div className="mt-3 flex gap-2">
                                        <input
                                            type="file"
                                            id="profile_image"
                                            accept="image/*"
                                            onChange={(e) => {
                                                const file = e.target.files?.[0];
                                                if (file) {
                                                    setProfileImage(file);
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
                                        {profileImage && (
                                            <Button
                                                type="button"
                                                size="sm"
                                                onClick={handleProfileImageUpload}
                                                disabled={isUploadingImage}
                                                className="text-xs"
                                            >
                                                {isUploadingImage ? 'Uploading...' : 'Upload'}
                                            </Button>
                                        )}
                                    </div>
                                    {profileImage && (
                                        <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">Selected: {profileImage.name}</p>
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
                                    <Label htmlFor="phone">Contact Number</Label>
                                    <div className="mt-1 flex items-center gap-2">
                                        <span className="text-sm font-medium text-gray-600 dark:text-gray-400">+63</span>
                                        <Input
                                            id="phone"
                                            name="phone"
                                            type="tel"
                                            inputMode="numeric"
                                            maxLength={11}
                                            value={stripCountryCode(formData.phone)}
                                            onChange={handleInputChange}
                                            placeholder="9XXXXXXXXX"
                                        />
                                    </div>
                                </div>
                                <div>
                                    <Label htmlFor="address">Address</Label>
                                    <Input
                                        id="address"
                                        name="address"
                                        type="text"
                                        value={formData.address}
                                        onChange={handleInputChange}
                                        className="mt-1"
                                    />
                                </div>
                            </div>
                            <div className="flex justify-end pt-4">
                                <Button type="submit">Update Profile</Button>
                            </div>
                        </form>
                    </CardContent>
                </Card>

                {props.security && <SecuritySettingsCard security={props.security} />}


                {/* Backup Section */}
                <Card className="animate-fadeInUp" style={{ animationDelay: '0.2s' }}>
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2">
                            <Database className="w-5 h-5" />
                            Database Backup
                        </CardTitle>
                        <CardDescription>
                            Download the whole database as a .sql file
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <div className="flex items-start gap-3 p-4 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg">
                            <AlertCircle className="w-5 h-5 text-blue-600 dark:text-blue-400 mt-0.5" />
                            <div className="text-sm text-blue-800 dark:text-blue-300">
                                <p className="font-semibold">Backup Information</p>
                                <p className="mt-1">
                                    Every table in the database (customers, rentals, refills, payments, inventory, purchase orders, suppliers, sales, reports data, staff,
                                    users, settings and logs) with all its rows, as one .sql file. Only the cache and open login sessions are left out. Download one
                                    regularly and keep it somewhere safe.
                                </p>
                            </div>
                        </div>

                        <div className="flex gap-3">
                            <Button
                                onClick={handleBackup}
                                disabled={isBackingUp}
                                className="flex items-center gap-2"
                            >
                                <Download className="w-4 h-4" />
                                {isBackingUp ? 'Creating Backup...' : 'Download Backup (.sql)'}
                            </Button>
                        </div>
                        {backupError && <p className="text-sm text-red-600 dark:text-red-400">{backupError}</p>}
                    </CardContent>
                </Card>

                {/* Additional Admin Settings */}
                <Card className="animate-fadeInUp" style={{ animationDelay: '0.3s' }}>
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2">
                            <Upload className="w-5 h-5" />
                            Restore Backup
                        </CardTitle>
                        <CardDescription>
                            Restore database from a backup file
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <div className="flex items-start gap-3 p-4 bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800 rounded-lg">
                            <AlertCircle className="w-5 h-5 text-yellow-600 dark:text-yellow-400 mt-0.5" />
                            <div className="text-sm text-yellow-800 dark:text-yellow-300">
                                <p className="font-semibold">Warning</p>
                                <p className="mt-1">Restoring from a backup will replace all current data. This action cannot be undone.</p>
                            </div>
                        </div>

                        <form onSubmit={handleRestore} className="space-y-4">
                            <div>
                                <Label htmlFor="backup_file">Upload Backup File (.sql)</Label>
                                <Input
                                    id="backup_file"
                                    type="file"
                                    accept=".sql"
                                    onChange={(e) => {
                                        const file = e.target.files?.[0];
                                        if (file) {
                                            setRestoreFile(file);
                                        }
                                    }}
                                    className="mt-1"
                                />
                                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">Select a .sql backup file to restore the database.</p>
                            </div>

                            <div className="flex gap-3">
                                <Button
                                    type="submit"
                                    disabled={isRestoring || !restoreFile}
                                    variant="outline"
                                    className="flex items-center gap-2"
                                >
                                    <Upload className="w-4 h-4" />
                                    {isRestoring
                                        ? restorePhase === 'restoring'
                                            ? 'Restoring database...'
                                            : `Uploading ${uploadProgress}%...`
                                        : 'Restore Backup'}
                                </Button>
                            </div>

                            {isRestoring && (
                                <div className="w-full h-2 bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden">
                                    <div
                                        className="h-full bg-blue-600 transition-all"
                                        style={{ width: restorePhase === 'restoring' ? '100%' : `${uploadProgress}%` }}
                                    />
                                </div>
                            )}
                            {isRestoring && restorePhase === 'uploading' && (
                                <p className="text-xs text-gray-500 dark:text-gray-400">
                                    Uploading the backup in pieces ({uploadProgress}%) — the server refuses files sent all at once.
                                </p>
                            )}

                            {restoreError && <p className="text-sm text-red-600 dark:text-red-400">{restoreError}</p>}

                            {safetyUrl && (
                                <div className="flex items-start gap-3 p-4 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-lg">
                                    <Download className="w-5 h-5 text-green-600 dark:text-green-400 mt-0.5" />
                                    <div className="text-sm text-green-800 dark:text-green-300">
                                        <p className="font-semibold">Safety backup available</p>
                                        <p className="mt-1">
                                            The database as it was just before the restore, kept for 6 hours. Download it if anything looks wrong and
                                            restore it back.
                                        </p>
                                        <Button type="button" size="sm" variant="outline" onClick={handleSafetyDownload} className="mt-2">
                                            <Download className="w-3 h-3 mr-1" />
                                            Download safety backup (.sql.gz)
                                        </Button>
                                    </div>
                                </div>
                            )}
                        </form>
                    </CardContent>
                </Card>

            </div>
        </AppLayout>
    );
}
