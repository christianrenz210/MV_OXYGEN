import { useState, useEffect } from 'react';
import { router } from '@inertiajs/react';
import { GcashPaymentField } from '@/components/gcash-payment-field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CheckCircle, AlertCircle, Banknote, Smartphone } from 'lucide-react';

interface PurchaseOrder {
    id: number;
    po_number: string;
    supplier_name: string;
    supplier_gcash_name?: string | null;
    supplier_gcash_number?: string | null;
    supplier_gcash_qr?: string | null;
    total_amount: number;
    status: string;
    payment_method?: string;
    payment_status?: string;
    amount_paid?: number;
    outstanding_balance?: number;
    items_count: number;
    received_count: number;
}

interface MarkReceivedDialogProps {
    purchaseOrder: PurchaseOrder | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

export default function MarkReceivedDialog({ purchaseOrder, open, onOpenChange }: MarkReceivedDialogProps) {
    const [paymentStatus, setPaymentStatus] = useState<'unpaid' | 'partial_paid' | 'paid'>('unpaid');
    const [amount, setAmount] = useState<string>('');
    const [paymentMethod, setPaymentMethod] = useState<'cash' | 'gcash'>('cash');
    const [gcashReference, setGcashReference] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const outstanding = purchaseOrder?.outstanding_balance ?? purchaseOrder?.total_amount ?? 0;

    useEffect(() => {
        if (purchaseOrder) {
            setPaymentStatus((purchaseOrder.payment_status as any) || 'unpaid');
            setAmount('');
            setPaymentMethod('cash');
            setGcashReference('');
            setError(null);
        }
    }, [purchaseOrder, open]);

    if (!purchaseOrder) return null;

    const remaining = purchaseOrder.items_count - purchaseOrder.received_count;

    const formatCurrency = (value: number) =>
        new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', minimumFractionDigits: 2 }).format(value);

    const handleStatusChange = (value: string) => {
        setPaymentStatus(value as any);
        if (value === 'paid') {
            setAmount(String(outstanding));
        } else if (value === 'unpaid') {
            setAmount('');
        }
    };

    const handleSubmit = () => {
        setError(null);

        if (paymentStatus === 'partial_paid' && (parseFloat(amount) || 0) <= 0) {
            setError('Please enter the amount paid.');
            return;
        }

        if (paymentMethod === 'gcash' && paymentStatus !== 'unpaid' && !gcashReference.trim()) {
            setError('Upload the GCash receipt so the reference number can be verified.');
            return;
        }

        setSubmitting(true);
        router.post(
            `/purchase-order/${purchaseOrder.id}/mark-received`,
            {
                payment_status: paymentStatus,
                amount: paymentStatus !== 'unpaid' ? parseFloat(amount) || 0 : null,
                payment_method: paymentStatus !== 'unpaid' ? paymentMethod : null,
                gcash_reference: paymentMethod === 'gcash' ? gcashReference : null,
            },
            {
                preserveScroll: true,
                onSuccess: () => {
                    setSubmitting(false);
                    onOpenChange(false);
                },
                onError: (errors) => {
                    setSubmitting(false);
                    setError(Object.values(errors).join(' ') || 'Failed to mark order as received.');
                },
            }
        );
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-[550px]">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <CheckCircle className="h-5 w-5 text-green-600" />
                        Mark as Fully Received
                    </DialogTitle>
                    <DialogDescription>Confirm the order is fully received and record any payment.</DialogDescription>
                </DialogHeader>

                <div className="space-y-4">
                    <div className="rounded-lg border bg-muted/30 p-4 space-y-2">
                        <div className="flex justify-between">
                            <span className="text-sm text-muted-foreground">PO Number:</span>
                            <span className="text-sm font-medium">{purchaseOrder.po_number}</span>
                        </div>
                        <div className="flex justify-between">
                            <span className="text-sm text-muted-foreground">Supplier:</span>
                            <span className="text-sm font-medium">{purchaseOrder.supplier_name}</span>
                        </div>
                        <div className="flex justify-between">
                            <span className="text-sm text-muted-foreground">Items to Receive:</span>
                            <span className="text-sm font-medium">{remaining} of {purchaseOrder.items_count}</span>
                        </div>
                        <div className="flex justify-between border-t pt-2">
                            <span className="text-sm font-semibold">Total Amount:</span>
                            <span className="text-base font-bold text-green-700 dark:text-green-400">{formatCurrency(purchaseOrder.total_amount)}</span>
                        </div>
                        <div className="flex justify-between">
                            <span className="text-sm text-muted-foreground">Outstanding Balance:</span>
                            <span className="text-sm font-semibold text-red-600 dark:text-red-400">{formatCurrency(outstanding)}</span>
                        </div>
                    </div>

                    <div className="space-y-2">
                        <Label>Payment Status</Label>
                        <Select value={paymentStatus} onValueChange={handleStatusChange}>
                            <SelectTrigger>
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="paid">
                                    <div className="flex items-center gap-2">
                                        <span className="w-2 h-2 rounded-full bg-green-500" />
                                        Fully Paid
                                    </div>
                                </SelectItem>
                                <SelectItem value="partial_paid">
                                    <div className="flex items-center gap-2">
                                        <span className="w-2 h-2 rounded-full bg-yellow-500" />
                                        Partially Paid
                                    </div>
                                </SelectItem>
                                <SelectItem value="unpaid">
                                    <div className="flex items-center gap-2">
                                        <span className="w-2 h-2 rounded-full bg-red-500" />
                                        Unpaid
                                    </div>
                                </SelectItem>
                            </SelectContent>
                        </Select>
                    </div>

                    {paymentStatus !== 'unpaid' && (
                        <div className="space-y-3">
                            <div className="space-y-1">
                                <Label>Amount Paid</Label>
                                <div className="relative max-w-[200px]">
                                    <span className="absolute left-3 top-2 text-sm text-muted-foreground">₱</span>
                                    <Input
                                        type="number"
                                        min={0.01}
                                        step={0.01}
                                        value={amount}
                                        onChange={(e) => setAmount(e.target.value)}
                                        className="pl-7 h-9"
                                        placeholder="0.00"
                                    />
                                </div>
                            </div>

                            <div className="space-y-1">
                                <Label>Payment Method</Label>
                                <div className="flex gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setPaymentMethod('cash')}
                                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md border text-sm font-medium transition-colors ${
                                            paymentMethod === 'cash'
                                                ? 'bg-blue-600 text-white border-blue-600'
                                                : 'bg-white text-gray-700 border-gray-300 hover:border-blue-400 dark:bg-gray-900 dark:text-gray-300 dark:border-gray-600 dark:hover:border-blue-500'
                                        }`}
                                    >
                                        <Banknote className="h-4 w-4" />
                                        Cash
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setPaymentMethod('gcash')}
                                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md border text-sm font-medium transition-colors ${
                                            paymentMethod === 'gcash'
                                                ? 'bg-blue-600 text-white border-blue-600'
                                                : 'bg-white text-gray-700 border-gray-300 hover:border-blue-400 dark:bg-gray-900 dark:text-gray-300 dark:border-gray-600 dark:hover:border-blue-500'
                                        }`}
                                    >
                                        <Smartphone className="h-4 w-4" />
                                        GCash
                                    </button>
                                </div>
                            </div>

                            {paymentMethod === 'gcash' && (
                                <GcashPaymentField
                                    mode="record"
                                    audience="staff"
                                    amount={parseFloat(amount) || 0}
                                    value={gcashReference}
                                    onChange={setGcashReference}
                                    merchantKeywords={[purchaseOrder.supplier_gcash_name, purchaseOrder.supplier_name].filter((n): n is string => Boolean(n))}
                                    enforceMerchant={false}
                                    payee={{
                                        name: purchaseOrder.supplier_gcash_name || purchaseOrder.supplier_name,
                                        qrDataUrl: purchaseOrder.supplier_gcash_qr,
                                        gcashNumber: purchaseOrder.supplier_gcash_number,
                                    }}
                                />
                            )}
                        </div>
                    )}

                    {error && (
                        <div className="rounded-md border border-red-200 bg-red-50 p-3 flex gap-2 items-start dark:bg-red-900/20 dark:border-red-800">
                            <AlertCircle className="h-4 w-4 text-red-600 mt-0.5 flex-shrink-0 dark:text-red-400" />
                            <p className="text-sm text-red-700 dark:text-red-300">{error}</p>
                        </div>
                    )}
                </div>

                <DialogFooter>
                    <Button variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
                        Cancel
                    </Button>
                    <Button
                        onClick={handleSubmit}
                        disabled={submitting}
                        className="bg-green-600 hover:bg-green-700"
                    >
                        {submitting ? 'Processing...' : 'Confirm & Mark Received'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
