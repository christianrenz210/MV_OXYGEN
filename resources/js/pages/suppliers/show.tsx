import AppLayout from '@/layouts/app-layout';
import { type BreadcrumbItem } from '@/types';
import { Head, Link } from '@inertiajs/react';
import { ArrowLeft, Edit, Package } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Breadcrumbs } from '@/components/breadcrumbs';
import SupplierDetails, {
    SupplierArchivedNotice,
    SUPPLIER_STATUS_LABELS,
    SUPPLIER_STATUS_STYLES,
} from '@/components/supplier-details';

interface SupplierProduct {
    id: number;
    product_name: string;
    product_type: string | null;
    price: number;
    stock_quantity: number;
    unit: string;
    is_active: boolean;
    artwork_url: string | null;
    size_scale: number;
}

interface Supplier {
    id: number;
    supplier_code: string | null;
    status: string;
    status_reason: string | null;
    portal_state: 'none' | 'invited' | 'active';
    name: string;
    plant_name: string | null;
    address: string;
    contact_person: string;
    contact_number: string;
    email: string | null;
    notes: string | null;
    created_at: string;
    products?: SupplierProduct[];
}

interface Props {
    supplier: Supplier;
    hasPortalAccess: boolean;
}

const peso = (value: number) =>
    new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(Number(value) || 0);

/**
 * The supplier's product list is hidden on request. Everything behind it is
 * left intact — the server still sends the products and the panel below still
 * knows how to draw them — so showing it again is this one line.
 */
const SHOW_PRODUCTS = false;

/**
 * Read-only supplier detail. The panelists asked for a View action on the
 * supplier cards; before this there was no detail route at all, only
 * index / create / edit.
 */
export default function SupplierShow({ supplier, hasPortalAccess }: Props) {
    const products = supplier.products ?? [];

    const breadcrumbs: BreadcrumbItem[] = [
        { title: 'Suppliers', href: '/suppliers' },
        { title: supplier.name, href: `/suppliers/${supplier.id}` },
    ];


    return (
        <AppLayout>
            <Head title={`${supplier.name} - MV Oxygen Trading`} />

            <div className="space-y-6 p-4 sm:p-6">
                <div className="flex items-center space-x-2 text-sm text-muted-foreground">
                    <Breadcrumbs breadcrumbs={breadcrumbs} />
                </div>

                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-4">
                        <Link href="/suppliers">
                            <Button variant="outline" size="icon">
                                <ArrowLeft className="h-4 w-4" />
                            </Button>
                        </Link>
                        <div>
                            <div className="flex flex-wrap items-center gap-3">
                                <h1 className="text-3xl font-bold text-gray-900 dark:text-gray-100">{supplier.name}</h1>
                                <span className={`rounded-full px-2 py-1 text-xs ${SUPPLIER_STATUS_STYLES[supplier.status] ?? SUPPLIER_STATUS_STYLES.inactive}`}>
                                    {SUPPLIER_STATUS_LABELS[supplier.status] ?? supplier.status}
                                </span>
                            </div>
                            {supplier.supplier_code && (
                                <p className="mt-1 font-mono text-sm text-gray-500 dark:text-gray-400">
                                    {supplier.supplier_code}
                                </p>
                            )}
                        </div>
                    </div>

                    {supplier.status !== 'archived' && (
                        <Link href={route('suppliers.edit', supplier.id)}>
                            <Button className="flex items-center gap-2">
                                <Edit className="h-4 w-4" />
                                Edit
                            </Button>
                        </Link>
                    )}
                </div>

                <SupplierArchivedNotice supplier={supplier} />

                <div className={`grid grid-cols-1 gap-4 ${SHOW_PRODUCTS ? 'lg:grid-cols-3' : ''}`}>
                    <div className={`space-y-4 rounded-lg bg-white p-6 shadow dark:bg-gray-800 ${SHOW_PRODUCTS ? 'lg:col-span-2' : ''}`}>
                        <h2 className="font-semibold text-gray-900 dark:text-gray-100">Company details</h2>
                        <SupplierDetails supplier={supplier} />
                    </div>

                    {SHOW_PRODUCTS && (
                        <div className="rounded-lg bg-white p-6 shadow dark:bg-gray-800">
                            <h2 className="mb-4 font-semibold text-gray-900 dark:text-gray-100">
                                Products ({products.length})
                            </h2>

                            {products.length === 0 ? (
                                <p className="text-sm text-gray-500 dark:text-gray-400">
                                    This supplier has not listed any products yet.
                                </p>
                            ) : (
                                <ul className="space-y-3">
                                    {products.map((product) => (
                                        <li key={product.id} className="flex items-center gap-3">
                                            <div className="flex h-10 w-8 flex-shrink-0 items-end justify-center">
                                                {product.artwork_url ? (
                                                    <img
                                                        src={product.artwork_url}
                                                        alt={product.product_name}
                                                        style={{ height: `${Math.round(product.size_scale * 100)}%` }}
                                                        className="w-auto object-contain"
                                                    />
                                                ) : (
                                                    <Package className="h-5 w-5 text-gray-300" />
                                                )}
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <p className="truncate text-sm text-gray-800 dark:text-gray-200">
                                                    {product.product_name}
                                                </p>
                                                <p className="text-xs text-gray-500 dark:text-gray-400">
                                                    {peso(product.price)} · {product.stock_quantity} {product.unit}
                                                </p>
                                            </div>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </AppLayout>
    );
}
