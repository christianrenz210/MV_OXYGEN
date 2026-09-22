import { Head, router } from '@inertiajs/react';
import AppLayout from '@/layouts/app-layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Search, Plus, Eye, Edit, Package, CheckCircle, Clock, AlertCircle, Truck, Building2, Calendar, DollarSign, Download, Filter, XCircle, ClipboardList, X, Info } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useState, useEffect } from 'react';
import AddPurchaseOrderDialog from '@/components/add-purchase-order-dialog';
import ViewPurchaseOrderDialog from '@/components/view-purchase-order-dialog';
import EditPurchaseOrderDialog from '@/components/edit-purchase-order-dialog';
import PartialReceiveDialog from '@/components/partial-receive-dialog';
import MarkReceivedDialog from '@/components/mark-received-dialog';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { type BreadcrumbItem } from '@/types';
import ConfirmModal from '@/components/confirm-modal';

// Fade-in-up animation styles
const fadeInSection = {
    opacity: 0,
    transform: 'translateY(20px)',
    animation: 'fadeInUp 0.6s ease-out forwards'
};

const fadeInSectionDelay = (delay: number) => ({
    opacity: 0,
    transform: 'translateY(20px)',
    animation: `fadeInUp 0.6s ease-out ${delay}s forwards`
});

const fadeInUpStyle = `
@keyframes fadeInUp {
    from {
        opacity: 0;
        transform: translateY(20px);
    }
    to {
        opacity: 1;
        transform: translateY(0);
    }
}
`;

interface PurchaseOrderItem {
    id: number;
    product_name: string;
    quantity: number;
    received_quantity: number;
    price: number;
    total: number;
}

interface PurchaseOrderPayment {
    id: number;
    amount: number;
    payment_method: string;
    gcash_reference?: string;
    gcash_phone?: string;
    gcash_time?: string;
    created_at: string;
}

interface PurchaseOrder {
    id: number;
    po_number: string;
    supplier_name: string;
    supplier_id: number;
    order_date: string;
    expected_delivery_date: string;
    total_amount: number;
    status: 'pending' | 'partial_received' | 'received' | 'cancelled';
    payment_method?: string;
    payment_status?: string;
    amount_paid?: number;
    outstanding_balance?: number;
    items_count: number;
    received_count: number;
    created_at: string;
    updated_at?: string;
    notes?: string;
    items?: PurchaseOrderItem[];
    payments?: PurchaseOrderPayment[];
}

interface PurchaseRequest {
    id: number;
    tank_type: string;
    quantity_requested: number;
    requested_by: string;
    notes?: string | null;
    created_at: string;
}

interface SupplierProduct {
    id: number;
    supplier_id: number;
    product_name: string;
    description: string | null;
    price: number;
    stock_quantity: number;
    unit: string;
    is_active: boolean;
}

interface Supplier {
    id: number;
    name: string;
    products: SupplierProduct[];
}

interface PurchaseOrderPageProps {
    purchaseOrders: PurchaseOrder[];
    success?: string;
    breadcrumbs?: BreadcrumbItem[];
    suppliers?: Supplier[];
    nextPoNumber?: string;
}

export default function PurchaseOrder({ purchaseOrders: initialPurchaseOrders = [], breadcrumbs = [], success, suppliers = [], nextPoNumber }: PurchaseOrderPageProps) {
    const [searchTerm, setSearchTerm] = useState('');
    const [showSuccess, setShowSuccess] = useState(false);
    const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'partial_received' | 'received' | 'cancelled'>('all');
    const [selectedPurchaseOrder, setSelectedPurchaseOrder] = useState<PurchaseOrder | null>(null);
    const [showViewDialog, setShowViewDialog] = useState(false);
    const [showEditDialog, setShowEditDialog] = useState(false);
    const [showAddDialog, setShowAddDialog] = useState(false);
    const [showPartialReceiveDialog, setShowPartialReceiveDialog] = useState(false);
    const [partialReceiveOrder, setPartialReceiveOrder] = useState<PurchaseOrder | null>(null);
    const [showMarkReceivedDialog, setShowMarkReceivedDialog] = useState(false);
    const [markReceivedOrder, setMarkReceivedOrder] = useState<PurchaseOrder | null>(null);
    const [purchaseRequests, setPurchaseRequests] = useState<PurchaseRequest[]>([]);
    const [convertingRequestId, setConvertingRequestId] = useState<number | null>(null);
    const itemsPerPage = 10;

    // Confirm modal state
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

    // Show success message when it exists
    useEffect(() => {
        if (success) {
            setShowSuccess(true);
            // Hide success message after 10 seconds
            const timer = setTimeout(() => {
                setShowSuccess(false);
            }, 10000);
            return () => clearTimeout(timer);
        }
    }, [success]);

    const fetchPurchaseRequests = () => {
        fetch('/purchase-requests', {
            headers: { Accept: 'application/json' },
        })
            .then((response) => response.json())
            .then((data) => setPurchaseRequests(data.purchaseRequests || []))
            .catch(() => {
                // Silently ignore - the section simply stays empty/unchanged.
            });
    };

    // Load pending purchase requests on mount
    useEffect(() => {
        fetchPurchaseRequests();
    }, []);

    const handleDismissPurchaseRequest = (request: PurchaseRequest) => {
        router.post(`/purchase-requests/${request.id}/dismiss`, {}, {
            preserveScroll: true,
            onSuccess: () => fetchPurchaseRequests(),
        });
    };

    const handleCreatePurchaseOrderFromRequest = (request: PurchaseRequest) => {
        setConvertingRequestId(request.id);
        setShowAddDialog(true);
    };


    // Handle case where purchaseOrders might be undefined or null
    const purchaseOrders = Array.isArray(initialPurchaseOrders) ? initialPurchaseOrders : [];

    const filteredPurchaseOrders = purchaseOrders.filter(po => {
        const matchesSearch = po.po_number.toLowerCase().includes(searchTerm.toLowerCase()) ||
            po.supplier_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
            po.notes?.toLowerCase().includes(searchTerm.toLowerCase());

        const matchesStatus = statusFilter === 'all' || po.status === statusFilter;

        return matchesSearch && matchesStatus;
    });

    // Pagination
    const totalPurchaseOrders = filteredPurchaseOrders.length;
    const totalPages = Math.ceil(totalPurchaseOrders / itemsPerPage);
    const [currentPage, setCurrentPage] = useState(1);
    const startIndex = (currentPage - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    const currentPurchaseOrders = filteredPurchaseOrders.slice(startIndex, endIndex);

    const handleMarkReceived = (po: PurchaseOrder) => {
        setMarkReceivedOrder(po);
        setShowMarkReceivedDialog(true);
    };

    const handleCancelOrder = (po: PurchaseOrder) => {
        showConfirm(
            'Cancel Purchase Order',
            `Are you sure you want to cancel purchase order ${po.po_number}? This action cannot be undone.`,
            () => {
                router.post(`/purchase-order/${po.id}/cancel`, {}, {
                    preserveScroll: true,
                });
            },
            'danger'
        );
    };

    const pendingOrders = purchaseOrders.filter(po => po.status === 'pending').length;
    const partialReceivedOrders = purchaseOrders.filter(po => po.status === 'partial_received').length;
    const receivedOrders = purchaseOrders.filter(po => po.status === 'received').length;
    const cancelledOrders = purchaseOrders.filter(po => po.status === 'cancelled').length;

    const getStatusBadge = (status: string) => {
        switch (status) {
            case 'pending':
                return <Badge className="bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300">Pending</Badge>;
            case 'partial_received':
                return <Badge className="bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300">Partial Received</Badge>;
            case 'received':
                return <Badge className="bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300">Received</Badge>;
            case 'cancelled':
                return <Badge className="bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300">Cancelled</Badge>;
            default:
                return <Badge className="bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300">{status}</Badge>;
        }
    };

    const formatCurrency = (amount: number) => {
        return new Intl.NumberFormat('en-PH', {
            style: 'currency',
            currency: 'PHP',
            minimumFractionDigits: 2
        }).format(amount);
    };

    return (
        <AppLayout>
            <Head title="Purchase Order Management" />
            <style>{fadeInUpStyle}</style>

            <div className="w-full px-4 sm:px-6 lg:px-8 py-6 space-y-6">
                {/* Breadcrumbs */}
                <div className="flex items-center space-x-2 text-sm text-muted-foreground" style={fadeInSectionDelay(0.05)}>
                    <Breadcrumbs breadcrumbs={breadcrumbs} />
                </div>

                {/* Success Alert */}
                {showSuccess && success && (
                    <Alert className="bg-green-50 border-green-200 text-green-800 dark:bg-green-900/20 dark:border-green-800 dark:text-green-300" style={fadeInSectionDelay(0.1)}>
                        <CheckCircle className="h-4 w-4" />
                        <AlertDescription>
                            {success}
                        </AlertDescription>
                    </Alert>
                )}

                {/* Header */}
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4" style={fadeInSectionDelay(0.15)}>
                    <div>
                        <h1 className="text-3xl font-bold tracking-tight">Purchase Order Management</h1>
                        <p className="text-muted-foreground">
                            Manage supplier orders and track delivery status
                        </p>
                    </div>
                    <Button
                        onClick={() => setShowAddDialog(true)}
                        className="gap-2"
                    >
                        <Plus className="h-4 w-4" />
                        New Purchase Order
                    </Button>
                </div>

                {/* Pending Purchase Requests */}
                {purchaseRequests.length > 0 && (
                    <Card style={fadeInSectionDelay(0.12)} className="border-orange-200">
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2">
                                <ClipboardList className="h-5 w-5 text-orange-600" />
                                Pending Purchase Requests
                            </CardTitle>
                        </CardHeader>
                        <CardContent>
                            <div className="rounded-md border overflow-x-auto">
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Tank Type</TableHead>
                                            <TableHead>Quantity Requested</TableHead>
                                            <TableHead>Requested By</TableHead>
                                            <TableHead>Requested On</TableHead>
                                            <TableHead className="text-right">Actions</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {purchaseRequests.map((request) => (
                                            <TableRow key={request.id} className="hover:bg-muted/50">
                                                <TableCell className="font-medium">{request.tank_type}</TableCell>
                                                <TableCell>{request.quantity_requested}</TableCell>
                                                <TableCell>{request.requested_by}</TableCell>
                                                <TableCell>{new Date(request.created_at).toLocaleDateString()}</TableCell>
                                                <TableCell className="text-right">
                                                    <div className="flex items-center gap-1 justify-end">
                                                        <Button
                                                            variant="outline"
                                                            size="sm"
                                                            onClick={() => handleCreatePurchaseOrderFromRequest(request)}
                                                            className="gap-1"
                                                        >
                                                            <Plus className="h-4 w-4" />
                                                            Create Purchase Order
                                                        </Button>
                                                        <Button
                                                            variant="ghost"
                                                            size="sm"
                                                            onClick={() => handleDismissPurchaseRequest(request)}
                                                            className="text-red-600 hover:text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:text-red-300 dark:hover:bg-red-900/20"
                                                            title="Dismiss"
                                                        >
                                                            <X className="h-4 w-4" />
                                                        </Button>
                                                    </div>
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </div>
                        </CardContent>
                    </Card>
                )}

                {/* Stats Cards */}
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                    {/* Total Orders Card */}
                    <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6 border-l-4 border-indigo-500 transition-all hover:shadow-xl" style={fadeInSectionDelay(0.1)}>
                        <div className="flex items-center justify-between">
                            <div>
                                <p className="text-gray-500 dark:text-gray-400 text-sm">Total Orders</p>
                                <p className="text-2xl font-bold text-gray-800 dark:text-gray-100">{purchaseOrders.length}</p>
                                <p className="text-xs text-muted-foreground">
                                    All purchase orders
                                </p>
                            </div>
                            <div className="w-12 h-12 bg-indigo-100 dark:bg-indigo-900/40 rounded-full flex items-center justify-center">
                                <Package className="w-6 h-6 text-indigo-600 dark:text-indigo-300" />
                            </div>
                        </div>
                    </div>

                    {/* Pending Card */}
                    <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6 border-l-4 border-yellow-500 transition-all hover:shadow-xl" style={fadeInSectionDelay(0.2)}>
                        <div className="flex items-center justify-between">
                            <div>
                                <p className="text-gray-500 dark:text-gray-400 text-sm">Pending</p>
                                <p className="text-2xl font-bold text-yellow-600 dark:text-yellow-400">{pendingOrders}</p>
                                <p className="text-xs text-muted-foreground">
                                    Awaiting delivery
                                </p>
                            </div>
                            <div className="w-12 h-12 bg-yellow-100 dark:bg-yellow-900/40 rounded-full flex items-center justify-center">
                                <Clock className="w-6 h-6 text-yellow-600 dark:text-yellow-300" />
                            </div>
                        </div>
                    </div>

                    {/* Partial Received Card */}
                    <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6 border-l-4 border-blue-500 transition-all hover:shadow-xl" style={fadeInSectionDelay(0.3)}>
                        <div className="flex items-center justify-between">
                            <div>
                                <p className="text-gray-500 dark:text-gray-400 text-sm">Partial Received</p>
                                <p className="text-2xl font-bold text-blue-600 dark:text-blue-400">{partialReceivedOrders}</p>
                                <p className="text-xs text-muted-foreground">
                                    Partially delivered
                                </p>
                            </div>
                            <div className="w-12 h-12 bg-blue-100 dark:bg-blue-900/40 rounded-full flex items-center justify-center">
                                <AlertCircle className="w-6 h-6 text-blue-600 dark:text-blue-300" />
                            </div>
                        </div>
                    </div>

                    {/* Received Card */}
                    <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6 border-l-4 border-green-500 transition-all hover:shadow-xl" style={fadeInSectionDelay(0.4)}>
                        <div className="flex items-center justify-between">
                            <div>
                                <p className="text-gray-500 dark:text-gray-400 text-sm">Received</p>
                                <p className="text-2xl font-bold text-green-600 dark:text-green-400">{receivedOrders}</p>
                                <p className="text-xs text-muted-foreground">
                                    Fully delivered
                                </p>
                            </div>
                            <div className="w-12 h-12 bg-green-100 dark:bg-green-900/40 rounded-full flex items-center justify-center">
                                <CheckCircle className="w-6 h-6 text-green-600 dark:text-green-300" />
                            </div>
                        </div>
                    </div>
                </div>

                {/* Search and Filter */}
                <Card style={fadeInSectionDelay(0.5)}>
                    <CardHeader>
                        <div className="flex flex-col gap-4">
                            <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
                                <CardTitle>Purchase Orders</CardTitle>
                                <div className="flex gap-2">
                                    <DropdownMenu>
                                        <DropdownMenuTrigger asChild>
                                            <Button variant="outline" size="sm" className="gap-2">
                                                <Filter className="h-4 w-4" />
                                                {statusFilter === 'all' ? 'All' : statusFilter.replace('_', ' ').charAt(0).toUpperCase() + statusFilter.slice(1).replace('_', ' ')}
                                            </Button>
                                        </DropdownMenuTrigger>
                                        <DropdownMenuContent align="end">
                                            <DropdownMenuRadioGroup value={statusFilter} onValueChange={(value) => setStatusFilter(value as 'all' | 'pending' | 'partial_received' | 'received' | 'cancelled')}>
                                                <DropdownMenuRadioItem value="all">All</DropdownMenuRadioItem>
                                                <DropdownMenuRadioItem value="pending">Pending</DropdownMenuRadioItem>
                                                <DropdownMenuRadioItem value="partial_received">Partial Received</DropdownMenuRadioItem>
                                                <DropdownMenuRadioItem value="received">Received</DropdownMenuRadioItem>
                                                <DropdownMenuRadioItem value="cancelled">Cancelled</DropdownMenuRadioItem>
                                            </DropdownMenuRadioGroup>
                                        </DropdownMenuContent>
                                    </DropdownMenu>
                                </div>
                            </div>

                            <div className="relative w-full sm:w-64 mt-4">
                                <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                                <Input
                                    placeholder="Search purchase orders..."
                                    value={searchTerm}
                                    onChange={(e) => setSearchTerm(e.target.value)}
                                    className="pl-8"
                                />
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent>
                        <div className="rounded-md border overflow-x-auto">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>PO Number</TableHead>
                                        <TableHead>Supplier</TableHead>
                                        <TableHead>Expected Delivery</TableHead>
                                        <TableHead>Total Amount</TableHead>
                                        <TableHead>Amount Paid</TableHead>
                                        <TableHead>Outstanding Balance</TableHead>
                                        <TableHead>Status</TableHead>
                                        <TableHead>Progress</TableHead>
                                        <TableHead className="text-right">Actions</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {currentPurchaseOrders.map((po) => (
                                        <TableRow key={po.id} className="hover:bg-muted/50">
                                            <TableCell className="font-medium">
                                                <div className="flex items-center gap-1.5">
                                                    <span>{po.po_number}</span>
                                                    <Popover>
                                                        <PopoverTrigger asChild>
                                                            <button type="button" className="text-gray-400 hover:text-blue-600 transition-colors dark:text-gray-500 dark:hover:text-blue-400" title="Quick preview">
                                                                <Info className="h-3.5 w-3.5" />
                                                            </button>
                                                        </PopoverTrigger>
                                                        <PopoverContent align="start" className="dark:bg-gray-800 dark:border-gray-700">
                                                            <div className="space-y-2 text-sm">
                                                                <p className="font-semibold text-gray-800 dark:text-gray-100">Items</p>
                                                                {(po.items ?? []).length > 0 ? (
                                                                    <ul className="space-y-1">
                                                                        {(po.items ?? []).map((item) => (
                                                                            <li key={item.id} className="flex justify-between text-gray-600 dark:text-gray-400">
                                                                                <span>{item.product_name} &times; {item.quantity}</span>
                                                                                <span>{formatCurrency(item.total)}</span>
                                                                            </li>
                                                                        ))}
                                                                    </ul>
                                                                ) : (
                                                                    <p className="text-gray-500 dark:text-gray-400">No items on this order.</p>
                                                                )}
                                                                <div className="border-t dark:border-gray-700 pt-2 flex justify-between font-medium">
                                                                    <span>Outstanding</span>
                                                                    <span className={(po.outstanding_balance ?? 0) > 0 ? 'text-red-600 dark:text-red-400' : 'text-green-600 dark:text-green-400'}>
                                                                        {formatCurrency(po.outstanding_balance ?? 0)}
                                                                    </span>
                                                                </div>
                                                            </div>
                                                        </PopoverContent>
                                                    </Popover>
                                                </div>
                                            </TableCell>
                                            <TableCell>
                                                <div className="flex items-center gap-2">
                                                    <Building2 className="h-4 w-4 text-muted-foreground" />
                                                    <span>{po.supplier_name}</span>
                                                </div>
                                            </TableCell>
                                            <TableCell>
                                                <div className="flex items-center gap-2">
                                                    <Truck className="h-4 w-4 text-muted-foreground" />
                                                    <span>{new Date(po.expected_delivery_date).toLocaleDateString()}</span>
                                                </div>
                                            </TableCell>
                                            <TableCell>
                                                <div className="flex items-center gap-2">
                                                    <span className="font-bold text-muted-foreground">₱</span>
                                                    <span className="font-medium">{formatCurrency(po.total_amount)}</span>
                                                </div>
                                            </TableCell>
                                            <TableCell>
                                                <span className="font-medium text-green-700 dark:text-green-400">{formatCurrency(po.amount_paid ?? 0)}</span>
                                            </TableCell>
                                            <TableCell>
                                                <span className={`font-medium ${(po.outstanding_balance ?? 0) > 0 ? 'text-red-600 dark:text-red-400' : 'text-gray-600 dark:text-gray-400'}`}>
                                                    {formatCurrency(po.outstanding_balance ?? 0)}
                                                </span>
                                            </TableCell>
                                            <TableCell>
                                                {getStatusBadge(po.status)}
                                            </TableCell>
                                            <TableCell>
                                                <div className="flex items-center gap-2">
                                                    <div className="flex-1 bg-gray-200 dark:bg-gray-700 rounded-full h-2">
                                                        <div
                                                            className="bg-blue-600 h-2 rounded-full"
                                                            style={{ width: `${(po.received_count / po.items_count) * 100}%` }}
                                                        ></div>
                                                    </div>
                                                    <span className="text-xs text-muted-foreground">
                                                        {po.received_count}/{po.items_count}
                                                    </span>
                                                </div>
                                            </TableCell>
                                            <TableCell className="text-right">
                                                <div className="flex items-center gap-1 justify-end">
                                                    <Button
                                                        variant="ghost"
                                                        size="sm"
                                                        onClick={() => {
                                                            setSelectedPurchaseOrder(po);
                                                            setShowViewDialog(true);
                                                        }}
                                                        title="View"
                                                    >
                                                        <Eye className="h-4 w-4" />
                                                    </Button>
                                                    <Button
                                                        variant="ghost"
                                                        size="sm"
                                                        onClick={() => {
                                                            setSelectedPurchaseOrder(po);
                                                            setShowEditDialog(true);
                                                        }}
                                                        title="Edit"
                                                    >
                                                        <Edit className="h-4 w-4" />
                                                    </Button>
                                                    {(po.status === 'pending' || po.status === 'partial_received') && (po.items_count - po.received_count) > 1 && (
                                                        <Button
                                                            variant="ghost"
                                                            size="sm"
                                                            onClick={() => {
                                                                setPartialReceiveOrder(po);
                                                                setShowPartialReceiveDialog(true);
                                                            }}
                                                            className="text-blue-600 hover:text-blue-700 hover:bg-blue-50 dark:text-blue-400 dark:hover:text-blue-300 dark:hover:bg-blue-900/20"
                                                            title="Partial Receive"
                                                        >
                                                            <Package className="h-4 w-4" />
                                                        </Button>
                                                    )}
                                                    {(po.status === 'pending' || po.status === 'partial_received') && (
                                                        <Button
                                                            variant="ghost"
                                                            size="sm"
                                                            onClick={() => handleMarkReceived(po)}
                                                            className="text-green-600 hover:text-green-700 hover:bg-green-50 dark:text-green-400 dark:hover:text-green-300 dark:hover:bg-green-900/20"
                                                            title="Mark as Fully Received"
                                                        >
                                                            <CheckCircle className="h-4 w-4" />
                                                        </Button>
                                                    )}
                                                    {po.status === 'pending' && (
                                                        <Button
                                                            variant="ghost"
                                                            size="sm"
                                                            onClick={() => handleCancelOrder(po)}
                                                            className="text-red-600 hover:text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:text-red-300 dark:hover:bg-red-900/20"
                                                            title="Cancel Order"
                                                        >
                                                            <XCircle className="h-4 w-4" />
                                                        </Button>
                                                    )}
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>

                        {currentPurchaseOrders.length === 0 && (
                            <div className="text-center py-8 text-muted-foreground">
                                {purchaseOrders.length === 0
                                    ? "No purchase orders found. Click 'New Purchase Order' to get started."
                                    : "No purchase orders found matching your search."
                                }
                            </div>
                        )}

                        {/* Pagination */}
                        {totalPages > 1 && (
                            <div className="flex items-center justify-between px-2 py-4">
                                <div className="text-sm text-muted-foreground">
                                    Showing {startIndex + 1} to {Math.min(endIndex, totalPurchaseOrders)} of {totalPurchaseOrders} purchase orders
                                </div>
                                <div className="flex items-center space-x-2">
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={() => setCurrentPage(currentPage - 1)}
                                        disabled={currentPage === 1}
                                    >
                                        Previous
                                    </Button>
                                    <div className="flex items-center space-x-1">
                                        {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
                                            <Button
                                                key={page}
                                                variant={page === currentPage ? "default" : "outline"}
                                                size="sm"
                                                onClick={() => setCurrentPage(page)}
                                                className="w-8 h-8 p-0"
                                            >
                                                {page}
                                            </Button>
                                        ))}
                                    </div>
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={() => setCurrentPage(currentPage + 1)}
                                        disabled={currentPage === totalPages}
                                    >
                                        Next
                                    </Button>
                                </div>
                            </div>
                        )}
                    </CardContent>
                </Card>
            </div>

            {/* View Purchase Order Dialog */}
            {selectedPurchaseOrder && (
                <ViewPurchaseOrderDialog
                    purchaseOrder={selectedPurchaseOrder}
                    open={showViewDialog}
                    onOpenChange={(open) => {
                        setShowViewDialog(open);
                        if (!open) {
                            setSelectedPurchaseOrder(null);
                        }
                    }}
                />
            )}

            {/* Edit Purchase Order Dialog */}
            {selectedPurchaseOrder && (
                <EditPurchaseOrderDialog
                    purchaseOrder={selectedPurchaseOrder}
                    open={showEditDialog}
                    onOpenChange={(open) => {
                        setShowEditDialog(open);
                        if (!open) {
                            setSelectedPurchaseOrder(null);
                        }
                    }}
                    onSuccess={() => router.visit('/purchase-order')}
                />
            )}

            {/* Add Purchase Order Dialog */}
            <AddPurchaseOrderDialog
                open={showAddDialog}
                onOpenChange={(open) => {
                    setShowAddDialog(open);
                    if (!open) {
                        setConvertingRequestId(null);
                    }
                }}
                onSuccess={() => {
                    if (convertingRequestId !== null) {
                        const requestIdToConvert = convertingRequestId;
                        setConvertingRequestId(null);
                        router.reload({
                            only: ['purchaseOrders'],
                            onSuccess: (page) => {
                                const reloadedOrders = (page.props.purchaseOrders as PurchaseOrder[] | undefined) || [];
                                if (reloadedOrders.length > 0) {
                                    const newestOrder = reloadedOrders.reduce((latest, current) => (
                                        current.id > latest.id ? current : latest
                                    ));
                                    router.post(`/purchase-requests/${requestIdToConvert}/convert`, {
                                        purchase_order_id: newestOrder.id,
                                    }, {
                                        preserveScroll: true,
                                    });
                                }
                            },
                        });
                        fetchPurchaseRequests();
                    } else {
                        router.visit('/purchase-order');
                    }
                }}
                suppliers={suppliers || []}
                nextPoNumber={nextPoNumber}
            />

            {/* Partial Receive Dialog */}
            <PartialReceiveDialog
                purchaseOrder={partialReceiveOrder}
                open={showPartialReceiveDialog}
                onOpenChange={(open) => {
                    setShowPartialReceiveDialog(open);
                    if (!open) {
                        setPartialReceiveOrder(null);
                    }
                }}
            />

            {/* Mark Received Dialog */}
            <MarkReceivedDialog
                purchaseOrder={markReceivedOrder}
                open={showMarkReceivedDialog}
                onOpenChange={(open) => {
                    setShowMarkReceivedDialog(open);
                    if (!open) {
                        setMarkReceivedOrder(null);
                    }
                }}
            />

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
        </AppLayout>
    );
}
