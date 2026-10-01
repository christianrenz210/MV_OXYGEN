import SupplierLayout from '@/layouts/supplier-layout';
import { type BreadcrumbItem } from '@/types';
import { Head, Link, router } from '@inertiajs/react';
import { useState } from 'react';
import { Package, Truck, CheckCircle, XCircle, Clock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Breadcrumbs } from '@/components/breadcrumbs';
import ConfirmModal from '@/components/confirm-modal';
import { showAlert } from '@/lib/toast';

interface SupplierOrder {
    id: number;
    po_number: string | null;
    type: 'supplier_order' | 'purchase_order';
    tank_type: string;
    quantity: number;
    price: number;
    total_amount: number;
    status: string;
    /** Purchase orders: the admin's fulfillment status in words, and whether this supplier has shipped it. */
    status_label?: string;
    shipped?: boolean;
    payment_status: 'paid' | 'unpaid' | 'partial_paid';
    /** Only sent for purchase orders; supplier orders carry no payment method. */
    payment_method?: string | null;
    received_count?: number;
    notes: string | null;
    created_at: string;
}

interface Props {
    orders: SupplierOrder[];
    supplier: {
        id: number;
        name: string;
        plant_name: string | null;
    };
}

const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Dashboard', href: '/supplier/dashboard' },
    { title: 'Orders', href: '/supplier/orders' },
];

export default function SupplierOrders({ orders, supplier }: Props) {
    // Modal states
    const [showConfirmModal, setShowConfirmModal] = useState(false);
    const [confirmConfig, setConfirmConfig] = useState({
        title: '',
        message: '',
        onConfirm: () => {},
        type: 'warning' as 'warning' | 'danger' | 'info'
    });

    const showConfirm = (title: string, message: string, onConfirm: () => void, type: 'warning' | 'danger' | 'info' = 'warning') => {
        setConfirmConfig({ title, message, onConfirm, type });
        setShowConfirmModal(true);
    };

    const handleShip = (orderId: number, orderType: string) => {
        const order = orders.find((o: any) => o.id === orderId);
        showConfirm(
            'Mark as Shipped',
            `Are you sure you want to mark this order as shipped?\n\nOrder ID: ${orderId}\nType: ${orderType === 'supplier_order' ? 'Supplier Order' : 'Purchase Order'}\n\nThis action cannot be undone.`,
            () => {
                if (orderType === 'supplier_order') {
                    router.post(`/supplier/orders/${orderId}/ship`);
                } else {
                    router.post(`/purchase-order/${orderId}/ship`);
                }
            },
            'warning'
        );
    };

    const handleCancel = (orderId: number) => {
        const order = orders.find((o: any) => o.id === orderId);
        showConfirm(
            'Cancel Order',
            `Are you sure you want to cancel this order?\n\nOrder ID: ${orderId}\nType: ${order?.type === 'supplier_order' ? 'Supplier Order' : 'Purchase Order'}\n\nThis action cannot be undone.`,
            () => {
                router.post(`/supplier/orders/${orderId}/cancel`);
            },
            'danger'
        );
    };

    const getStatusBadge = (status: string, type: string, label?: string) => {
        if (type === 'purchase_order') {
            // Purchase orders: the admin's fulfillment status (Section H).
            const tone: Record<string, string> = {
                awaiting_delivery: 'bg-blue-100 text-blue-800',
                partially_received: 'bg-amber-100 text-amber-800',
                fully_received: 'bg-green-100 text-green-800',
                closed: 'bg-green-100 text-green-800',
                cancelled: 'bg-red-100 text-red-800',
            };
            return <span className={`px-2 py-1 text-xs rounded-full ${tone[status] ?? 'bg-gray-100 text-gray-800'}`}>{label ?? status}</span>;
        } else {
            // Supplier Order statuses
            switch (status) {
                case 'order_placed':
                    return <span className="px-2 py-1 text-xs rounded-full bg-yellow-100 text-yellow-800">Order Placed</span>;
                case 'shipped':
                    return <span className="px-2 py-1 text-xs rounded-full bg-blue-100 text-blue-800">Shipped</span>;
                case 'received':
                    return <span className="px-2 py-1 text-xs rounded-full bg-green-100 text-green-800">Received</span>;
                case 'cancelled':
                    return <span className="px-2 py-1 text-xs rounded-full bg-red-100 text-red-800">Cancelled</span>;
                default:
                    return <span className="px-2 py-1 text-xs rounded-full bg-gray-100 text-gray-800">{status}</span>;
            }
        }
    };

    const getPaymentBadge = (status: string, method?: string | null) => {
        const statusColor = status === 'paid' 
            ? 'bg-green-100 text-green-800' 
            : status === 'partial_paid'
            ? 'bg-yellow-100 text-yellow-800'
            : 'bg-orange-100 text-orange-800';
            
        const statusText = status === 'paid' 
            ? 'Paid' 
            : status === 'partial_paid'
            ? 'Partial Paid'
            : 'Unpaid';
            
        return (
            <div className="flex flex-col gap-1">
                <span className="px-2 py-1 text-xs rounded-full {statusColor}">{statusText}</span>
                {method && (
                    <span className="text-xs text-gray-600">
                        {method === 'cash' ? '💵 Cash' : 
                         method === 'gcash' ? '📱 GCash' : 
                         '🚚 Cash on Delivery'}
                    </span>
                )}
            </div>
        );
    };

    const stats = {
        total: orders.length,
        orderPlaced: orders.filter(o => o.status === 'order_placed').length,
        pending: orders.filter(o => o.status === 'pending' || (o.status === 'awaiting_delivery' && !o.shipped)).length,
        shipped: orders.filter(o => o.status === 'shipped' || (o.status === 'awaiting_delivery' && o.shipped)).length,
        received: orders.filter(o => ['received', 'fully_received', 'closed'].includes(o.status)).length,
    };

    return (
        <SupplierLayout>
            <Head title="Orders - Supplier Dashboard" />

            <div className="space-y-6">
                {/* Breadcrumbs */}
                <div className="flex items-center space-x-2 text-sm text-muted-foreground">
                    <Breadcrumbs breadcrumbs={breadcrumbs} />
                </div>

                {/* Header */}
                <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
                    <div>
                        <h1 className="text-3xl font-bold text-gray-900">Orders Management</h1>
                        <p className="mt-2 text-gray-600">Manage and track all your orders</p>
                    </div>
                </div>

                {/* Stats Cards */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="bg-white rounded-lg shadow p-6">
                        <div className="flex items-center justify-between">
                            <div>
                                <p className="text-sm text-gray-600">Total Orders</p>
                                <p className="text-2xl font-bold text-gray-900">{stats.total}</p>
                            </div>
                            <Package className="w-8 h-8 text-blue-600" />
                        </div>
                    </div>
                    <div className="bg-white rounded-lg shadow p-6">
                        <div className="flex items-center justify-between">
                            <div>
                                <p className="text-sm text-gray-600">Order Placed</p>
                                <p className="text-2xl font-bold text-gray-900">{stats.orderPlaced}</p>
                            </div>
                            <Clock className="w-8 h-8 text-yellow-600" />
                        </div>
                    </div>
                    <div className="bg-white rounded-lg shadow p-6">
                        <div className="flex items-center justify-between">
                            <div>
                                <p className="text-sm text-gray-600">Pending</p>
                                <p className="text-2xl font-bold text-gray-900">{stats.pending}</p>
                            </div>
                            <Package className="w-8 h-8 text-orange-600" />
                        </div>
                    </div>
                    <div className="bg-white rounded-lg shadow p-6">
                        <div className="flex items-center justify-between">
                            <div>
                                <p className="text-sm text-gray-600">Shipped</p>
                                <p className="text-2xl font-bold text-gray-900">{stats.shipped}</p>
                            </div>
                            <Truck className="w-8 h-8 text-blue-600" />
                        </div>
                    </div>
                    <div className="bg-white rounded-lg shadow p-6">
                        <div className="flex items-center justify-between">
                            <div>
                                <p className="text-sm text-gray-600">Received</p>
                                <p className="text-2xl font-bold text-gray-900">{stats.received}</p>
                            </div>
                            <CheckCircle className="w-8 h-8 text-green-600" />
                        </div>
                    </div>
                </div>

                {/* Orders Table */}
                <div className="bg-white rounded-lg shadow">
                    <div className="p-6 border-b">
                        <h2 className="text-xl font-semibold text-gray-900">Order History</h2>
                    </div>
                    {orders.length === 0 ? (
                        <div className="p-12 text-center">
                            <Package className="w-16 h-16 mx-auto text-gray-300 mb-4" />
                            <h3 className="text-lg font-medium text-gray-900 mb-2">No orders found</h3>
                            <p className="text-gray-500">You haven't received any orders yet.</p>
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="min-w-max w-full">
                                <thead>
                                    <tr className="border-b bg-gray-50">
                                        <th className="text-left py-3 px-4 font-semibold text-gray-700">Order ID</th>
                                        <th className="text-left py-3 px-4 font-semibold text-gray-700">PO Number</th>
                                        <th className="text-left py-3 px-4 font-semibold text-gray-700">Type</th>
                                        <th className="text-left py-3 px-4 font-semibold text-gray-700">Tank Type</th>
                                        <th className="text-left py-3 px-4 font-semibold text-gray-700">Quantity</th>
                                        <th className="text-left py-3 px-4 font-semibold text-gray-700">Price</th>
                                        <th className="text-left py-3 px-4 font-semibold text-gray-700">Total</th>
                                        <th className="text-left py-3 px-4 font-semibold text-gray-700">Status</th>
                                        <th className="text-left py-3 px-4 font-semibold text-gray-700">Payment</th>
                                        <th className="text-left py-3 px-4 font-semibold text-gray-700">Date</th>
                                        <th className="text-left py-3 px-4 font-semibold text-gray-700">Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {orders.map((order) => (
                                        <tr key={order.id} className="border-b hover:bg-gray-50">
                                            <td className="py-3 px-4 text-gray-800">#{order.id}</td>
                                            <td className="py-3 px-4 text-gray-800">
                                                {order.po_number ? (
                                                    <span className="font-mono text-blue-600">{order.po_number}</span>
                                                ) : (
                                                    <span className="text-gray-400">-</span>
                                                )}
                                            </td>
                                            <td className="py-3 px-4">
                                                {order.type === 'purchase_order' ? (
                                                    <span className="px-2 py-1 text-xs rounded-full bg-purple-100 text-purple-800">Purchase Order</span>
                                                ) : (
                                                    <span className="px-2 py-1 text-xs rounded-full bg-gray-100 text-gray-800">Supplier Order</span>
                                                )}
                                            </td>
                                            <td className="py-3 px-4 text-gray-800">{order.tank_type}</td>
                                            <td className="py-3 px-4 text-gray-800">{order.quantity.toString()}</td>
                                            <td className="py-3 px-4 text-gray-800">₱{Number(order.price).toFixed(2)}</td>
                                            <td className="py-3 px-4 text-gray-800 font-medium">₱{Number(order.total_amount).toFixed(2)}</td>
                                            <td className="py-3 px-4">{getStatusBadge(order.status, order.type, order.status_label)}</td>
                                            <td className="py-3 px-4">
                                                {order.type === 'supplier_order' ? getPaymentBadge(order.payment_status) : (
                                                    getPaymentBadge(order.payment_status, order.payment_method)
                                                )}
                                            </td>
                                            <td className="py-3 px-4 text-gray-600 text-sm">
                                                {new Date(order.created_at).toLocaleDateString()}
                                            </td>
                                            <td className="py-3 px-4">
                                                {order.type === 'supplier_order' ? (
                                                    // Supplier Order actions
                                                    (order.status === 'order_placed' || order.status === 'pending') && (
                                                        <div className="flex gap-2">
                                                            <Button
                                                                size="sm"
                                                                onClick={() => handleShip(order.id, 'supplier_order')}
                                                                className="bg-blue-600 hover:bg-blue-700"
                                                            >
                                                                <Truck className="h-4 w-4 mr-1" />
                                                                Ship
                                                            </Button>
                                                            <Button
                                                                size="sm"
                                                                variant="destructive"
                                                                onClick={() => handleCancel(order.id)}
                                                            >
                                                                <XCircle className="h-4 w-4 mr-1" />
                                                                Cancel
                                                            </Button>
                                                        </div>
                                                    )
                                                ) : (
                                                    // Purchase Order actions: the supplier ships; the business receives.
                                                    <div className="flex items-center gap-2">
                                                        {order.status === 'awaiting_delivery' && !order.shipped ? (
                                                            <Button
                                                                size="sm"
                                                                onClick={() => handleShip(order.id, 'purchase_order')}
                                                                className="bg-blue-600 hover:bg-blue-700"
                                                            >
                                                                <Truck className="h-4 w-4 mr-1" />
                                                                Ship
                                                            </Button>
                                                        ) : order.shipped && order.status === 'awaiting_delivery' ? (
                                                            <span className="text-sm text-gray-500">Shipped</span>
                                                        ) : null}
                                                        <Button
                                                            size="sm"
                                                            variant="outline"
                                                            onClick={() => showAlert('Purchase Order Details', `PO Number: ${order.po_number}
Products: ${order.tank_type}
Quantity: ${order.quantity}
Received: ${order.received_count ?? 0}
Total: ₱${Number(order.total_amount).toFixed(2)}
Status: ${order.status_label ?? order.status}`, 'info')}
                                                        >
                                                            <Package className="h-4 w-4" />
                                                        </Button>
                                                    </div>
                                                )}
                                                {order.type === 'supplier_order' && order.status === 'shipped' && (
                                                    <div className="flex gap-2">
                                                        <span className="text-sm text-gray-500">Shipped</span>

                                                        <Button
                                                            size="sm"
                                                            variant="outline"
                                                            onClick={() => showAlert('Order Shipped', 'Order has been shipped.\n\nTracking information will be sent to customer.\n\nType: Supplier Order', 'info')}
                                                        >
                                                            <Truck className="h-4 w-4 mr-1" />
                                                            Ship Order
                                                        </Button>
                                                    </div>
                                                )}
                                                {order.status === 'received' && (
                                                    <span className="text-sm text-green-600">Completed</span>
                                                )}
                                                {order.status === 'cancelled' && (
                                                    <span className="text-sm text-red-600">Cancelled</span>
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>

                {/* Alert Modal */}
                {/* Confirm Modal */}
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
            </div>
        </SupplierLayout>
    );
}
