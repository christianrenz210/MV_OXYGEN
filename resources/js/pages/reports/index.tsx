import AppLayout from '@/layouts/app-layout';
import React, { useState } from 'react';
import { Head, router } from '@inertiajs/react';
import { BreadcrumbItem } from '@/types';
import { ResponsiveContainer, AreaChart, Area, BarChart, Bar, XAxis, YAxis, Tooltip, Cell, PieChart, Pie, Legend } from 'recharts';
import { ChevronLeft, ChevronRight, Download } from 'lucide-react';
import { showAlert } from '@/lib/toast';

interface ChartData {
    label: string;
    rentals: number;
    sales: number;
}

interface CylinderData {
    name: string;
    quantity: number;
    color: string;
}

interface PaymentChartRow {
    label: string;
    cash: number;
    gcash: number;
    total: number;
}

interface PaymentTableRow {
    period: string;
    full_date?: string;
    type: string;
    customer_name: string;
    method: string;
    payment_type: string;
    amount: number;
}

interface OutstandingTableRow {
    customer_name: string;
    total_amount: number;
    amount_paid: number;
    outstanding_balance: number;
    payment_status: string;
    full_date: string;
}

interface OutstandingChartRow {
    label: string;
    count: number;
    amount: number;
}

interface InventoryTableRow {
    tank_type: string;
    quantity: number;
    price: number;
    status: string;
    low_stock: string;
}

interface SupplierChartRow {
    label: string;
    ordered: number;
    paid: number;
    outstanding: number;
}

interface SupplierTableRow {
    period: string;
    full_date?: string;
    supplier_name: string;
    status: string;
    payment_status: string;
    total_amount: number;
    amount_paid: number;
    outstanding_balance: number;
}

interface SupplierSummaryRow {
    supplier_name: string;
    order_count: number;
    total_amount: number;
    amount_paid: number;
    outstanding_balance: number;
}

interface DeliveryChartRow {
    label: string;
    pending: number;
    approved: number;
    preparing: number;
    in_transit: number;
    delivered: number;
    completed: number;
    rejected: number;
    canceled: number;
}

interface DeliveryTableRow {
    period: string;
    full_date: string;
    customer_name: string;
    tracking_number: string;
    status: string;
    status_label: string;
}

interface DeliveryStatusTotal {
    status: string;
    label: string;
    count: number;
}

interface Props {
    chartData: ChartData[];
    tableData: Array<{
        period: string;
        full_date?: string;
        type: string;
        customer_name: string;
        amount: number;
        tank_type: string;
    }>;
    totalRentals: number;
    totalSales: number;
    currentPeriodRentals: number;
    currentPeriodSales: number;
    cylinderDistribution: CylinderData[];
    currentPeriod: 'daily' | 'weekly' | 'monthly';
    comparisonData?: any;
    compareMode: 'none' | 'today' | 'custom' | 'last30';
    comparisonChartData?: ChartData[];

    // Payment Report
    paymentChartData: PaymentChartRow[];
    paymentTableData: PaymentTableRow[];
    totalPaymentsCollected: number;
    currentPeriodPayments: number;
    totalCashPayments: number;
    totalGcashPayments: number;

    // Outstanding Balance Report
    outstandingTableData: OutstandingTableRow[];
    outstandingChartData: OutstandingChartRow[];
    totalOutstandingBalance: number;
    outstandingCount: number;
    averageOutstandingBalance: number;

    // Inventory Report
    inventoryTableData: InventoryTableRow[];
    lowStockCount: number;
    totalInventoryValue: number;

    // Supplier / Purchase Report
    supplierChartData: SupplierChartRow[];
    supplierTableData: SupplierTableRow[];
    supplierSummary: SupplierSummaryRow[];
    totalPurchaseOrders: number;
    totalPurchaseAmount: number;
    totalPurchasePaid: number;
    totalPurchaseOutstanding: number;
    currentPeriodPurchaseAmount: number;

    // Delivery Report
    deliveryChartData: DeliveryChartRow[];
    deliveryTableData: DeliveryTableRow[];
    deliveryStatusTotals: DeliveryStatusTotal[];
    totalDeliveries: number;
    currentPeriodDeliveries: number;
}

export default function Reports({
    chartData,
    tableData,
    totalRentals,
    totalSales,
    currentPeriodRentals,
    currentPeriodSales,
    cylinderDistribution,
    currentPeriod,
    comparisonData,
    compareMode,
    comparisonChartData,
    paymentChartData,
    paymentTableData,
    totalPaymentsCollected,
    currentPeriodPayments,
    totalCashPayments,
    totalGcashPayments,
    outstandingTableData,
    outstandingChartData,
    totalOutstandingBalance,
    outstandingCount,
    averageOutstandingBalance,
    inventoryTableData,
    lowStockCount,
    totalInventoryValue,
    supplierChartData,
    supplierTableData,
    supplierSummary,
    totalPurchaseOrders,
    totalPurchaseAmount,
    totalPurchasePaid,
    totalPurchaseOutstanding,
    currentPeriodPurchaseAmount,
    deliveryChartData,
    deliveryTableData,
    deliveryStatusTotals,
    totalDeliveries,
    currentPeriodDeliveries,
}: Props) {
    const [currentChart, setCurrentChart] = useState(0);
    const [currentPage, setCurrentPage] = useState(1);
    const [customStartDate, setCustomStartDate] = useState('');
    const [customEndDate, setCustomEndDate] = useState('');
    const itemsPerPage = 10;

    // Alert modal state
    // Custom range modal state
    const [isCustomModalOpen, setIsCustomModalOpen] = useState(false);

    const handleApplyCustomRange = () => {
        if (customStartDate && customEndDate) {
            setIsCustomModalOpen(false);
            router.get('/reports', {
                period: currentPeriod,
                compare: 'custom',
                start_date: customStartDate,
                end_date: customEndDate,
            });
        } else {
            showAlert('Error', 'Please select both start and end dates', 'warning');
        }
    };

    const formatCurrency = (value: number) => {
        return new Intl.NumberFormat('en-PH', {
            style: 'currency',
            currency: 'PHP',
            minimumFractionDigits: 2
        }).format(value);
    };

    const exportToCSV = (data: any[], filename: string) => {
        if (data.length === 0) {
            showAlert('Error', 'No data available to export', 'error');
            return;
        }

        // Convert data to CSV format
        const csvContent = convertToCSV(data);
        
        // Create blob and download
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement('a');
        const url = URL.createObjectURL(blob);
        
        link.setAttribute('href', url);
        link.setAttribute('download', `${filename}.csv`);
        link.style.visibility = 'hidden';
        
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        
        // Clean up
        URL.revokeObjectURL(url);
    };

    const convertToCSV = (data: any[]): string => {
        if (data.length === 0) return '';
        
        // Get headers from first object
        const headers = Object.keys(data[0]);
        
        // Create CSV content
        const csvContent = [
            headers.join(','),
            ...data.map(row => 
                headers.map(header => {
                    const value = row[header];
                    // Handle values that might contain commas or quotes
                    const escapedValue = typeof value === 'string' && (value.includes(',') || value.includes('"')) 
                        ? `"${value.replace(/"/g, '""')}"` 
                        : value;
                    return escapedValue;
                }).join(',')
            )
        ].join('\n');
        
        return csvContent;
    };

    const exportRentalsData = () => {
        const rentalsData = tableData
            .filter(item => item.type === 'rental')
            .map(item => ({
                'Period/Date': currentPeriod === 'monthly' ? item.full_date : item.period,
                'Customer Name': item.customer_name,
                'Tank Type': item.tank_type,
                'Amount': formatCurrency(item.amount)
            }));
        
        exportToCSV(rentalsData, `rentals_report_${currentPeriod}_${new Date().toISOString().split('T')[0]}`);
    };

    const exportSalesData = () => {
        const salesData = tableData
            .filter(item => item.type === 'sale')
            .map(item => ({
                'Date': currentPeriod === 'monthly' ? item.full_date : item.period,
                'Customer Name': item.customer_name,
                'Tank Type': item.tank_type,
                'Amount': formatCurrency(item.amount)
            }));
        
        exportToCSV(salesData, `sales_report_${currentPeriod}_${new Date().toISOString().split('T')[0]}`);
    };

    const exportCylindersData = () => {
        exportToCSV(cylinderDistribution.map(item => ({
            'Tank Type': item.name,
            'Quantity': item.quantity,
            'Color': item.color
        })), `cylinder_distribution_${new Date().toISOString().split('T')[0]}`);
    };

    const totalCylinders = cylinderDistribution.reduce((sum, item) => sum + item.quantity, 0);

    const exportInventoryData = () => {
        exportToCSV(inventoryTableData.map(item => ({
            'Tank Type': item.tank_type,
            'Quantity': item.quantity,
            'Price': formatCurrency(item.price),
            'Status': item.status,
            'Low Stock': item.low_stock,
        })), `inventory_report_${new Date().toISOString().split('T')[0]}`);
    };

    const exportPaymentsData = () => {
        exportToCSV(paymentTableData.map(item => ({
            'Period/Date': currentPeriod === 'monthly' ? item.full_date : item.period,
            'Type': item.type === 'sale_payment' ? 'Sale' : 'Deposit',
            'Customer Name': item.customer_name,
            'Method': item.method,
            'Payment Type': item.payment_type,
            'Amount': formatCurrency(item.amount),
        })), `payment_report_${currentPeriod}_${new Date().toISOString().split('T')[0]}`);
    };

    const exportOutstandingData = () => {
        exportToCSV(outstandingTableData.map(item => ({
            'Date': item.full_date,
            'Customer Name': item.customer_name,
            'Total Amount': formatCurrency(item.total_amount),
            'Amount Paid': formatCurrency(item.amount_paid),
            'Outstanding Balance': formatCurrency(item.outstanding_balance),
            'Payment Status': item.payment_status,
        })), `outstanding_balance_report_${new Date().toISOString().split('T')[0]}`);
    };

    const exportSupplierData = () => {
        exportToCSV(supplierTableData.map(item => ({
            'Period/Date': currentPeriod === 'monthly' ? item.full_date : item.period,
            'Supplier': item.supplier_name,
            'Status': item.status,
            'Payment Status': item.payment_status,
            'Total Amount': formatCurrency(item.total_amount),
            'Amount Paid': formatCurrency(item.amount_paid),
            'Outstanding Balance': formatCurrency(item.outstanding_balance),
        })), `supplier_purchase_report_${currentPeriod}_${new Date().toISOString().split('T')[0]}`);
    };

    const exportDeliveryData = () => {
        exportToCSV(deliveryTableData.map(item => ({
            'Period/Date': currentPeriod === 'monthly' ? item.full_date : item.period,
            'Customer Name': item.customer_name,
            'Tracking Number': item.tracking_number,
            'Status': item.status_label,
        })), `delivery_report_${currentPeriod}_${new Date().toISOString().split('T')[0]}`);
    };

    const charts = [
        {
            id: 'rentals',
            title: `${currentPeriod === 'daily' ? 'Daily' : currentPeriod === 'weekly' ? 'Weekly' : 'Monthly'} Rentals`,
            component: (
                <div>
                    <div style={{ height: '400px' }}>
                        <ResponsiveContainer width="100%" height="100%">
                            <AreaChart data={compareMode !== 'none' && comparisonChartData ? comparisonChartData : chartData} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
                                <defs>
                                    <linearGradient id="colorRentals" x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3}/>
                                        <stop offset="95%" stopColor="#3b82f6" stopOpacity={0}/>
                                    </linearGradient>
                                </defs>
                                <XAxis dataKey="label" />
                                <YAxis />
                                <Tooltip />
                                <Area 
                                    type="monotone" 
                                    dataKey="rentals" 
                                    stroke="#3b82f6" 
                                    strokeWidth={3}
                                    fillOpacity={1} 
                                    fill="url(#colorRentals)" 
                                />
                            </AreaChart>
                        </ResponsiveContainer>
                    </div>
                    <div className="mt-6 flex flex-col items-center">
                        <div className="overflow-x-auto w-full max-w-4xl">
                            <table className="w-full text-sm text-center">
                                <thead>
                                    <tr className="border-b border-gray-200 dark:border-gray-700">
                                        <th className="text-center py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">
                                            {currentPeriod === 'monthly' ? 'Date' : 'Period'}
                                        </th>
                                        <th className="text-center py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Customer Name</th>
                                        <th className="text-center py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Tank Type</th>
                                        <th className="text-center py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Amount</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {tableData
                                        .filter(item => item.type === 'rental')
                                        .slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage)
                                        .map((item, index) => (
                                            <tr key={index} className="border-b border-gray-100 dark:border-gray-700">
                                                <td className="py-3 px-4 text-gray-800 dark:text-gray-100 text-center">
                                                    {currentPeriod === 'monthly' ? item.full_date : item.period}
                                                </td>
                                                <td className="py-3 px-4 text-gray-800 dark:text-gray-100 text-center">{item.customer_name}</td>
                                                <td className="py-3 px-4 text-gray-800 dark:text-gray-100 text-center">{item.tank_type}</td>
                                                <td className="py-3 px-4 text-gray-800 dark:text-gray-100 text-center">{formatCurrency(item.amount)}</td>
                                            </tr>
                                        ))}
                                </tbody>
                            </table>
                        </div>
                        <div className="flex items-center justify-center gap-4 mt-4">
                            <button
                                onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                                disabled={currentPage === 1}
                                className="px-3 py-1 bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 rounded hover:bg-gray-300 dark:hover:bg-gray-600 disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                Previous
                            </button>
                            <span className="text-sm text-gray-600 dark:text-gray-400">
                                Page {currentPage} of {Math.ceil(tableData.filter(item => item.type === 'rental').length / itemsPerPage)}
                            </span>
                            <button
                                onClick={() => setCurrentPage(prev => Math.min(Math.ceil(tableData.filter(item => item.type === 'rental').length / itemsPerPage), prev + 1))}
                                disabled={currentPage >= Math.ceil(tableData.filter(item => item.type === 'rental').length / itemsPerPage)}
                                className="px-3 py-1 bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 rounded hover:bg-gray-300 dark:hover:bg-gray-600 disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                Next
                            </button>
                        </div>
                        <div className="flex justify-end mt-4">
                            <button
                                onClick={exportRentalsData}
                                className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors"
                            >
                                <Download className="w-4 h-4" />
                                Export Rentals
                            </button>
                        </div>
                    </div>
                </div>
            )
        },
        {
            id: 'sales',
            title: `${currentPeriod === 'daily' ? 'Daily' : currentPeriod === 'weekly' ? 'Weekly' : 'Monthly'} Sales`,
            component: (
                <div>
                    <div style={{ height: '400px' }}>
                        <ResponsiveContainer width="100%" height="100%">
                            <AreaChart data={compareMode !== 'none' && comparisonChartData ? comparisonChartData : chartData} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
                                <defs>
                                    <linearGradient id="colorSales" x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="5%" stopColor="#22c55e" stopOpacity={0.3}/>
                                        <stop offset="95%" stopColor="#22c55e" stopOpacity={0}/>
                                    </linearGradient>
                                </defs>
                                <XAxis dataKey="label" />
                                <YAxis />
                                <Tooltip 
                                    formatter={(value) => formatCurrency(Number(value))}
                                />
                                <Area 
                                    type="monotone" 
                                    dataKey="sales" 
                                    stroke="#22c55e" 
                                    strokeWidth={3}
                                    fillOpacity={1} 
                                    fill="url(#colorSales)" 
                                />
                            </AreaChart>
                        </ResponsiveContainer>
                    </div>
                    <div className="mt-6 flex flex-col items-center">
                        <div className="overflow-x-auto w-full max-w-4xl">
                            <table className="w-full text-sm text-center">
                                <thead>
                                    <tr className="border-b border-gray-200 dark:border-gray-700">
                                        <th className="text-center py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">
                                            {currentPeriod === 'monthly' ? 'Date' : 'Period'}
                                        </th>
                                        <th className="text-center py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Customer Name</th>
                                        <th className="text-center py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Tank Type</th>
                                        <th className="text-center py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Amount</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {tableData
                                        .filter(item => item.type === 'sale')
                                        .slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage)
                                        .map((item, index) => (
                                            <tr key={index} className="border-b border-gray-100 dark:border-gray-700">
                                                <td className="py-3 px-4 text-gray-800 dark:text-gray-100 text-center">
                                                    {currentPeriod === 'monthly' ? item.full_date : item.period}
                                                </td>
                                                <td className="py-3 px-4 text-gray-800 dark:text-gray-100 text-center">{item.customer_name}</td>
                                                <td className="py-3 px-4 text-gray-800 dark:text-gray-100 text-center">{item.tank_type}</td>
                                                <td className="py-3 px-4 text-gray-800 dark:text-gray-100 text-center">{formatCurrency(item.amount)}</td>
                                            </tr>
                                        ))}
                                </tbody>
                            </table>
                        </div>
                        <div className="flex items-center justify-center gap-4 mt-4">
                            <button
                                onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                                disabled={currentPage === 1}
                                className="px-3 py-1 bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 rounded hover:bg-gray-300 dark:hover:bg-gray-600 disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                Previous
                            </button>
                            <span className="text-sm text-gray-600 dark:text-gray-400">
                                Page {currentPage} of {Math.ceil(tableData.filter(item => item.type === 'sale').length / itemsPerPage)}
                            </span>
                            <button
                                onClick={() => setCurrentPage(prev => Math.min(Math.ceil(tableData.filter(item => item.type === 'sale').length / itemsPerPage), prev + 1))}
                                disabled={currentPage >= Math.ceil(tableData.filter(item => item.type === 'sale').length / itemsPerPage)}
                                className="px-3 py-1 bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 rounded hover:bg-gray-300 dark:hover:bg-gray-600 disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                Next
                            </button>
                        </div>
                        <div className="flex justify-end mt-4">
                            <button
                                onClick={exportSalesData}
                                className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors"
                            >
                                <Download className="w-4 h-4" />
                                Export Sales
                            </button>
                        </div>
                    </div>
                </div>
            )
        },
        {
            id: 'inventory',
            title: 'Inventory Report',
            component: (
                <div className="space-y-6">
                    <div className="grid gap-6 lg:grid-cols-[2fr_3fr]">
                        <div className="flex items-center justify-center">
                            <ResponsiveContainer width="100%" height={360}>
                                <PieChart>
                                    <Pie
                                        data={cylinderDistribution}
                                        dataKey="quantity"
                                        nameKey="name"
                                        innerRadius={70}
                                        outerRadius={130}
                                        paddingAngle={4}
                                        label={({ percent }) => `${((percent ?? 0) * 100).toFixed(0)}%`}
                                    >
                                        {cylinderDistribution.map((entry, index) => (
                                            <Cell key={`cell-${index}`} fill={entry.color} />
                                        ))}
                                    </Pie>
                                    <Tooltip formatter={(value, _name, payload) => [`${value} units`, payload?.payload?.name ?? 'Tank Type']} />
                                    <Legend verticalAlign="bottom" height={36} />
                                </PieChart>
                            </ResponsiveContainer>
                        </div>
                        <div className="flex flex-col justify-center gap-4 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-6 shadow-sm">
                            <div>
                                <p className="text-sm font-medium text-gray-500 dark:text-gray-400">Total Cylinders Tracked</p>
                                <p className="mt-1 text-3xl font-bold text-gray-900 dark:text-gray-100">{totalCylinders.toLocaleString()}</p>
                                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Breakdown by tank type shown in the chart.</p>
                            </div>
                            <div className="space-y-3">
                                {cylinderDistribution.map((item, index) => {
                                    const percent = totalCylinders > 0 ? (item.quantity / totalCylinders) * 100 : 0;
                                    return (
                                        <div key={index} className="rounded-lg border border-gray-200 dark:border-gray-700 p-4">
                                            <div className="flex items-center justify-between">
                                                <div className="flex items-center gap-2">
                                                    <span className="inline-flex h-3 w-3 rounded-full" style={{ backgroundColor: item.color }}></span>
                                                    <span className="text-sm font-semibold text-gray-800 dark:text-gray-100">{item.name}</span>
                                                </div>
                                                <span className="text-sm font-bold text-gray-900 dark:text-gray-100">{item.quantity.toLocaleString()} units</span>
                                            </div>
                                            <div className="mt-3 h-2 w-full rounded-full bg-gray-200 dark:bg-gray-700">
                                                <div
                                                    className="h-full rounded-full"
                                                    style={{ width: `${percent}%`, backgroundColor: item.color }}
                                                ></div>
                                            </div>
                                            <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">{percent.toFixed(1)}% of total inventory</p>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    </div>
                    <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-6 shadow-sm">
                        <h3 className="mb-4 text-sm font-semibold text-gray-800 dark:text-gray-100">Current Stock by Tank Type</h3>
                        <div className="overflow-x-auto">
                            <table className="w-full text-sm text-center">
                                <thead>
                                    <tr className="border-b border-gray-200 dark:border-gray-700">
                                        <th className="text-center py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Tank Type</th>
                                        <th className="text-center py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Quantity</th>
                                        <th className="text-center py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Price</th>
                                        <th className="text-center py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Status</th>
                                        <th className="text-center py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Low Stock</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {inventoryTableData.map((item, index) => (
                                        <tr key={index} className="border-b border-gray-100 dark:border-gray-700">
                                            <td className="py-3 px-4 text-gray-800 dark:text-gray-100">{item.tank_type}</td>
                                            <td className="py-3 px-4 text-gray-800 dark:text-gray-100">{item.quantity}</td>
                                            <td className="py-3 px-4 text-gray-800 dark:text-gray-100">{formatCurrency(item.price)}</td>
                                            <td className="py-3 px-4 text-gray-800 dark:text-gray-100 capitalize">{item.status}</td>
                                            <td className="py-3 px-4">
                                                {item.low_stock === 'Yes' ? (
                                                    <span className="px-2 py-1 text-xs rounded-full bg-red-100 dark:bg-red-900/40 text-red-800 dark:text-red-300">Low Stock</span>
                                                ) : (
                                                    <span className="px-2 py-1 text-xs rounded-full bg-green-100 dark:bg-green-900/40 text-green-800 dark:text-green-300">OK</span>
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                    {inventoryTableData.length === 0 && (
                                        <tr>
                                            <td colSpan={5} className="py-6 text-center text-gray-500 dark:text-gray-400">No inventory records found.</td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                        <div className="flex w-full justify-end mt-4">
                            <button
                                onClick={exportInventoryData}
                                className="flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-green-700"
                            >
                                <Download className="h-4 w-4" />
                                Export Inventory
                            </button>
                        </div>
                    </div>
                </div>
            )
        },
        {
            id: 'payments',
            title: `${currentPeriod === 'daily' ? 'Daily' : currentPeriod === 'weekly' ? 'Weekly' : 'Monthly'} Payment Report`,
            component: (
                <div>
                    <div style={{ height: '400px' }}>
                        <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={paymentChartData} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
                                <XAxis dataKey="label" />
                                <YAxis />
                                <Tooltip formatter={(value) => formatCurrency(Number(value))} />
                                <Legend />
                                <Bar dataKey="cash" name="Cash" fill="#22c55e" />
                                <Bar dataKey="gcash" name="GCash" fill="#3b82f6" />
                            </BarChart>
                        </ResponsiveContainer>
                    </div>
                    <div className="mt-6 flex flex-col items-center">
                        <div className="overflow-x-auto w-full max-w-4xl">
                            <table className="w-full text-sm text-center">
                                <thead>
                                    <tr className="border-b border-gray-200 dark:border-gray-700">
                                        <th className="text-center py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">
                                            {currentPeriod === 'monthly' ? 'Date' : 'Period'}
                                        </th>
                                        <th className="text-center py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Customer Name</th>
                                        <th className="text-center py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Method</th>
                                        <th className="text-center py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Payment Type</th>
                                        <th className="text-center py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Amount</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {paymentTableData
                                        .slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage)
                                        .map((item, index) => (
                                            <tr key={index} className="border-b border-gray-100 dark:border-gray-700">
                                                <td className="py-3 px-4 text-gray-800 dark:text-gray-100">
                                                    {currentPeriod === 'monthly' ? item.full_date : item.period}
                                                </td>
                                                <td className="py-3 px-4 text-gray-800 dark:text-gray-100">{item.customer_name}</td>
                                                <td className="py-3 px-4 text-gray-800 dark:text-gray-100 uppercase">{item.method}</td>
                                                <td className="py-3 px-4 text-gray-800 dark:text-gray-100 capitalize">{item.payment_type}</td>
                                                <td className="py-3 px-4 text-gray-800 dark:text-gray-100">{formatCurrency(item.amount)}</td>
                                            </tr>
                                        ))}
                                    {paymentTableData.length === 0 && (
                                        <tr>
                                            <td colSpan={5} className="py-6 text-center text-gray-500 dark:text-gray-400">No payments recorded for this period.</td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                        <div className="flex justify-end mt-4 w-full max-w-4xl">
                            <button
                                onClick={exportPaymentsData}
                                className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors"
                            >
                                <Download className="w-4 h-4" />
                                Export Payments
                            </button>
                        </div>
                    </div>
                </div>
            )
        },
        {
            id: 'outstanding',
            title: 'Outstanding Balance Report',
            component: (
                <div>
                    <div style={{ height: '300px' }}>
                        <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={outstandingChartData} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
                                <XAxis dataKey="label" />
                                <YAxis />
                                <Tooltip formatter={(value) => formatCurrency(Number(value))} />
                                <Legend />
                                <Bar dataKey="amount" name="Outstanding Amount" fill="#ef4444" />
                            </BarChart>
                        </ResponsiveContainer>
                    </div>
                    <div className="mt-6 flex flex-col items-center">
                        <div className="overflow-x-auto w-full max-w-5xl">
                            <table className="w-full text-sm text-center">
                                <thead>
                                    <tr className="border-b border-gray-200 dark:border-gray-700">
                                        <th className="text-center py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Date</th>
                                        <th className="text-center py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Customer Name</th>
                                        <th className="text-center py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Total Amount</th>
                                        <th className="text-center py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Amount Paid</th>
                                        <th className="text-center py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Outstanding Balance</th>
                                        <th className="text-center py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Status</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {outstandingTableData
                                        .slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage)
                                        .map((item, index) => (
                                            <tr key={index} className="border-b border-gray-100 dark:border-gray-700">
                                                <td className="py-3 px-4 text-gray-800 dark:text-gray-100">{item.full_date}</td>
                                                <td className="py-3 px-4 text-gray-800 dark:text-gray-100">{item.customer_name}</td>
                                                <td className="py-3 px-4 text-gray-800 dark:text-gray-100">{formatCurrency(item.total_amount)}</td>
                                                <td className="py-3 px-4 text-gray-800 dark:text-gray-100">{formatCurrency(item.amount_paid)}</td>
                                                <td className="py-3 px-4 font-semibold text-red-600 dark:text-red-400">{formatCurrency(item.outstanding_balance)}</td>
                                                <td className="py-3 px-4 text-gray-800 dark:text-gray-100 capitalize">{item.payment_status.replace(/_/g, ' ')}</td>
                                            </tr>
                                        ))}
                                    {outstandingTableData.length === 0 && (
                                        <tr>
                                            <td colSpan={6} className="py-6 text-center text-gray-500 dark:text-gray-400">No outstanding balances — everything is fully paid.</td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                        <div className="flex justify-end mt-4 w-full max-w-5xl">
                            <button
                                onClick={exportOutstandingData}
                                className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors"
                            >
                                <Download className="w-4 h-4" />
                                Export Outstanding Balances
                            </button>
                        </div>
                    </div>
                </div>
            )
        },
        {
            id: 'supplier',
            title: `${currentPeriod === 'daily' ? 'Daily' : currentPeriod === 'weekly' ? 'Weekly' : 'Monthly'} Supplier / Purchase Report`,
            component: (
                <div>
                    <div style={{ height: '400px' }}>
                        <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={supplierChartData} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
                                <XAxis dataKey="label" />
                                <YAxis />
                                <Tooltip formatter={(value) => formatCurrency(Number(value))} />
                                <Legend />
                                <Bar dataKey="ordered" name="Ordered" fill="#3b82f6" />
                                <Bar dataKey="paid" name="Paid" fill="#22c55e" />
                                <Bar dataKey="outstanding" name="Outstanding" fill="#ef4444" />
                            </BarChart>
                        </ResponsiveContainer>
                    </div>
                    <div className="mt-6 grid gap-6 lg:grid-cols-2">
                        <div className="overflow-x-auto">
                            <h3 className="mb-2 text-sm font-semibold text-gray-800 dark:text-gray-100">By Supplier</h3>
                            <table className="w-full text-sm text-center">
                                <thead>
                                    <tr className="border-b border-gray-200 dark:border-gray-700">
                                        <th className="text-center py-2 px-3 font-semibold text-gray-700 dark:text-gray-300">Supplier</th>
                                        <th className="text-center py-2 px-3 font-semibold text-gray-700 dark:text-gray-300">Orders</th>
                                        <th className="text-center py-2 px-3 font-semibold text-gray-700 dark:text-gray-300">Total</th>
                                        <th className="text-center py-2 px-3 font-semibold text-gray-700 dark:text-gray-300">Paid</th>
                                        <th className="text-center py-2 px-3 font-semibold text-gray-700 dark:text-gray-300">Outstanding</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {supplierSummary.map((item, index) => (
                                        <tr key={index} className="border-b border-gray-100 dark:border-gray-700">
                                            <td className="py-2 px-3 text-gray-800 dark:text-gray-100">{item.supplier_name}</td>
                                            <td className="py-2 px-3 text-gray-800 dark:text-gray-100">{item.order_count}</td>
                                            <td className="py-2 px-3 text-gray-800 dark:text-gray-100">{formatCurrency(item.total_amount)}</td>
                                            <td className="py-2 px-3 text-green-700 dark:text-green-400">{formatCurrency(item.amount_paid)}</td>
                                            <td className="py-2 px-3 text-red-600 dark:text-red-400">{formatCurrency(item.outstanding_balance)}</td>
                                        </tr>
                                    ))}
                                    {supplierSummary.length === 0 && (
                                        <tr>
                                            <td colSpan={5} className="py-6 text-center text-gray-500 dark:text-gray-400">No purchase orders found.</td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                        <div className="overflow-x-auto">
                            <h3 className="mb-2 text-sm font-semibold text-gray-800 dark:text-gray-100">By {currentPeriod === 'monthly' ? 'Date' : 'Period'}</h3>
                            <table className="w-full text-sm text-center">
                                <thead>
                                    <tr className="border-b border-gray-200 dark:border-gray-700">
                                        <th className="text-center py-2 px-3 font-semibold text-gray-700 dark:text-gray-300">
                                            {currentPeriod === 'monthly' ? 'Date' : 'Period'}
                                        </th>
                                        <th className="text-center py-2 px-3 font-semibold text-gray-700 dark:text-gray-300">Supplier</th>
                                        <th className="text-center py-2 px-3 font-semibold text-gray-700 dark:text-gray-300">Status</th>
                                        <th className="text-center py-2 px-3 font-semibold text-gray-700 dark:text-gray-300">Total</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {supplierTableData
                                        .slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage)
                                        .map((item, index) => (
                                            <tr key={index} className="border-b border-gray-100 dark:border-gray-700">
                                                <td className="py-2 px-3 text-gray-800 dark:text-gray-100">
                                                    {currentPeriod === 'monthly' ? item.full_date : item.period}
                                                </td>
                                                <td className="py-2 px-3 text-gray-800 dark:text-gray-100">{item.supplier_name}</td>
                                                <td className="py-2 px-3 text-gray-800 dark:text-gray-100 capitalize">{item.payment_status.replace(/_/g, ' ')}</td>
                                                <td className="py-2 px-3 text-gray-800 dark:text-gray-100">{formatCurrency(item.total_amount)}</td>
                                            </tr>
                                        ))}
                                    {supplierTableData.length === 0 && (
                                        <tr>
                                            <td colSpan={4} className="py-6 text-center text-gray-500 dark:text-gray-400">No purchase orders for this period.</td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                    <div className="flex justify-end mt-4">
                        <button
                            onClick={exportSupplierData}
                            className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors"
                        >
                            <Download className="w-4 h-4" />
                            Export Supplier / Purchase Data
                        </button>
                    </div>
                </div>
            )
        },
        {
            id: 'delivery',
            title: `${currentPeriod === 'daily' ? 'Daily' : currentPeriod === 'weekly' ? 'Weekly' : 'Monthly'} Delivery Report`,
            component: (
                <div>
                    <div style={{ height: '400px' }}>
                        <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={deliveryChartData} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
                                <XAxis dataKey="label" />
                                <YAxis />
                                <Tooltip />
                                <Legend />
                                <Bar dataKey="preparing" name="Preparing" fill="#8b5cf6" />
                                <Bar dataKey="in_transit" name="Out for Delivery" fill="#f59e0b" />
                                <Bar dataKey="delivered" name="Delivered" fill="#14b8a6" />
                                <Bar dataKey="completed" name="Completed" fill="#3b82f6" />
                                <Bar dataKey="canceled" name="Cancelled" fill="#6b7280" />
                            </BarChart>
                        </ResponsiveContainer>
                    </div>
                    <div className="mt-6 grid gap-4 sm:grid-cols-4">
                        {deliveryStatusTotals.map((item) => (
                            <div key={item.status} className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-3 text-center">
                                <p className="text-xs text-gray-500 dark:text-gray-400">{item.label}</p>
                                <p className="text-xl font-bold text-gray-800 dark:text-gray-100">{item.count}</p>
                            </div>
                        ))}
                    </div>
                    <div className="mt-6 flex flex-col items-center">
                        <div className="overflow-x-auto w-full max-w-4xl">
                            <table className="w-full text-sm text-center">
                                <thead>
                                    <tr className="border-b border-gray-200 dark:border-gray-700">
                                        <th className="text-center py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">
                                            {currentPeriod === 'monthly' ? 'Date' : 'Period'}
                                        </th>
                                        <th className="text-center py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Customer Name</th>
                                        <th className="text-center py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Tracking Number</th>
                                        <th className="text-center py-3 px-4 font-semibold text-gray-700 dark:text-gray-300">Status</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {deliveryTableData
                                        .slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage)
                                        .map((item, index) => (
                                            <tr key={index} className="border-b border-gray-100 dark:border-gray-700">
                                                <td className="py-3 px-4 text-gray-800 dark:text-gray-100">
                                                    {currentPeriod === 'monthly' ? item.full_date : item.period}
                                                </td>
                                                <td className="py-3 px-4 text-gray-800 dark:text-gray-100">{item.customer_name}</td>
                                                <td className="py-3 px-4 text-gray-800 dark:text-gray-100">{item.tracking_number}</td>
                                                <td className="py-3 px-4 text-gray-800 dark:text-gray-100">{item.status_label}</td>
                                            </tr>
                                        ))}
                                    {deliveryTableData.length === 0 && (
                                        <tr>
                                            <td colSpan={4} className="py-6 text-center text-gray-500 dark:text-gray-400">No delivery records for this period.</td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                        <div className="flex justify-end mt-4 w-full max-w-4xl">
                            <button
                                onClick={exportDeliveryData}
                                className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors"
                            >
                                <Download className="w-4 h-4" />
                                Export Delivery Data
                            </button>
                        </div>
                    </div>
                </div>
            )
        }
    ];

    const nextChart = () => {
        setCurrentChart((prev: number) => (prev + 1) % charts.length);
        setCurrentPage(1);
    };

    const prevChart = () => {
        setCurrentChart((prev: number) => (prev - 1 + charts.length) % charts.length);
        setCurrentPage(1);
    };

    const breadcrumbs: BreadcrumbItem[] = [
        { title: 'Dashboard', href: '/dashboard' },
        { title: 'Reports', href: '/reports' }
    ];

    return (
        <AppLayout>
            <Head title="Reports" />
            <div className="min-h-screen bg-gray-50 dark:bg-gray-900 p-6 w-full max-w-none">
                {/* Breadcrumbs */}
                <div className="flex items-center space-x-2 text-sm text-muted-foreground mb-6">
                </div>

                {/* Header */}
                <div className="mb-6 animate-fadeInUp">
                    <h1 className="text-3xl font-bold text-gray-800 dark:text-gray-100 mb-2">Rental Reports</h1>
                    <p className="text-gray-600 dark:text-gray-400">View rental statistics and sales performance</p>
                </div>

                {/* Period Filter */}
                <div className="mb-6 animate-fadeInUp" style={{ animationDelay: '0.1s' }}>
                    <div className="flex items-center justify-between">
                        <h2 className="text-2xl font-bold text-gray-800 dark:text-gray-100">Reports Dashboard</h2>
                        <div className="flex gap-2">
                            <button
                                onClick={() => router.get('/reports', { period: 'daily' })}
                                className={`px-4 py-2 rounded-lg font-medium transition-colors ${
                                    currentPeriod === 'daily' 
                                        ? 'bg-blue-600 text-white' 
                                        : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700'
                                }`}
                            >
                                Daily
                            </button>
                            <button
                                onClick={() => router.get('/reports', { period: 'weekly' })}
                                className={`px-4 py-2 rounded-lg font-medium transition-colors ${
                                    currentPeriod === 'weekly' 
                                        ? 'bg-blue-600 text-white' 
                                        : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700'
                                }`}
                            >
                                Weekly
                            </button>
                            <button
                                onClick={() => router.get('/reports', { period: 'monthly' })}
                                className={`px-4 py-2 rounded-lg font-medium transition-colors ${
                                    currentPeriod === 'monthly' 
                                        ? 'bg-blue-600 text-white' 
                                        : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700'
                                }`}
                            >
                                Monthly
                            </button>
                        </div>
                    </div>
                </div>

                {/* Date Comparison Controls */}
                <div className="bg-white dark:bg-gray-800 rounded-lg shadow p-4 mb-6 animate-fadeInUp" style={{ animationDelay: '0.2s' }}>
                    <div className="flex items-center justify-between flex-wrap gap-4">
                        <div className="flex items-center gap-4">
                            <span className="text-sm font-medium text-gray-700 dark:text-gray-300">Compare:</span>
                            <div className="flex gap-2 flex-wrap">
                                <button
                                    onClick={() => router.get('/reports', { period: currentPeriod, compare: 'none' })}
                                    className={`px-3 py-1 rounded text-sm font-medium transition-colors ${
                                        compareMode === 'none' 
                                            ? 'bg-blue-600 text-white' 
                                            : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700'
                                    }`}
                                >
                                    None
                                </button>
                                <button
                                    onClick={() => router.get('/reports', { period: currentPeriod, compare: 'today' })}
                                    className={`px-3 py-1 rounded text-sm font-medium transition-colors ${
                                        compareMode === 'today' 
                                            ? 'bg-blue-600 text-white' 
                                            : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700'
                                    }`}
                                >
                                    Today vs Yesterday
                                </button>
                                <button
                                    onClick={() => router.get('/reports', { period: currentPeriod, compare: 'last30' })}
                                    className={`px-3 py-1 rounded text-sm font-medium transition-colors ${
                                        compareMode === 'last30' 
                                            ? 'bg-blue-600 text-white' 
                                            : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700'
                                    }`}
                                >
                                    Last 30 Days
                                </button>
                                <button
                                    onClick={() => setIsCustomModalOpen(true)}
                                    className={`px-3 py-1 rounded text-sm font-medium transition-colors ${
                                        compareMode === 'custom' 
                                            ? 'bg-blue-600 text-white' 
                                            : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700'
                                    }`}
                                >
                                    Custom Range
                                </button>
                            </div>
                        </div>
                        
                        {isCustomModalOpen && (
                            <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[9999] p-4">
                                <div className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl p-6 w-full max-w-md animate-fadeIn">
                                    <h3 className="text-xl font-bold mb-4 text-gray-800 dark:text-gray-100">Custom Date Range</h3>
                                    <div className="space-y-4">
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Start Date</label>
                                            <input
                                                type="date"
                                                value={customStartDate}
                                                onChange={(e) => setCustomStartDate(e.target.value)}
                                                className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100 rounded text-sm"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">End Date</label>
                                            <input
                                                type="date"
                                                value={customEndDate}
                                                onChange={(e) => setCustomEndDate(e.target.value)}
                                                className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100 rounded text-sm"
                                            />
                                        </div>
                                    </div>
                                    <div className="flex gap-3 mt-6">
                                        <button
                                            type="button"
                                            onClick={() => setIsCustomModalOpen(false)}
                                            className="flex-1 px-4 py-2 bg-gray-200 dark:bg-gray-700 text-gray-800 dark:text-gray-100 rounded-lg hover:bg-gray-300 dark:hover:bg-gray-600 font-medium cursor-pointer"
                                        >
                                            Cancel
                                        </button>
                                        <button
                                            type="button"
                                            onClick={handleApplyCustomRange}
                                            className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-medium cursor-pointer"
                                        >
                                            Apply
                                        </button>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                </div>

                {/* Comparison Results Display */}
                {compareMode !== 'none' && comparisonData && (
                    <div className="bg-blue-50 dark:bg-blue-900/20 rounded-lg shadow p-4 mb-6">
                        <h3 className="text-lg font-semibold text-gray-800 dark:text-gray-100 mb-3">Comparison Results</h3>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            {compareMode === 'today' && (
                                <>
                                    <div className="bg-white dark:bg-gray-800 rounded-lg p-4">
                                        <p className="text-sm text-gray-600 dark:text-gray-400">Today</p>
                                        <p className="text-2xl font-bold text-gray-800 dark:text-gray-100">{comparisonData.today.rentals} rentals</p>
                                        <p className="text-sm text-gray-600 dark:text-gray-400">{formatCurrency(comparisonData.today.sales)} sales</p>
                                    </div>
                                    <div className="bg-white dark:bg-gray-800 rounded-lg p-4">
                                        <p className="text-sm text-gray-600 dark:text-gray-400">Yesterday</p>
                                        <p className="text-2xl font-bold text-gray-800 dark:text-gray-100">{comparisonData.yesterday.rentals} rentals</p>
                                        <p className="text-sm text-gray-600 dark:text-gray-400">{formatCurrency(comparisonData.yesterday.sales)} sales</p>
                                    </div>
                                    <div className="bg-white dark:bg-gray-800 rounded-lg p-4">
                                        <p className="text-sm text-gray-600 dark:text-gray-400">Change</p>
                                        <p className={`text-2xl font-bold ${comparisonData.percentChanges.rentals >= 0 ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                                            {comparisonData.percentChanges.rentals >= 0 ? '+' : ''}{comparisonData.percentChanges.rentals.toFixed(1)}% rentals
                                        </p>
                                        <p className={`text-sm ${comparisonData.percentChanges.sales >= 0 ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                                            {comparisonData.percentChanges.sales >= 0 ? '+' : ''}{comparisonData.percentChanges.sales.toFixed(1)}% sales
                                        </p>
                                    </div>
                                </>
                            )}
                            {compareMode === 'last30' && (
                                <>
                                    <div className="bg-white dark:bg-gray-800 rounded-lg p-4">
                                        <p className="text-sm text-gray-600 dark:text-gray-400">Last 30 Days</p>
                                        <p className="text-2xl font-bold text-gray-800 dark:text-gray-100">{comparisonData.last30Days.rentals} rentals</p>
                                        <p className="text-sm text-gray-600 dark:text-gray-400">{formatCurrency(comparisonData.last30Days.sales)} sales</p>
                                    </div>
                                    <div className="bg-white dark:bg-gray-800 rounded-lg p-4">
                                        <p className="text-sm text-gray-600 dark:text-gray-400">Previous 30 Days</p>
                                        <p className="text-2xl font-bold text-gray-800 dark:text-gray-100">{comparisonData.previous30Days.rentals} rentals</p>
                                        <p className="text-sm text-gray-600 dark:text-gray-400">{formatCurrency(comparisonData.previous30Days.sales)} sales</p>
                                    </div>
                                    <div className="bg-white dark:bg-gray-800 rounded-lg p-4">
                                        <p className="text-sm text-gray-600 dark:text-gray-400">Change</p>
                                        <p className={`text-2xl font-bold ${comparisonData.percentChanges.rentals >= 0 ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                                            {comparisonData.percentChanges.rentals >= 0 ? '+' : ''}{comparisonData.percentChanges.rentals.toFixed(1)}% rentals
                                        </p>
                                        <p className={`text-sm ${comparisonData.percentChanges.sales >= 0 ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                                            {comparisonData.percentChanges.sales >= 0 ? '+' : ''}{comparisonData.percentChanges.sales.toFixed(1)}% sales
                                        </p>
                                    </div>
                                </>
                            )}
                            {compareMode === 'custom' && comparisonData.custom && (
                                <>
                                    <div className="bg-white dark:bg-gray-800 rounded-lg p-4">
                                        <p className="text-sm text-gray-600 dark:text-gray-400">Custom Range</p>
                                        <p className="text-xs text-gray-500 dark:text-gray-400">{comparisonData.custom.startDate} to {comparisonData.custom.endDate}</p>
                                        <p className="text-2xl font-bold text-gray-800 dark:text-gray-100">{comparisonData.custom.rentals} rentals</p>
                                        <p className="text-sm text-gray-600 dark:text-gray-400">{formatCurrency(comparisonData.custom.sales)} sales</p>
                                    </div>
                                    <div className="bg-white dark:bg-gray-800 rounded-lg p-4">
                                        <p className="text-sm text-gray-600 dark:text-gray-400">Previous Period</p>
                                        <p className="text-xs text-gray-500 dark:text-gray-400">{comparisonData.previous.startDate} to {comparisonData.previous.endDate}</p>
                                        <p className="text-2xl font-bold text-gray-800 dark:text-gray-100">{comparisonData.previous.rentals} rentals</p>
                                        <p className="text-sm text-gray-600 dark:text-gray-400">{formatCurrency(comparisonData.previous.sales)} sales</p>
                                    </div>
                                    <div className="bg-white dark:bg-gray-800 rounded-lg p-4">
                                        <p className="text-sm text-gray-600 dark:text-gray-400">Change</p>
                                        <p className={`text-2xl font-bold ${comparisonData.percentChanges.rentals >= 0 ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                                            {comparisonData.percentChanges.rentals >= 0 ? '+' : ''}{comparisonData.percentChanges.rentals.toFixed(1)}% rentals
                                        </p>
                                        <p className={`text-sm ${comparisonData.percentChanges.sales >= 0 ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                                            {comparisonData.percentChanges.sales >= 0 ? '+' : ''}{comparisonData.percentChanges.sales.toFixed(1)}% sales
                                        </p>
                                    </div>
                                </>
                            )}
                        </div>
                    </div>
                )}

                {/* Stats Cards - Dynamic based on current chart */}
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8 animate-fadeInUp" style={{ animationDelay: '0.3s' }}>
                    {currentChart === 0 && (
                        // Rentals Statistics
                        <>
                            <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
                                <p className="text-gray-500 dark:text-gray-400 text-sm">Total Rentals</p>                                <p className="text-2xl font-bold text-gray-800 dark:text-gray-100">{totalRentals}</p>
                            </div>

                            <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
                                <p className="text-gray-500 dark:text-gray-400 text-sm">
                                    {currentPeriod === 'daily' ? 'Today' : currentPeriod === 'weekly' ? 'This Week' : 'This Month'} Rentals
                                </p>
                                <p className="text-2xl font-bold text-gray-800 dark:text-gray-100">{currentPeriodRentals}</p>
                            </div>

                            <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
                                <p className="text-gray-500 dark:text-gray-400 text-sm">Total Sales</p>
                                <p className="text-2xl font-bold text-gray-800 dark:text-gray-100">{formatCurrency(totalSales)}</p>
                            </div>

                            <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
                                <p className="text-gray-500 dark:text-gray-400 text-sm">
                                    {currentPeriod === 'daily' ? 'Today' : currentPeriod === 'weekly' ? 'This Week' : 'This Month'} Sales
                                </p>
                                <p className="text-2xl font-bold text-gray-800 dark:text-gray-100">{formatCurrency(currentPeriodSales)}</p>
                            </div>
                        </>
                    )}

                    {currentChart === 1 && (
                        // Sales Statistics
                        <>
                            <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
                                <p className="text-gray-500 dark:text-gray-400 text-sm">Total Sales</p>
                                <p className="text-2xl font-bold text-gray-800 dark:text-gray-100">{formatCurrency(totalSales)}</p>
                            </div>

                            <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
                                <p className="text-gray-500 dark:text-gray-400 text-sm">
                                    {currentPeriod === 'daily' ? 'Today' : currentPeriod === 'weekly' ? 'This Week' : 'This Month'} Sales
                                </p>
                                <p className="text-2xl font-bold text-gray-800 dark:text-gray-100">{formatCurrency(currentPeriodSales)}</p>
                            </div>

                            <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
                                <p className="text-gray-500 dark:text-gray-400 text-sm">Average Rental Amount</p>
                                <p className="text-2xl font-bold text-gray-800 dark:text-gray-100">
                                    {formatCurrency(tableData.filter(item => item.type === 'rental' && item.amount > 0).length > 0 
                                        ? tableData.filter(item => item.type === 'rental' && item.amount > 0).reduce((sum, item) => sum + item.amount, 0) / 
                                          tableData.filter(item => item.type === 'rental' && item.amount > 0).length 
                                        : 0)}
                                </p>
                            </div>

                            <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
                                <p className="text-gray-500 dark:text-gray-400 text-sm">Highest Sale</p>
                                <p className="text-2xl font-bold text-gray-800 dark:text-gray-100">
                                    {formatCurrency(Math.max(...tableData.filter(item => item.type === 'rental' && item.amount > 0).map(item => item.amount), 0))}
                                </p>
                            </div>
                        </>
                    )}

                    {currentChart === 2 && (
                        // Inventory Report Statistics
                        <>
                            <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
                                <p className="text-gray-500 dark:text-gray-400 text-sm">Total Tanks</p>
                                <p className="text-2xl font-bold text-gray-800 dark:text-gray-100">
                                    {cylinderDistribution.reduce((sum, item) => sum + item.quantity, 0)}
                                </p>
                            </div>

                            <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
                                <p className="text-gray-500 dark:text-gray-400 text-sm">Tank Types</p>
                                <p className="text-2xl font-bold text-gray-800 dark:text-gray-100">{cylinderDistribution.length}</p>
                            </div>

                            <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
                                <p className="text-gray-500 dark:text-gray-400 text-sm">Low Stock Tank Types</p>
                                <p className="text-2xl font-bold text-red-600 dark:text-red-400">{lowStockCount}</p>
                            </div>

                            <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
                                <p className="text-gray-500 dark:text-gray-400 text-sm">Total Inventory Value</p>
                                <p className="text-2xl font-bold text-gray-800 dark:text-gray-100">{formatCurrency(totalInventoryValue)}</p>
                            </div>
                        </>
                    )}

                    {currentChart === 3 && (
                        // Payment Report Statistics
                        <>
                            <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
                                <p className="text-gray-500 dark:text-gray-400 text-sm">Total Payments Collected</p>
                                <p className="text-2xl font-bold text-gray-800 dark:text-gray-100">{formatCurrency(totalPaymentsCollected)}</p>
                            </div>

                            <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
                                <p className="text-gray-500 dark:text-gray-400 text-sm">
                                    {currentPeriod === 'daily' ? 'Today' : currentPeriod === 'weekly' ? 'This Week' : 'This Month'} Payments
                                </p>
                                <p className="text-2xl font-bold text-gray-800 dark:text-gray-100">{formatCurrency(currentPeriodPayments)}</p>
                            </div>

                            <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
                                <p className="text-gray-500 dark:text-gray-400 text-sm">Cash Payments</p>
                                <p className="text-2xl font-bold text-green-700 dark:text-green-400">{formatCurrency(totalCashPayments)}</p>
                            </div>

                            <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
                                <p className="text-gray-500 dark:text-gray-400 text-sm">GCash Payments</p>
                                <p className="text-2xl font-bold text-blue-700 dark:text-blue-400">{formatCurrency(totalGcashPayments)}</p>
                            </div>
                        </>
                    )}

                    {currentChart === 4 && (
                        // Outstanding Balance Report Statistics
                        <>
                            <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
                                <p className="text-gray-500 dark:text-gray-400 text-sm">Total Outstanding Balance</p>
                                <p className="text-2xl font-bold text-red-600 dark:text-red-400">{formatCurrency(totalOutstandingBalance)}</p>
                            </div>

                            <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
                                <p className="text-gray-500 dark:text-gray-400 text-sm">Accounts with Balance Due</p>
                                <p className="text-2xl font-bold text-gray-800 dark:text-gray-100">{outstandingCount}</p>
                            </div>

                            <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
                                <p className="text-gray-500 dark:text-gray-400 text-sm">Average Outstanding Balance</p>
                                <p className="text-2xl font-bold text-gray-800 dark:text-gray-100">{formatCurrency(averageOutstandingBalance)}</p>
                            </div>

                            <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
                                <p className="text-gray-500 dark:text-gray-400 text-sm">Fully Paid Accounts</p>
                                <p className="text-2xl font-bold text-green-700 dark:text-green-400">
                                    {Math.max(totalRentals - outstandingCount, 0)}
                                </p>
                            </div>
                        </>
                    )}

                    {currentChart === 5 && (
                        // Supplier / Purchase Report Statistics
                        <>
                            <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
                                <p className="text-gray-500 dark:text-gray-400 text-sm">Total Purchase Orders</p>
                                <p className="text-2xl font-bold text-gray-800 dark:text-gray-100">{totalPurchaseOrders}</p>
                            </div>

                            <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
                                <p className="text-gray-500 dark:text-gray-400 text-sm">Total Purchase Amount</p>
                                <p className="text-2xl font-bold text-gray-800 dark:text-gray-100">{formatCurrency(totalPurchaseAmount)}</p>
                            </div>

                            <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
                                <p className="text-gray-500 dark:text-gray-400 text-sm">Amount Paid to Suppliers</p>
                                <p className="text-2xl font-bold text-green-700 dark:text-green-400">{formatCurrency(totalPurchasePaid)}</p>
                            </div>

                            <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
                                <p className="text-gray-500 dark:text-gray-400 text-sm">Outstanding to Suppliers</p>
                                <p className="text-2xl font-bold text-red-600 dark:text-red-400">{formatCurrency(totalPurchaseOutstanding)}</p>
                            </div>
                        </>
                    )}

                    {currentChart === 6 && (
                        // Delivery Report Statistics
                        <>
                            <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
                                <p className="text-gray-500 dark:text-gray-400 text-sm">Total Orders</p>
                                <p className="text-2xl font-bold text-gray-800 dark:text-gray-100">{totalDeliveries}</p>
                            </div>

                            <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
                                <p className="text-gray-500 dark:text-gray-400 text-sm">
                                    {currentPeriod === 'daily' ? 'Today' : currentPeriod === 'weekly' ? 'This Week' : 'This Month'} Orders
                                </p>
                                <p className="text-2xl font-bold text-gray-800 dark:text-gray-100">{currentPeriodDeliveries}</p>
                            </div>

                            <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
                                <p className="text-gray-500 dark:text-gray-400 text-sm">Out for Delivery</p>
                                <p className="text-2xl font-bold text-orange-600 dark:text-orange-400">
                                    {deliveryStatusTotals.find(s => s.status === 'in_transit')?.count ?? 0}
                                </p>
                            </div>

                            <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
                                <p className="text-gray-500 dark:text-gray-400 text-sm">Completed</p>
                                <p className="text-2xl font-bold text-blue-700 dark:text-blue-400">
                                    {deliveryStatusTotals.find(s => s.status === 'completed')?.count ?? 0}
                                </p>
                            </div>
                        </>
                    )}
                </div>

                {/* Charts Section - Single Chart with Navigation */}
                <div className="mb-8 animate-fadeInUp" style={{ animationDelay: '0.4s' }}>
                    <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6 max-w-7xl mx-auto">
                        <div className="flex items-center justify-between mb-4">
                            <button
                                onClick={prevChart}
                                className="p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
                            >
                                <ChevronLeft className="w-6 h-6 text-gray-600 dark:text-gray-400" />
                            </button>
                            
                            <h2 className="text-xl font-bold text-gray-800 dark:text-gray-100">{charts[currentChart].title}</h2>
                            
                            <button
                                onClick={nextChart}
                                className="p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
                            >
                                <ChevronRight className="w-6 h-6 text-gray-600 dark:text-gray-400" />
                            </button>
                        </div>
                        
                        {charts[currentChart].component}
                        
                        {/* Chart Indicators */}
                        <div className="flex justify-center gap-2 mt-4">
                            {charts.map((chart, index) => (
                                <button
                                    key={index}
                                    onClick={() => setCurrentChart(index)}
                                    className={`w-2 h-2 rounded-full transition-colors ${
                                        index === currentChart ? 'bg-blue-600' : 'bg-gray-300 dark:bg-gray-600'
                                    }`}
                                />
                            ))}
                        </div>
                    </div>
                </div>
            </div>

            {/* Alert Modal */}
        </AppLayout>
    );
}
