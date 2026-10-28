import AppLayout from '@/layouts/app-layout';
import { type BreadcrumbItem } from '@/types';
import { Head, router } from '@inertiajs/react';
import { Package, Calendar, Eye, PlusCircle, Clock, CheckCircle, AlertCircle, History, MapPin, ClipboardList, XCircle, RefreshCw } from 'lucide-react';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { useLiveRefresh } from '@/hooks/use-live-refresh';
import { activeRentalLabel, REFILL_LOCKED_MESSAGE, type DeliveryStatus } from '@/lib/rental-status';

interface RentalRequest {
    id: number;
    tank_type: string;
    tank_size?: string;
    assigned_tank_id?: string;
    quantity?: number;
    start_date?: string;
    end_date?: string;
    purpose: string;
    contact_number: string;
    address?: string;
    status: 'pending' | 'approved' | 'preparing' | 'in_transit' | 'delivered' | 'rejected' | 'completed' | 'canceled';
    // The rental (active from approval) and where its tank is, kept apart.
    rental_status: 'pending' | 'active' | 'ended' | 'rejected' | 'canceled';
    delivery_status: DeliveryStatus | null;
    // Set on a refill or extra-rental order for a tank the customer already has.
    source_rental_id?: number | null;
    admin_notes?: string;
    rejected_reason?: string;
    payment_review?: 'awaiting' | 'confirmed' | 'rejected' | null;
    created_at: string;
    delivery_address?: string;
    fulfillment_method?: 'delivery' | 'pickup' | null;
    pickup_address?: string;
    rental?: {
        id: number;
        tank_id: string;
        pickup_date?: string;
        return_date?: string;
        status: string;
    };
}

interface Props {
    breadcrumbs?: BreadcrumbItem[];
    rentalRequests: RentalRequest[];
}

export default function UserRentalIndex({ breadcrumbs = [{ title: 'Dashboard', href: '/user/dashboard' }], rentalRequests }: Props) {
    // Approved, out for delivery, delivered: each change shows without a refresh.
    useLiveRefresh(['rentalRequests']);
    const getStatusBadge = (status: string) => {
        const badges = {
            pending: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300',
            approved: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300',
            preparing: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-300',
            in_transit: 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300',
            delivered: 'bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300',
            completed: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300',
            rejected: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
            canceled: 'bg-gray-100 text-gray-800 dark:bg-gray-900/40 dark:text-gray-300'
        };
        return badges[status as keyof typeof badges] || 'bg-gray-100 text-gray-800 dark:bg-gray-900/40 dark:text-gray-300';
    };

    const getStatusIcon = (status: string) => {
        const icons = {
            pending: Clock,
            approved: CheckCircle,
            preparing: ClipboardList,
            in_transit: Package,
            delivered: CheckCircle,
            completed: History,
            rejected: AlertCircle,
            canceled: XCircle
        };
        return icons[status as keyof typeof icons] || Package;
    };

    const getStatusLabel = (status: string) => {
        const labels: Record<string, string> = {
            pending: 'Rental Request Placed',
            approved: 'Confirmed',
            preparing: 'Preparing',
            in_transit: 'Out for Delivery',
            delivered: 'Delivered',
            completed: 'Completed',
            rejected: 'Declined',
            canceled: 'Cancelled',
        };
        return labels[status] || status;
    };

    const handleCreateNew = () => {
        router.visit('/user/rentals/create');
    };

    // A rental stays here from approval until it is returned (completed), then
    // moves to History. A refill order is completed once delivered.
    const activeRequests = rentalRequests.filter((r) => r.status !== 'completed');

    const breadcrumbsWithIndex: BreadcrumbItem[] = [
        ...breadcrumbs,
        { title: 'My Rentals', href: '/user/rentals' }
    ];

    return (
        <AppLayout>
            <Head title="My Rentals" />
            <div className="min-h-screen bg-gray-50 dark:bg-gray-900 p-4 sm:p-6 w-full">
                {/* Breadcrumbs */}
                <div className="flex items-center space-x-2 text-sm text-muted-foreground mb-6">
                    <Breadcrumbs breadcrumbs={breadcrumbsWithIndex} />
                </div>

                {/* Header */}
                <div className="mb-8">
                    <h1 className="text-3xl font-bold text-gray-800 dark:text-gray-100 mb-2">My Rentals</h1>
                    <p className="text-gray-600 dark:text-gray-400">View and manage your rental requests</p>
                </div>

                {/* Stats Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 mb-8">
                    <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6 border-l-4 border-yellow-500">
                        <div className="flex items-center justify-between">
                            <div>
                                <p className="text-gray-500 dark:text-gray-400 text-sm">Pending</p>
                                <p className="text-2xl font-bold text-gray-800 dark:text-gray-100">
                                    {rentalRequests.filter(r => r.status === 'pending').length}
                                </p>
                            </div>
                            <div className="w-12 h-12 bg-yellow-100 dark:bg-yellow-900/40 rounded-full flex items-center justify-center">
                                <Clock className="w-6 h-6 text-yellow-600 dark:text-yellow-300" />
                            </div>
                        </div>
                    </div>

                    <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6 border-l-4 border-green-500">
                        <div className="flex items-center justify-between">
                            <div>
                                <p className="text-gray-500 dark:text-gray-400 text-sm">Approved</p>
                                <p className="text-2xl font-bold text-gray-800 dark:text-gray-100">
                                    {rentalRequests.filter(r => r.status === 'approved').length}
                                </p>
                            </div>
                            <div className="w-12 h-12 bg-green-100 dark:bg-green-900/40 rounded-full flex items-center justify-center">
                                <CheckCircle className="w-6 h-6 text-green-600 dark:text-green-300" />
                            </div>
                        </div>
                    </div>

                    <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6 border-l-4 border-orange-500">
                        <div className="flex items-center justify-between">
                            <div>
                                <p className="text-gray-500 dark:text-gray-400 text-sm">In Transit</p>
                                <p className="text-2xl font-bold text-gray-800 dark:text-gray-100">
                                    {rentalRequests.filter(r => r.status === 'in_transit').length}
                                </p>
                            </div>
                            <div className="w-12 h-12 bg-orange-100 dark:bg-orange-900/40 rounded-full flex items-center justify-center">
                                <Package className="w-6 h-6 text-orange-600 dark:text-orange-300" />
                            </div>
                        </div>
                    </div>

                    <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6 border-l-4 border-purple-500">
                        <div className="flex items-center justify-between">
                            <div>
                                <p className="text-gray-500 dark:text-gray-400 text-sm">Delivered</p>
                                <p className="text-2xl font-bold text-gray-800 dark:text-gray-100">
                                    {rentalRequests.filter(r => r.status === 'delivered').length}
                                </p>
                            </div>
                            <div className="w-12 h-12 bg-purple-100 dark:bg-purple-900/40 rounded-full flex items-center justify-center">
                                <CheckCircle className="w-6 h-6 text-purple-600 dark:text-purple-300" />
                            </div>
                        </div>
                    </div>

                    <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6 border-l-4 border-red-500">
                        <div className="flex items-center justify-between">
                            <div>
                                <p className="text-gray-500 dark:text-gray-400 text-sm">Declined</p>
                                <p className="text-2xl font-bold text-gray-800 dark:text-gray-100">
                                    {rentalRequests.filter(r => r.status === 'rejected').length}
                                </p>
                            </div>
                            <div className="w-12 h-12 bg-red-100 dark:bg-red-900/40 rounded-full flex items-center justify-center">
                                <AlertCircle className="w-6 h-6 text-red-600 dark:text-red-300" />
                            </div>
                        </div>
                    </div>
                </div>

                {/* Rental Requests Table */}
                <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
                    <h2 className="text-xl font-bold text-gray-800 dark:text-gray-100 mb-4">Active Rental Requests</h2>

                    <div className="overflow-x-auto">
                        {activeRequests.length > 0 && (
                        <table className="min-w-max w-full text-sm">
                            <thead>
                                <tr className="border-b border-gray-200 dark:border-gray-700">
                                    <th className="text-left py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Tank Type</th>
                                    <th className="text-left py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Tank ID</th>
                                    <th className="text-left py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Type</th>
                                    <th className="text-left py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Purpose</th>
                                    <th className="text-left py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Status</th>
                                    <th className="text-left py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Date</th>
                                    <th className="text-left py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {activeRequests.map((request) => {
                                    const StatusIcon = getStatusIcon(request.status);
                                    const isTrackable = ['approved', 'preparing', 'in_transit', 'delivered'].includes(request.status);
                                    // Saved with the request since Section L; older rows only had the address.
                                    const isPickup = (request.fulfillment_method ?? (request.address === 'Pickup at Store' ? 'pickup' : 'delivery')) === 'pickup';
                                    const pickupType = isPickup ? 'Store Pickup' : 'Delivery';
                                    // An approved rental is active at once; refill waits for the tank.
                                    const activeRental = !request.source_rental_id && request.rental_status === 'active';
                                    const canRefill = activeRental && request.delivery_status === 'delivered' && !!request.rental && !request.rental.return_date;
                                    return (
                                        <tr key={request.id} className="border-b border-gray-100 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700">
                                            <td className="py-3 px-4 text-gray-800 dark:text-gray-100">
                                                <div>{request.tank_type}</div>
                                                {request.tank_size && (
                                                    <div className="text-xs text-gray-500 dark:text-gray-400">{request.tank_size}</div>
                                                )}
                                            </td>
                                            <td className="py-3 px-4">
                                                {request.assigned_tank_id ? (
                                                    <span className="text-blue-600 dark:text-blue-400 font-medium">{request.assigned_tank_id}</span>
                                                ) : (
                                                    <span className="text-gray-400 dark:text-gray-500">Pending Assignment</span>
                                                )}
                                            </td>
                                            <td className="py-3 px-4">
                                                <span className="px-2 py-1 text-xs bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300 rounded-full">
                                                    {pickupType}
                                                </span>
                                            </td>
                                            <td className="py-3 px-4 text-gray-800 dark:text-gray-100 max-w-xs truncate" title={request.purpose}>
                                                {request.purpose}
                                            </td>
                                            <td className="py-3 px-4">
                                                <span className={`px-2 py-1 text-xs rounded-full whitespace-nowrap ${getStatusBadge(request.status)}`}>
                                                    {activeRental ? activeRentalLabel(request.delivery_status, isPickup) : getStatusLabel(request.status)}
                                                </span>
                                                {request.payment_review === 'rejected' && (
                                                    <span className="mt-1 block w-fit rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-800 dark:bg-red-900/40 dark:text-red-300">
                                                        Payment rejected
                                                    </span>
                                                )}
                                            </td>
                                            <td className="py-3 px-4 text-gray-600 dark:text-gray-400">
                                                {new Date(request.created_at).toLocaleDateString()}
                                            </td>
                                            <td className="py-3 px-4">
                                                <div className="flex flex-wrap gap-3">
                                                    <a
                                                        href={`/user/rentals/${request.id}`}
                                                        className="text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300 flex items-center"
                                                        title="View Details"
                                                    >
                                                        <Eye className="w-4 h-4 mr-1" />
                                                        View
                                                    </a>
                                                    {isTrackable && (
                                                        <a
                                                            href={`/user/rentals/${request.id}/track`}
                                                            className="text-green-600 hover:text-green-800 dark:text-green-400 dark:hover:text-green-300 flex items-center"
                                                            title="Track Delivery"
                                                        >
                                                            <MapPin className="w-4 h-4 mr-1" />
                                                            Track
                                                        </a>
                                                    )}
                                                    {canRefill && (
                                                        <a
                                                            href={`/user/refills?rental=${request.rental!.id}`}
                                                            className="text-indigo-600 hover:text-indigo-800 dark:text-indigo-400 dark:hover:text-indigo-300 flex items-center"
                                                        >
                                                            <RefreshCw className="w-4 h-4 mr-1" />
                                                            Refill
                                                        </a>
                                                    )}
                                                </div>
                                                {activeRental && !canRefill && (
                                                    <div className="mt-1.5 max-w-[14rem]">
                                                        <button
                                                            type="button"
                                                            disabled
                                                            aria-describedby={`refill-locked-${request.id}`}
                                                            className="flex cursor-not-allowed items-center text-gray-400 dark:text-gray-500"
                                                        >
                                                            <RefreshCw className="w-4 h-4 mr-1" />
                                                            Refill
                                                        </button>
                                                        <p id={`refill-locked-${request.id}`} className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                                                            {REFILL_LOCKED_MESSAGE}
                                                        </p>
                                                    </div>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                        )}

                        {activeRequests.length === 0 && (
                            <div className="text-center py-12 text-gray-500 dark:text-gray-400">
                                <Package className="w-12 h-12 mx-auto mb-3 text-gray-300 dark:text-gray-600" />
                                <p className="font-medium text-gray-700 dark:text-gray-300">No active rentals yet</p>
                                <p className="text-sm text-gray-500 mt-1 dark:text-gray-400">Your rental requests will appear here once you place one.</p>
                                <button
                                    onClick={handleCreateNew}
                                    className="mt-4 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors inline-flex items-center"
                                >
                                    <PlusCircle className="w-4 h-4 mr-2" />
                                    New Request
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </AppLayout>
    );
}
