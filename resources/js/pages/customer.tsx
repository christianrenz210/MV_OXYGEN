import { Head, router } from '@inertiajs/react';
import AppLayout from '@/layouts/app-layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Search, Phone, MapPin, Eye, Edit, Archive, RotateCcw, CheckCircle, ChevronLeft, ChevronRight, Filter, Users, AlertCircle, Package, Loader2 } from 'lucide-react';
import { useState, useEffect, useRef } from 'react';
import AddCustomerDialog from '@/components/add-customer-dialog';
import EditCustomerDialog from '@/components/edit-customer-dialog';
import ArchiveCustomerDialog from '@/components/archive-customer-dialog';
import RestoreCustomerDialog from '@/components/restore-customer-dialog';
import DeleteCustomerDialog from '@/components/delete-customer-dialog';
import ViewCustomerDialog from '@/components/view-customer-dialog';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { type BreadcrumbItem } from '@/types';
import { useInfiniteScroll } from '@/hooks/use-infinite-scroll';
import { storageUrl } from '@/utils/storage';

interface Transaction {
    id: number;
    customer_id: number;
    customer_name: string;
    /** The physical cylinder, e.g. OXY-0021. Null for rows that predate the fix. */
    tank_id: string | null;
    tank_type: string | null;
    transaction_type: 'Rent' | 'Returned';
    transaction_date: string;
    created_at: string;
}

interface Customer {
    active_rentals?: number;
    has_overdue?: boolean;
    id: number;
    name: string;
    contact_number: string;
    address: string;
    delivery_address?: string;
    status: 'active' | 'inactive' | 'archived';
    account_source?: 'online' | 'walk_in';
    total_rentals: number;
    created_at: string;
    updated_at?: string;
    recent_transactions?: Transaction[];
    profile_image?: string;
    user?: {
        id: number;
        name: string;
        email: string;
        phone?: string;
        role?: string;
        profile_image?: string;
        status?: string;
        updated_at?: string;
    };
}

interface Paginated<T> {
    data: T[];
    meta: {
        current_page: number;
        last_page: number;
        per_page: number;
        total: number;
        from: number;
        to: number;
    };
}

interface Stats {
    total: number;
    active: number;
    inactive: number;
    archived?: number;
    online?: number;
    walk_in?: number;
    /** Rentals across the whole directory, not just the loaded page. */
    total_rentals?: number;
}

interface CustomerPageProps {
    customers: Paginated<Customer>;
    recent_transactions?: Transaction[];
    stats?: Stats;
    success?: string;
    breadcrumbs?: BreadcrumbItem[];
}

export default function Customer({
    customers: customersProp,
    recent_transactions: recentTransactionsProp = [],
    stats = { total: 0, active: 0, inactive: 0, archived: 0, total_rentals: 0 },
    breadcrumbs = [],
    success,
}: CustomerPageProps) {
    const [searchInput, setSearchInput] = useState('');
    const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive' | 'archived'>('all');
    // Has Active Rental / Overdue / No Active Rental
    const [rentalFilter, setRentalFilter] = useState<'all' | 'active' | 'overdue' | 'none'>('all');
    // Online Account / Walk-in Record
    const [sourceFilter, setSourceFilter] = useState<'all' | 'online' | 'walk_in'>('all');
    const [list, setList] = useState<Customer[]>(customersProp?.data ?? []);
    const [meta, setMeta] = useState(customersProp?.meta);
    const [recentTx, setRecentTx] = useState<Transaction[]>(recentTransactionsProp);
    const [loading, setLoading] = useState(false);
    const [showSuccess, setShowSuccess] = useState(false);
    const [transactionPage, setTransactionPage] = useState(1);
    const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
    const [showViewDialog, setShowViewDialog] = useState(false);
    const modeRef = useRef<'replace' | 'append'>('replace');
    const firstSearch = useRef(true);
    const itemsPerPage = 10;

    // Sync server-provided data into local state (handles both replace + append modes)
    useEffect(() => {
        if (modeRef.current === 'append' && customersProp?.data) {
            setList((prev) => {
                const ids = new Set(prev.map((c) => c.id));
                return [...prev, ...customersProp.data.filter((c) => !ids.has(c.id))];
            });
            if (recentTransactionsProp?.length) {
                const ids = new Set(recentTx.map((t) => t.id));
                setRecentTx((prev) => [...prev, ...recentTransactionsProp.filter((t) => !ids.has(t.id))]);
            }
        } else {
            setList(customersProp?.data ?? []);
            setRecentTx(recentTransactionsProp);
        }
        setMeta(customersProp?.meta);
        modeRef.current = 'replace';
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [customersProp, recentTransactionsProp]);

    // Show success message when it exists
    useEffect(() => {
        if (success) {
            setShowSuccess(true);
            const timer = setTimeout(() => setShowSuccess(false), 10000);
            return () => clearTimeout(timer);
        }
    }, [success]);

    // Filters are passed in rather than read from state: setState is async, so
    // reading statusFilter here sent the *previous* value and left the filter
    // one click behind.
    const fetchPage = (
        page: number,
        mode: 'replace' | 'append',
        overrides: { status?: string; rental?: string; source?: string } = {},
    ) => {
        if (loading) return;
        modeRef.current = mode;
        setLoading(true);
        const status = overrides.status ?? statusFilter;
        const rental = overrides.rental ?? rentalFilter;
        const source = overrides.source ?? sourceFilter;
        router.get(
            '/customer',
            {
                page,
                search: searchInput,
                status: status === 'all' ? '' : status,
                rental: rental === 'all' ? '' : rental,
                source: source === 'all' ? '' : source,
            },
            {
                preserveState: true,
                preserveScroll: true,
                replace: true,
                onFinish: () => setLoading(false),
            },
        );
    };

    // Debounced server-side search
    useEffect(() => {
        if (firstSearch.current) {
            firstSearch.current = false;
            return;
        }
        const handler = setTimeout(() => {
            fetchPage(1, 'replace');
        }, 400);
        return () => clearTimeout(handler);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [searchInput]);

    const handleStatusChange = (value: 'all' | 'active' | 'inactive' | 'archived') => {
        setStatusFilter(value);
        fetchPage(1, 'replace', { status: value });
    };

    const handleRentalFilterChange = (value: 'all' | 'active' | 'overdue' | 'none') => {
        setRentalFilter(value);
        fetchPage(1, 'replace', { rental: value });
    };

    const handleSourceFilterChange = (value: 'all' | 'online' | 'walk_in') => {
        setSourceFilter(value);
        fetchPage(1, 'replace', { source: value });
    };

    const handleViewCustomer = async (customer: Customer) => {
        try {
            const response = await fetch(`/customer/${customer.id}/edit`);
            const data = await response.json();
            setSelectedCustomer(data);
            setShowViewDialog(true);
        } catch (error) {
            console.error('Failed to fetch customer details:', error);
            setSelectedCustomer(customer);
            setShowViewDialog(true);
        }
    };

    // Load-more sentinel
    const hasMore = !!meta && meta.current_page < meta.last_page;
    const sentinelRef = useInfiniteScroll({
        hasMore,
        isLoading: loading,
        onLoadMore: () => fetchPage((meta?.current_page ?? 1) + 1, 'append'),
    });

    const maskContactNumber = (contact: string) => {
        if (!contact || contact.length < 2) return contact;
        const firstTwo = contact.slice(0, 2);
        const masked = '*'.repeat(contact.length - 2);
        return firstTwo + masked;
    };

    const maskAddress = (address: string) => {
        if (!address || address.length < 5) return address;
        if (address.toLowerCase().includes('pickup at store')) return address;
        const words = address.split(' ');
        if (words.length === 0) return address;
        const firstWord = words[0];
        const restLength = address.length - firstWord.length;
        const masked = '*'.repeat(restLength);
        return firstWord + masked;
    };

    const totalCustomers = meta?.total ?? list.length;
    const showingFrom = meta?.from ?? 1;
    const showingTo = meta?.to ?? list.length;
    const currentPage = meta?.current_page ?? 1;
    const lastPage = meta?.last_page ?? 1;

    // Pagination for transactions (client-side over loaded recent transactions)
    const totalTransactions = recentTx.length;
    const totalTransactionPages = Math.ceil(totalTransactions / itemsPerPage);
    const transactionStartIndex = (transactionPage - 1) * itemsPerPage;
    const transactionEndIndex = transactionStartIndex + itemsPerPage;
    const currentTransactions = recentTx.slice(transactionStartIndex, transactionEndIndex);

    return (
        <AppLayout>
            <Head title="Customer Management" />

            <div className="w-full px-4 sm:px-6 lg:px-8 py-6 space-y-6">
                {/* Breadcrumbs */}
                <div className="flex items-center space-x-2 text-sm text-muted-foreground">
                    <Breadcrumbs breadcrumbs={breadcrumbs} />
                </div>
                {/* Success Alert */}
                {showSuccess && success && (
                    <Alert className="bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800 text-green-800 dark:text-green-300">
                        <CheckCircle className="h-4 w-4" />
                        <AlertDescription>{success}</AlertDescription>
                    </Alert>
                )}

                {/* Header */}
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 animate-fadeInUp">
                    <div>
                        <h1 className="text-3xl font-bold tracking-tight">Customer Management</h1>
                        <p className="text-muted-foreground">View and manage customer accounts and rental records.</p>
                    </div>
                    <AddCustomerDialog onSuccess={() => router.visit('/customer')} />
                </div>

                {/* Stats Cards */}
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                    <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6 border-l-4 border-indigo-500 dark:border-indigo-400 transition-all hover:shadow-xl animate-fadeInUp" style={{ animationDelay: '0.1s' }}>
                        <div className="flex items-center justify-between">
                            <div>
                                <p className="text-gray-500 dark:text-gray-400 text-sm">Total Customers</p>
                                <p className="text-2xl font-bold text-gray-800 dark:text-gray-100">{stats.total}</p>
                                <p className="text-xs text-muted-foreground">Registered customers</p>
                            </div>
                            <div className="w-12 h-12 bg-indigo-100 dark:bg-indigo-900/40 rounded-full flex items-center justify-center">
                                <Users className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
                            </div>
                        </div>
                    </div>

                    <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6 border-l-4 border-green-500 dark:border-green-400 transition-all hover:shadow-xl animate-fadeInUp" style={{ animationDelay: '0.2s' }}>
                        <div className="flex items-center justify-between">
                            <div>
                                <p className="text-gray-500 dark:text-gray-400 text-sm">Active Customers</p>
                                <p className="text-2xl font-bold text-green-600 dark:text-green-400">{stats.active}</p>
                                <p className="text-xs text-muted-foreground">Currently active</p>
                            </div>
                            <div className="w-12 h-12 bg-green-100 dark:bg-green-900/40 rounded-full flex items-center justify-center">
                                <CheckCircle className="w-6 h-6 text-green-600 dark:text-green-400" />
                            </div>
                        </div>
                    </div>

                    <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6 border-l-4 border-red-500 dark:border-red-400 transition-all hover:shadow-xl animate-fadeInUp" style={{ animationDelay: '0.3s' }}>
                        <div className="flex items-center justify-between">
                            <div>
                                <p className="text-gray-500 dark:text-gray-400 text-sm">Inactive Customers</p>
                                <p className="text-2xl font-bold text-red-600 dark:text-red-400">{stats.inactive}</p>
                                <p className="text-xs text-muted-foreground">Accounts deliberately disabled</p>
                            </div>
                            <div className="w-12 h-12 bg-red-100 dark:bg-red-900/40 rounded-full flex items-center justify-center">
                                <AlertCircle className="w-6 h-6 text-red-600 dark:text-red-400" />
                            </div>
                        </div>
                    </div>

                    <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6 border-l-4 border-blue-500 dark:border-blue-400 transition-all hover:shadow-xl animate-fadeInUp" style={{ animationDelay: '0.4s' }}>
                        <div className="flex items-center justify-between">
                            <div>
                                <p className="text-gray-500 dark:text-gray-400 text-sm">Total Rentals</p>
                                <p className="text-2xl font-bold text-blue-600 dark:text-blue-400">
                                    {stats.total_rentals ?? 0}
                                </p>
                                <p className="text-xs text-muted-foreground">All-time rentals</p>
                            </div>
                            <div className="w-12 h-12 bg-blue-100 dark:bg-blue-900/40 rounded-full flex items-center justify-center">
                                <Package className="w-6 h-6 text-blue-600 dark:text-blue-400" />
                            </div>
                        </div>
                    </div>
                </div>

                {/* Search and Filter */}
                <Card className="animate-fadeInUp" style={{ animationDelay: '0.5s' }}>
                    <CardHeader>
                        <div className="flex flex-col gap-4">
                            <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
                                <CardTitle>Customer Directory</CardTitle>
                                <div className="flex gap-2">
                                    <DropdownMenu>
                                        <DropdownMenuTrigger asChild>
                                            <Button variant="outline" size="sm" className="gap-2">
                                                <Filter className="h-4 w-4" />
                                                {statusFilter === 'all' ? 'All' : statusFilter.charAt(0).toUpperCase() + statusFilter.slice(1)}
                                            </Button>
                                        </DropdownMenuTrigger>
                                        <DropdownMenuContent align="end">
                                            <DropdownMenuLabel>Account status</DropdownMenuLabel>
                                            <DropdownMenuRadioGroup value={statusFilter} onValueChange={(value) => handleStatusChange(value as 'all' | 'active' | 'inactive' | 'archived')}>
                                                <DropdownMenuRadioItem value="all">All</DropdownMenuRadioItem>
                                                <DropdownMenuRadioItem value="active">Active</DropdownMenuRadioItem>
                                                <DropdownMenuRadioItem value="inactive">Inactive</DropdownMenuRadioItem>
                                                <DropdownMenuRadioItem value="archived">Archived</DropdownMenuRadioItem>
                                            </DropdownMenuRadioGroup>

                                            <DropdownMenuSeparator />
                                            <DropdownMenuLabel>Rental status</DropdownMenuLabel>
                                            <DropdownMenuRadioGroup
                                                value={rentalFilter}
                                                onValueChange={(value) => handleRentalFilterChange(value as 'all' | 'active' | 'overdue' | 'none')}
                                            >
                                                <DropdownMenuRadioItem value="all">All</DropdownMenuRadioItem>
                                                <DropdownMenuRadioItem value="active">Has Active Rental</DropdownMenuRadioItem>
                                                <DropdownMenuRadioItem value="overdue">Overdue</DropdownMenuRadioItem>
                                                <DropdownMenuRadioItem value="none">No Active Rental</DropdownMenuRadioItem>
                                            </DropdownMenuRadioGroup>

                                            <DropdownMenuSeparator />
                                            <DropdownMenuLabel>Account source</DropdownMenuLabel>
                                            <DropdownMenuRadioGroup
                                                value={sourceFilter}
                                                onValueChange={(value) => handleSourceFilterChange(value as 'all' | 'online' | 'walk_in')}
                                            >
                                                <DropdownMenuRadioItem value="all">All</DropdownMenuRadioItem>
                                                <DropdownMenuRadioItem value="online">
                                                    Online Account{stats.online != null ? ` (${stats.online})` : ''}
                                                </DropdownMenuRadioItem>
                                                <DropdownMenuRadioItem value="walk_in">
                                                    Walk-in Record{stats.walk_in != null ? ` (${stats.walk_in})` : ''}
                                                </DropdownMenuRadioItem>
                                            </DropdownMenuRadioGroup>
                                        </DropdownMenuContent>
                                    </DropdownMenu>
                                </div>
                            </div>

                            {totalCustomers > 0 && (
                                <div className="text-sm text-muted-foreground">
                                    Showing {showingFrom} to {showingTo} of {totalCustomers} customers
                                </div>
                            )}

                            <div className="relative w-full sm:w-64 mt-2">
                                <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                                <Input
                                    placeholder="Search customers..."
                                    value={searchInput}
                                    onChange={(e) => setSearchInput(e.target.value)}
                                    className="pl-8"
                                />
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent>
                        <div className="rounded-md border">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Profile</TableHead>
                                        <TableHead>Customer</TableHead>
                                        <TableHead>Contact</TableHead>
                                        <TableHead>Address</TableHead>
                                        <TableHead>Status</TableHead>
                                        <TableHead>Rentals</TableHead>
                                        <TableHead>Joined</TableHead>
                                        <TableHead className="text-right">Actions</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {list.map((customer) => (
                                        <TableRow key={customer.id} className="hover:bg-muted/50">
                                            <TableCell>
                                                <div className="flex items-center">
                                                    {customer.profile_image || customer.user?.profile_image ? (
                                                        <img
                                                            src={`${storageUrl(customer.profile_image || customer.user?.profile_image)}?v=${customer.updated_at ?? customer.id}`}
                                                            alt={customer.name}
                                                            className="w-10 h-10 rounded-full object-cover"
                                                            onError={(e) => {
                                                                // Swap to the placeholder at most once. Re-setting
                                                                // src to a URL that also fails would fire onError
                                                                // again and spin into an infinite loop that locks
                                                                // the whole tab — which is what happened live when
                                                                // every /storage avatar 404'd at once.
                                                                const img = e.currentTarget;
                                                                if (img.dataset.fallbackApplied) return;
                                                                img.dataset.fallbackApplied = 'true';
                                                                img.src = '/placeholder-avatar.png';
                                                            }}
                                                        />
                                                    ) : (
                                                        <div className="w-10 h-10 rounded-full bg-gray-200 dark:bg-gray-700 flex items-center justify-center">
                                                            <span className="text-gray-500 dark:text-gray-400 text-sm font-medium">
                                                                {customer.name.split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2)}
                                                            </span>
                                                        </div>
                                                    )}
                                                </div>
                                            </TableCell>
                                            <TableCell>
                                                <div>
                                                    <div className="flex items-center gap-2">
                                                        <span className="font-medium">{customer.name}</span>
                                                        {/* Only the exception is labelled; an online
                                                            account is the norm and needs no badge. */}
                                                        {customer.account_source === 'walk_in' && (
                                                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                                                Walk-in
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="text-sm text-muted-foreground">ID: #{customer.id.toString().padStart(4, '0')}</div>
                                                </div>
                                            </TableCell>
                                            <TableCell>
                                                <div className="flex items-center gap-2">
                                                    <Phone className="h-4 w-4 text-muted-foreground" />
                                                    <span className="font-mono">{maskContactNumber(customer.contact_number)}</span>
                                                </div>
                                            </TableCell>
                                            <TableCell>
                                                <div className="flex items-center gap-2 max-w-[200px]">
                                                    <MapPin className="h-4 w-4 text-muted-foreground shrink-0" />
                                                    <span className="truncate font-mono">
                                                        {maskAddress(customer.delivery_address || customer.address)}
                                                    </span>
                                                </div>
                                            </TableCell>
                                            <TableCell>
                                                <Badge
                                                    variant={customer.status === 'active' ? 'default' : 'secondary'}
                                                    className={
                                                        customer.status === 'active' ? 'bg-green-100 dark:bg-green-900/40 text-green-800 dark:text-green-300 hover:bg-green-200 dark:hover:bg-green-900/60' :
                                                        customer.status === 'inactive' ? 'bg-red-100 dark:bg-red-900/40 text-red-800 dark:text-red-300 hover:bg-red-200 dark:hover:bg-red-900/60' :
                                                        customer.status === 'archived' ? 'bg-orange-100 dark:bg-orange-900/40 text-orange-800 dark:text-orange-300 hover:bg-orange-200 dark:hover:bg-orange-900/60' :
                                                        'bg-gray-100 dark:bg-gray-700 text-gray-800 dark:text-gray-100 hover:bg-gray-200'
                                                    }
                                                >
                                                    {customer.status}
                                                </Badge>
                                            </TableCell>
                                            <TableCell>
                                                <div className="font-medium">{customer.total_rentals}</div>
                                                {(customer.active_rentals ?? 0) > 0 && (
                                                    <div className="text-xs text-muted-foreground">
                                                        {customer.active_rentals} active
                                                    </div>
                                                )}
                                                {customer.has_overdue && (
                                                    <span className="mt-1 inline-block rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-700 dark:bg-red-900/40 dark:text-red-300">
                                                        Overdue
                                                    </span>
                                                )}
                                            </TableCell>
                                            <TableCell>
                                                <div className="text-sm text-muted-foreground">
                                                    {customer.created_at ? new Date(customer.created_at).toLocaleDateString() : 'N/A'}
                                                </div>
                                            </TableCell>
                                            <TableCell className="text-right">
                                                <div className="flex items-center gap-2 justify-end">
                                                    {/* Opens the full profile page: rental history and the
                                                        status audit trail do not fit in a dialog. */}
                                                    <Button
                                                        variant="ghost"
                                                        size="sm"
                                                        title="View Customer"
                                                        onClick={() => router.visit(`/customer/${customer.id}`)}
                                                    >
                                                        <Eye className="h-4 w-4" />
                                                    </Button>
                                                    <EditCustomerDialog customer={customer} onSuccess={() => router.visit('/customer')} />
                                                    {customer.status === 'archived' ? (
                                                        <>
                                                            <RestoreCustomerDialog customer={customer} onSuccess={() => router.visit('/customer')} />
                                                            <DeleteCustomerDialog customer={customer} onSuccess={() => router.visit('/customer')} />
                                                        </>
                                                    ) : (
                                                        <ArchiveCustomerDialog customer={customer} onSuccess={() => router.visit('/customer')} />
                                                    )}
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>

                        {list.length === 0 && (
                            <div className="text-center py-8 text-muted-foreground">
                                No customers found. Click 'Add Customer' to get started.
                            </div>
                        )}

                        {/* Load more sentinel + button */}
                        {hasMore && (
                            <div className="flex flex-col items-center gap-3 py-6">
                                <div ref={sentinelRef} className="h-4 w-full" />
                                <Button variant="outline" size="sm" onClick={() => fetchPage(currentPage + 1, 'append')} disabled={loading}>
                                    {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Load more customers'}
                                </Button>
                            </div>
                        )}

                        {/* Page navigation */}
                        {lastPage > 1 && (
                            <div className="flex items-center justify-between px-2 py-4">
                                <div className="text-sm text-muted-foreground">
                                    Page {currentPage} of {lastPage}
                                </div>
                                <div className="flex items-center space-x-2">
                                    <Button variant="outline" size="sm" onClick={() => fetchPage(currentPage - 1, 'replace')} disabled={currentPage === 1 || loading}>
                                        <ChevronLeft className="h-4 w-4" />
                                        Previous
                                    </Button>
                                    <Button variant="outline" size="sm" onClick={() => fetchPage(currentPage + 1, 'replace')} disabled={currentPage === lastPage || loading}>
                                        Next
                                        <ChevronRight className="h-4 w-4" />
                                    </Button>
                                </div>
                            </div>
                        )}
                    </CardContent>
                </Card>

                <div className="mt-6 animate-fadeInUp" style={{ animationDelay: '0.6s' }}>
                    {/* Recent Transactions */}
                    <Card>
                        <CardHeader>
                            <CardTitle>Recent Rental Activity</CardTitle>
                        </CardHeader>
                        <CardContent>
                            <div className="rounded-md border">
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Customer</TableHead>
                                            <TableHead>Tank ID</TableHead>
                                            <TableHead>Tank Type</TableHead>
                                            <TableHead>Rental Status</TableHead>
                                            <TableHead>Date</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {currentTransactions && currentTransactions.length > 0 ? (
                                            currentTransactions.map((transaction) => (
                                                <TableRow key={transaction.id}>
                                                    <TableCell className="font-medium">{transaction.customer_name}</TableCell>
                                                    {/* The physical cylinder. Rows written before 21 Sep 2026
                                                        stored the tank type here, so those resolve to null and
                                                        are reported as such rather than shown as an asset id. */}
                                                    <TableCell>
                                                        {transaction.tank_id ? (
                                                            <span className="font-medium text-blue-600 dark:text-blue-400">{transaction.tank_id}</span>
                                                        ) : (
                                                            <span className="italic text-gray-400 dark:text-gray-500">Not recorded</span>
                                                        )}
                                                    </TableCell>
                                                    <TableCell className="text-gray-800 dark:text-gray-100">
                                                        {transaction.tank_type || <span className="italic text-gray-400">Unknown</span>}
                                                    </TableCell>
                                                    <TableCell>
                                                        <Badge
                                                            variant={
                                                                transaction.transaction_type === 'Rent' ? 'default' : 'secondary'
                                                            }
                                                            className={
                                                                transaction.transaction_type === 'Rent' ? 'bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-300' : 'bg-gray-100 dark:bg-gray-700 text-gray-800 dark:text-gray-100'
                                                            }
                                                        >
                                                            {transaction.transaction_type}
                                                        </Badge>
                                                    </TableCell>
                                                    <TableCell>
                                                        {new Date(transaction.transaction_date).toLocaleDateString()}
                                                    </TableCell>
                                                </TableRow>
                                            ))
                                        ) : (
                                            <TableRow>
                                                <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                                                    No rental activity yet. Entries appear when a rental request is confirmed or a tank is returned.
                                                </TableCell>
                                            </TableRow>
                                        )}
                                    </TableBody>
                                </Table>
                            </div>

                            {/* Transaction Pagination */}
                            {totalTransactionPages > 1 && (
                                <div className="flex items-center justify-between px-2 py-4">
                                    <div className="text-sm text-muted-foreground">
                                        Showing {transactionStartIndex + 1} to {Math.min(transactionEndIndex, totalTransactions)} of {totalTransactions} transactions
                                    </div>
                                    <div className="flex items-center space-x-2">
                                        <Button variant="outline" size="sm" onClick={() => setTransactionPage(transactionPage - 1)} disabled={transactionPage === 1}>
                                            <ChevronLeft className="h-4 w-4" />
                                            Previous
                                        </Button>
                                        <Button variant="outline" size="sm" onClick={() => setTransactionPage(transactionPage + 1)} disabled={transactionPage === totalTransactionPages}>
                                            Next
                                            <ChevronRight className="h-4 w-4" />
                                        </Button>
                                    </div>
                                </div>
                            )}
                        </CardContent>
                    </Card>
                </div>
            </div>

            {/* View Customer Dialog */}
            {selectedCustomer && (
                <ViewCustomerDialog
                    customer={selectedCustomer}
                    open={showViewDialog}
                    onOpenChange={(open) => {
                        setShowViewDialog(open);
                        if (!open) {
                            setSelectedCustomer(null);
                        }
                    }}
                />
            )}
        </AppLayout>
    );
}
