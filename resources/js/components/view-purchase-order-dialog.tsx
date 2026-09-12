import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Calendar, Package, DollarSign, CheckCircle, Clock, AlertCircle, Building2, Truck, Edit } from 'lucide-react';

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
    payment_status?: string;
    amount_paid?: number;
    outstanding_balance?: number;
    items_count: number;
    received_count: number;
    created_at: string;
    updated_at?: string;
    notes?: string;
    payments?: PurchaseOrderPayment[];
}

interface ViewPurchaseOrderDialogProps {
    purchaseOrder: PurchaseOrder;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

export default function ViewPurchaseOrderDialog({ purchaseOrder, open, onOpenChange }: ViewPurchaseOrderDialogProps) {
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

    const getPaymentStatusBadge = (paymentStatus?: string) => {
        switch (paymentStatus) {
            case 'paid':
                return <Badge className="bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300">Paid</Badge>;
            case 'partial_paid':
                return <Badge className="bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300">Partially Paid</Badge>;
            case 'unpaid':
                return <Badge className="bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300">Unpaid</Badge>;
            default:
                return null;
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[800px]">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <Package className="h-5 w-5" />
                        Purchase Order Details
                    </DialogTitle>
                    <DialogDescription>
                        View detailed information about this purchase order.
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-6">
                    {/* PO Information */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-2">
                            <h4 className="text-sm font-medium text-muted-foreground">PO Information</h4>
                            <div className="space-y-1">
                                 <div className="flex flex-col sm:flex-row sm:items-center gap-1">
                                    <span className="text-sm text-muted-foreground">PO Number:</span>
                                    <span className="text-sm font-medium">{purchaseOrder.po_number}</span>
                                </div>
                                 <div className="flex flex-col sm:flex-row sm:items-center gap-1">
                                    <span className="text-sm text-muted-foreground">Status:</span>
                                    <div>{getStatusBadge(purchaseOrder.status)}</div>
                                </div>
                                 <div className="flex flex-col sm:flex-row sm:items-center gap-1">
                                    <span className="text-sm text-muted-foreground">Progress:</span>
                                    <div className="flex items-center gap-2">
                                        <div className="flex-1 bg-gray-200 dark:bg-gray-700 rounded-full h-2 max-w-[100px]">
                                            <div
                                                className="bg-blue-600 h-2 rounded-full"
                                                style={{ width: `${(purchaseOrder.received_count / purchaseOrder.items_count) * 100}%` }}
                                            ></div>
                                        </div>
                                        <span className="text-xs text-muted-foreground">
                                            {purchaseOrder.received_count}/{purchaseOrder.items_count}
                                        </span>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="space-y-2">
                            <h4 className="text-sm font-medium text-muted-foreground">Dates</h4>
                            <div className="space-y-1">
                                 <div className="flex flex-col sm:flex-row sm:items-center gap-1">
                                    <span className="text-sm text-muted-foreground">Order Date:</span>
                                    <span className="text-sm font-medium">
                                        {new Date(purchaseOrder.order_date).toLocaleDateString()}
                                    </span>
                                </div>
                                 <div className="flex flex-col sm:flex-row sm:items-center gap-1">
                                    <span className="text-sm text-muted-foreground">Expected Delivery:</span>
                                    <span className="text-sm font-medium">
                                        {new Date(purchaseOrder.expected_delivery_date).toLocaleDateString()}
                                    </span>
                                </div>
                                <div className="flex justify-between">
                                    <span className="text-sm text-muted-foreground">Created:</span>
                                    <span className="text-sm font-medium">
                                        {new Date(purchaseOrder.created_at).toLocaleDateString()}
                                    </span>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Supplier Information */}
                    <div className="space-y-2">
                        <h4 className="text-sm font-medium text-muted-foreground">Supplier Information</h4>
                        <div className="flex items-center gap-2 p-3 bg-muted rounded-lg">
                            <Building2 className="h-5 w-5 text-muted-foreground" />
                            <div>
                                <div className="font-medium">{purchaseOrder.supplier_name}</div>
                                <div className="text-sm text-muted-foreground">Supplier ID: #{purchaseOrder.supplier_id}</div>
                            </div>
                        </div>
                    </div>

                    {/* Financial Information */}
                    <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                            <h4 className="text-sm font-medium text-muted-foreground">Financial Information</h4>
                            {getPaymentStatusBadge(purchaseOrder.payment_status)}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <div className="flex items-center gap-2 p-3 bg-muted rounded-lg">
                                <span className="h-5 w-5 text-muted-foreground font-bold">₱</span>
                                <div>
                                    <div className="font-medium">{formatCurrency(purchaseOrder.total_amount)}</div>
                                    <div className="text-sm text-muted-foreground">Total Amount</div>
                                </div>
                            </div>
                            <div className="flex items-center gap-2 p-3 bg-muted rounded-lg">
                                <span className="h-5 w-5 text-green-600 font-bold">₱</span>
                                <div>
                                    <div className="font-medium text-green-700 dark:text-green-400">{formatCurrency(purchaseOrder.amount_paid ?? 0)}</div>
                                    <div className="text-sm text-muted-foreground">Amount Paid</div>
                                </div>
                            </div>
                            <div className="flex items-center gap-2 p-3 bg-muted rounded-lg">
                                <span className="h-5 w-5 text-red-600 font-bold">₱</span>
                                <div>
                                    <div className="font-medium text-red-700 dark:text-red-400">{formatCurrency(purchaseOrder.outstanding_balance ?? 0)}</div>
                                    <div className="text-sm text-muted-foreground">Outstanding Balance</div>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Payment History */}
                    <div className="space-y-2">
                        <h4 className="text-sm font-medium text-muted-foreground">Payment History</h4>
                        {purchaseOrder.payments && purchaseOrder.payments.length > 0 ? (
                            <div className="space-y-2">
                                {purchaseOrder.payments.map((payment) => (
                                    <div key={payment.id} className="p-3 bg-muted rounded-lg text-sm border">
                                         <div className="flex flex-col sm:flex-row sm:justify-between items-start gap-1 mb-1">
                                            <div className="font-medium text-green-700 dark:text-green-400">
                                                ₱{formatCurrency(payment.amount).replace('₱', '')}
                                            </div>
                                            <div className="text-xs text-muted-foreground">
                                                {new Date(payment.created_at).toLocaleString()}
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-2 mb-1">
                                            <Badge variant="outline" className="capitalize text-xs">
                                                {payment.payment_method}
                                            </Badge>
                                        </div>
                                        {payment.payment_method === 'gcash' && (
                                         <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 mt-2 text-xs bg-white p-2 rounded border border-blue-100 dark:bg-gray-900 dark:border-blue-900/40">
                                                <div><span className="text-muted-foreground">Ref No:</span> {payment.gcash_reference}</div>
                                                <div><span className="text-muted-foreground">Phone:</span> {payment.gcash_phone}</div>
                                                <div><span className="text-muted-foreground">Time:</span> {payment.gcash_time}</div>
                                            </div>
                                        )}
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <div className="p-4 bg-muted rounded-lg text-sm text-center text-muted-foreground italic border">
                                No payments recorded yet. Receive items and add payment to see them here.
                            </div>
                        )}
                    </div>

                    {/* Notes */}
                    {purchaseOrder.notes && (
                        <div className="space-y-2">
                            <h4 className="text-sm font-medium text-muted-foreground">Notes</h4>
                            <div className="p-3 bg-muted rounded-lg">
                                <p className="text-sm">{purchaseOrder.notes}</p>
                            </div>
                        </div>
                    )}
                </div>

                <DialogFooter className="flex-col-reverse sm:flex-row gap-2">
                    <Button variant="outline" onClick={() => onOpenChange(false)}>
                        Close
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
