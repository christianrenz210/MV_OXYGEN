import RiderLayout from '@/layouts/rider-layout';
import { Head, router } from '@inertiajs/react';
import { useState } from 'react';
import { Truck, MapPin, Package, CheckCircle2, Clock, Phone, X, Camera } from 'lucide-react';
import { Button } from '@/components/ui/button';
import ConfirmModal from '@/components/confirm-modal';

interface Delivery {
    id: number;
    request_type: string;
    tank_type: string;
    quantity: number;
    status: 'pending' | 'approved' | 'preparing' | 'in_transit' | 'delivered' | 'rejected' | 'completed' | 'canceled';
    tracking_number: string | null;
    address: string | null;
    delivery_address: string | null;
    delivery_lat: string | number | null;
    delivery_lng: string | number | null;
    customer_name: string | null;
    customer_phone: string | null;
    created_at: string | null;
    updated_at: string | null;
}

interface Props {
    deliveries: Delivery[];
    rider: {
        id: number;
        name: string;
        email: string;
    };
}

const statusConfig: Record<string, { label: string; className: string; icon: any }> = {
    pending: { label: 'Order Placed', className: 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300', icon: Clock },
    approved: { label: 'Confirmed', className: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300', icon: Clock },
    preparing: { label: 'Preparing', className: 'bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300', icon: Package },
    in_transit: { label: 'Out for Delivery', className: 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300', icon: Truck },
    delivered: { label: 'Delivered', className: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300', icon: CheckCircle2 },
    completed: { label: 'Completed', className: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300', icon: CheckCircle2 },
    canceled: { label: 'Cancelled', className: 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300', icon: X },
    rejected: { label: 'Declined', className: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300', icon: X },
};

export default function RiderDashboard({ deliveries, rider }: Props) {
    const [showConfirmModal, setShowConfirmModal] = useState(false);
    const [confirmConfig, setConfirmConfig] = useState({
        title: '',
        message: '',
        onConfirm: () => {},
        type: 'warning' as 'warning' | 'danger' | 'info',
    });
    const [podDelivery, setPodDelivery] = useState<Delivery | null>(null);
    const [podForm, setPodForm] = useState({
        pod_signed_by: '',
        pod_notes: '',
        pod_photo: null as File | null,
    });
    const [podPhotoUrl, setPodPhotoUrl] = useState<string | null>(null);
    const [submittingPod, setSubmittingPod] = useState(false);

    const showConfirm = (title: string, message: string, onConfirm: () => void, type: 'warning' | 'danger' | 'info' = 'warning') => {
        setConfirmConfig({ title, message, onConfirm, type });
        setShowConfirmModal(true);
    };

    const handleStart = (id: number) => {
        showConfirm(
            'Start Delivery',
            'Are you sure you want to start this delivery? The customer will be notified that it is out for delivery.',
            () => {
                router.post(`/rider/deliveries/${id}/start`);
            },
            'warning'
        );
    };

    const openPODModal = (d: Delivery) => {
        setPodDelivery(d);
        setPodForm({ pod_signed_by: '', pod_notes: '', pod_photo: null });
        setPodPhotoUrl(null);
    };

    const closePODModal = () => {
        if (submittingPod) return;
        setPodDelivery(null);
        setPodForm({ pod_signed_by: '', pod_notes: '', pod_photo: null });
        setPodPhotoUrl(null);
    };

    const handlePODPhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0] || null;
        setPodForm((f) => ({ ...f, pod_photo: file }));
        if (file) {
            setPodPhotoUrl(URL.createObjectURL(file));
        } else {
            setPodPhotoUrl(null);
        }
    };

    const handleSubmitPOD = () => {
        if (!podDelivery) return;
        if (!podForm.pod_signed_by.trim()) {
            alert('Please enter the name of the person who received the delivery.');
            return;
        }
        const formData = new FormData();
        formData.append('pod_signed_by', podForm.pod_signed_by.trim());
        if (podForm.pod_notes.trim()) formData.append('pod_notes', podForm.pod_notes.trim());
        if (podForm.pod_photo) formData.append('pod_photo', podForm.pod_photo);

        setSubmittingPod(true);
        router.post(`/rider/deliveries/${podDelivery.id}/deliver`, formData, {
            forceFormData: true,
            onSuccess: () => {
                setSubmittingPod(false);
                setPodDelivery(null);
            },
            onError: () => {
                setSubmittingPod(false);
                alert('Please fill in required fields and attach a valid photo.');
            },
        });
    };

    const activeDeliveries = deliveries.filter(
        (d) => d.status === 'approved' || d.status === 'preparing' || d.status === 'in_transit'
    );
    const deliveredCount = deliveries.filter((d) => d.status === 'delivered' || d.status === 'completed').length;

    const getStatusBadge = (status: string) => {
        const config = statusConfig[status] || { label: status, className: 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300', icon: Package };
        const Icon = config.icon;
        return (
            <span className={`inline-flex items-center gap-1 px-2 py-1 text-xs rounded-full ${config.className}`}>
                <Icon className="w-3 h-3" />
                {config.label}
            </span>
        );
    };

    return (
        <RiderLayout>
            <Head title="Rider Dashboard - MV Oxygen Trading" />

            <div className="space-y-6">
                {/* Header */}
                <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
                    <div>
                        <h1 className="text-3xl font-bold text-gray-900 dark:text-gray-100">Rider Dashboard</h1>
                        <p className="mt-2 text-gray-600 dark:text-gray-400">Welcome, {rider.name}</p>
                    </div>
                </div>

                {/* Stats Cards */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div className="bg-white dark:bg-gray-800 rounded-lg shadow p-6">
                        <div className="flex items-center justify-between">
                            <div>
                                <p className="text-sm text-gray-600 dark:text-gray-400">Assigned To Me</p>
                                <p className="text-2xl font-bold text-gray-900 dark:text-gray-100">{deliveries.length}</p>
                            </div>
                            <Package className="w-8 h-8 text-blue-600 dark:text-blue-400" />
                        </div>
                    </div>
                    <div className="bg-white dark:bg-gray-800 rounded-lg shadow p-6">
                        <div className="flex items-center justify-between">
                            <div>
                                <p className="text-sm text-gray-600 dark:text-gray-400">Active Deliveries</p>
                                <p className="text-2xl font-bold text-gray-900 dark:text-gray-100">{activeDeliveries.length}</p>
                            </div>
                            <Truck className="w-8 h-8 text-orange-600 dark:text-orange-400" />
                        </div>
                    </div>
                    <div className="bg-white dark:bg-gray-800 rounded-lg shadow p-6">
                        <div className="flex items-center justify-between">
                            <div>
                                <p className="text-sm text-gray-600 dark:text-gray-400">Delivered</p>
                                <p className="text-2xl font-bold text-gray-900 dark:text-gray-100">{deliveredCount}</p>
                            </div>
                            <CheckCircle2 className="w-8 h-8 text-green-600 dark:text-green-400" />
                        </div>
                    </div>
                </div>

                {/* Deliveries */}
                <div className="bg-white dark:bg-gray-800 rounded-lg shadow">
                    <div className="p-6 border-b border-gray-200 dark:border-gray-700 flex items-center justify-between">
                        <h2 className="text-xl font-semibold text-gray-900 dark:text-gray-100">My Deliveries</h2>
                        <span className="text-sm text-gray-500 dark:text-gray-400">{deliveries.length} order(s)</span>
                    </div>

                    {deliveries.length === 0 ? (
                        <div className="text-center py-16 text-gray-500 dark:text-gray-400">
                            <Package className="w-12 h-12 mx-auto mb-3 text-gray-300 dark:text-gray-600" />
                            <p>No deliveries assigned to you yet.</p>
                            <p className="text-sm">Orders will appear here once an admin assigns them to you.</p>
                        </div>
                    ) : (
                        <ul className="divide-y divide-gray-200 dark:divide-gray-700">
                            {deliveries.map((d) => (
                                <li key={d.id} className="p-6">
                                    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                                        <div className="space-y-2 flex-1">
                                            <div className="flex flex-wrap items-center gap-3">
                                                <h3 className="font-semibold text-gray-900 dark:text-gray-100">
                                                    {d.customer_name || 'Customer'} — {d.quantity} x {d.tank_type}
                                                </h3>
                                                {getStatusBadge(d.status)}
                                            </div>

                                            <div className="grid gap-2 text-sm text-gray-600 dark:text-gray-400 sm:grid-cols-2">
                                                <div className="flex items-center gap-2">
                                                    <span className="text-gray-400 dark:text-gray-500">{d.tracking_number ? 'Tracking' : 'Order'} #</span>
                                                    <span className="font-mono text-xs">{d.tracking_number || `RR-${d.id}`}</span>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <span className="text-gray-400 dark:text-gray-500">Type</span>
                                                    <span className="capitalize">{d.request_type}</span>
                                                </div>
                                                {d.customer_phone && (
                                                    <div className="flex items-center gap-2">
                                                        <Phone className="w-4 h-4 text-gray-400 dark:text-gray-500" />
                                                        <span>{d.customer_phone}</span>
                                                    </div>
                                                )}
                                                <div className="flex items-start gap-2">
                                                    <MapPin className="w-4 h-4 text-gray-400 dark:text-gray-500 mt-0.5 shrink-0" />
                                                    <span>{d.delivery_address || d.address || 'No address on file'}</span>
                                                </div>
                                            </div>
                                        </div>

                                        <div className="flex flex-wrap gap-2 shrink-0">
                                            {(d.status === 'approved' || d.status === 'preparing') && (
                                                <Button onClick={() => handleStart(d.id)} className="bg-orange-600 hover:bg-orange-700">
                                                    <Truck className="w-4 h-4 mr-1" /> Start Delivery
                                                </Button>
                                            )}
                                            {d.status === 'in_transit' && (
                                                <Button onClick={() => openPODModal(d)} className="bg-green-600 hover:bg-green-700">
                                                    <CheckCircle2 className="w-4 h-4 mr-1" /> Mark Delivered
                                                </Button>
                                            )}
                                            {(d.status === 'delivered' || d.status === 'completed') && (
                                                <Button variant="ghost" disabled>
                                                    <CheckCircle2 className="w-4 h-4 mr-1" /> Completed
                                                </Button>
                                            )}
                                        </div>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            </div>

            <ConfirmModal
                isOpen={showConfirmModal}
                onClose={() => setShowConfirmModal(false)}
                onConfirm={() => {
                    confirmConfig.onConfirm();
                    setShowConfirmModal(false);
                }}
                title={confirmConfig.title}
                message={confirmConfig.message}
                type={confirmConfig.type}
            />

            {/* Proof of Delivery Modal */}
            {podDelivery && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
                    <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-xl bg-white dark:bg-gray-800 p-6 shadow-2xl">
                        <div className="mb-4 flex items-start justify-between gap-3">
                            <div>
                                <h3 className="flex items-center text-xl font-bold text-gray-900 dark:text-gray-100">
                                    <Camera className="mr-2 w-5 h-5 text-green-600 dark:text-green-400" />
                                    Proof of Delivery
                                </h3>
                                <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
                                    {podDelivery.customer_name} — {podDelivery.quantity} x {podDelivery.tank_type}
                                </p>
                            </div>
                            <button
                                onClick={closePODModal}
                                className="text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <div className="space-y-4">
                            <div>
                                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                                    Received By (Name) <span className="text-red-500">*</span>
                                </label>
                                <input
                                    type="text"
                                    value={podForm.pod_signed_by}
                                    onChange={(e) => setPodForm({ ...podForm, pod_signed_by: e.target.value })}
                                    className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-green-500"
                                    placeholder="Name of the person who received the item"
                                />
                            </div>

                            <div>
                                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                                    Photo Proof <span className="text-gray-400 dark:text-gray-500">(optional)</span>
                                </label>
                                <div className="flex items-center gap-3">
                                    {podPhotoUrl ? (
                                        <img
                                            src={podPhotoUrl}
                                            alt="POD preview"
                                            className="h-20 w-20 rounded-lg object-cover border border-gray-300 dark:border-gray-600"
                                        />
                                    ) : (
                                        <div className="flex h-20 w-20 items-center justify-center rounded-lg border-2 border-dashed border-gray-300 dark:border-gray-600 text-gray-400 dark:text-gray-500">
                                            <Camera className="w-6 h-6" />
                                        </div>
                                    )}
                                    <label className="cursor-pointer">
                                        <span className="inline-block px-4 py-2 text-sm bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 rounded-lg hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors">
                                            {podPhotoUrl ? 'Change Photo' : 'Upload Photo'}
                                        </span>
                                        <input
                                            type="file"
                                            accept="image/*"
                                            className="hidden"
                                            onChange={handlePODPhotoChange}
                                        />
                                    </label>
                                </div>
                            </div>

                            <div>
                                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                                    Notes <span className="text-gray-400 dark:text-gray-500">(optional)</span>
                                </label>
                                <textarea
                                    value={podForm.pod_notes}
                                    onChange={(e) => setPodForm({ ...podForm, pod_notes: e.target.value })}
                                    className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-green-500"
                                    rows={3}
                                    placeholder="Any delivery notes..."
                                />
                            </div>

                            <div className="flex flex-col-reverse gap-3 sm:flex-row">
                                <Button onClick={closePODModal} variant="outline" className="flex-1" disabled={submittingPod}>
                                    Cancel
                                </Button>
                                <Button
                                    onClick={handleSubmitPOD}
                                    className="flex-1 bg-green-600 hover:bg-green-700"
                                    disabled={submittingPod || !podForm.pod_signed_by.trim()}
                                >
                                    <CheckCircle2 className="w-4 h-4 mr-1" />
                                    {submittingPod ? 'Submitting...' : 'Confirm Delivery'}
                                </Button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </RiderLayout>
    );
}
