import AppLayout from '@/layouts/app-layout';
import { type BreadcrumbItem } from '@/types';
import { Head, router, usePage } from '@inertiajs/react';
import {
    AlertTriangle,
    Archive,
    ArrowDown,
    ArrowUp,
    ChevronDown,
    ChevronRight,
    Layers,
    Package,
    PackageX,
    Pencil,
    Phone,
    Plus,
    RefreshCw,
    Trophy,
    Truck,
    Wrench,
    X,
} from 'lucide-react';
import { Breadcrumbs } from '@/components/breadcrumbs';
import ConfirmModal from '@/components/confirm-modal';
import { TankArt } from '@/components/tank-art';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { showAlert } from '@/lib/toast';
import { StatTile } from '@/components/stat-tile';

/**
 * Inventory — one record per physical cylinder.
 *
 * The page used to list aggregate rows ("Acetylene, quantity 71") with a form
 * that let quantity, status and last-refilled be typed over. Each cylinder is
 * now its own record: the summary shows tank types with their counts, derived
 * from the cylinders, and each type opens to its cylinders. Nothing here sets
 * a count or a status directly — they change only through Register Product,
 * Record Refill, Send Tank to Maintenance, Complete and Retire (plus rentals).
 */

type TankStatus = 'available' | 'reserved' | 'rented' | 'maintenance' | 'retired';

interface Cylinder {
    id: number;
    tank_id: string;
    status: TankStatus;
    last_refilled_at: string | null;
}

interface TankType {
    id: number;
    name: string;
    rental_rate: number;
    rate_label: string;
    image_url: string | null;
    artwork_url: string | null;
    counts: Record<TankStatus, number>;
    /** Cylinders rented in the last `movementDays`. */
    rented_recently: number;
    out_of_stock: boolean;
    non_moving: boolean;
    fast_moving: boolean;
    most_rented: boolean;
    tanks: Cylinder[];
}

interface MaintenanceRecord {
    id: number;
    tank_id: string | null;
    tank_type: string;
    condition: string;
    issue: string | null;
    status: 'pending' | 'in_maintenance' | 'done';
    started_at: string | null;
    completed_at: string | null;
}

interface Props {
    tankTypes: TankType[];
    maintenances: MaintenanceRecord[];
    conditions: string[];
    issues: string[];
    rateBasisDays: number;
    /** At or below this many available cylinders a type counts as low stock. */
    lowStockThreshold?: number;
    movementDays?: number;
    fastMovingMin?: number;
}

/** The summary cards double as filters; the dashboard links in with ?status=. */
type LabelFilter = 'out_of_stock' | 'non_moving' | 'fast_moving' | 'most_rented';
type Filter = 'all' | 'available' | 'out' | 'maintenance' | LabelFilter;

/** These filter by the type's label, each named after its field on TankType. */
const isLabelFilter = (filter: Filter): filter is LabelFilter =>
    filter === 'out_of_stock' || filter === 'non_moving' || filter === 'fast_moving' || filter === 'most_rented';

const STATUS_LABEL: Record<TankStatus, string> = {
    available: 'Available',
    reserved: 'Reserved',
    rented: 'Rented',
    maintenance: 'In Maintenance',
    retired: 'Retired',
};

const STATUS_STYLE: Record<TankStatus, string> = {
    available: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300',
    reserved: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
    rented: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300',
    maintenance: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
    retired: 'bg-gray-200 text-gray-600 dark:bg-gray-700 dark:text-gray-300',
};

const ACTIVE_STATUSES: TankStatus[] = ['available', 'reserved', 'rented', 'maintenance'];

const FILTER_STATUSES: Record<Filter, TankStatus[]> = {
    all: ACTIVE_STATUSES,
    available: ['available'],
    out: ['reserved', 'rented'],
    maintenance: ['maintenance'],
    out_of_stock: ACTIVE_STATUSES,
    non_moving: ACTIVE_STATUSES,
    fast_moving: ACTIVE_STATUSES,
    most_rented: ACTIVE_STATUSES,
};

const inputClass =
    'w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 dark:bg-gray-900 dark:border-gray-600 dark:text-gray-100';

const formatDate = (value: string | null) =>
    value ? new Date(value).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : 'Never recorded';

function initialFilter(): Filter {
    if (typeof window === 'undefined') return 'all';
    const status = new URLSearchParams(window.location.search).get('status');
    if (status === 'available' || status === 'maintenance') return status;
    // 'rented_out' is what the dashboard linked to before cylinders existed.
    if (status === 'rented' || status === 'rented_out' || status === 'out') return 'out';
    return 'all';
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
    return (
        <div className="fixed inset-0 bg-black/30 backdrop-blur-sm flex items-center justify-center z-50 p-4">
            <div className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl p-6 w-full max-w-md max-h-[90vh] overflow-y-auto">
                <div className="flex items-start justify-between gap-3 mb-4">
                    <h3 className="text-xl font-bold text-gray-800 dark:text-gray-100">{title}</h3>
                    <button onClick={onClose} className="text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300" aria-label="Close">
                        <X className="w-5 h-5" />
                    </button>
                </div>
                {children}
            </div>
        </div>
    );
}

function ModalActions({ onCancel, onConfirm, confirmText, busy }: { onCancel: () => void; onConfirm: () => void; confirmText: string; busy?: boolean }) {
    return (
        <div className="flex flex-col-reverse sm:flex-row gap-3 mt-6">
            <button
                onClick={onCancel}
                className="flex-1 px-4 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 dark:bg-gray-700 dark:text-gray-200 dark:hover:bg-gray-600 transition-colors"
            >
                Cancel
            </button>
            <button
                onClick={onConfirm}
                disabled={busy}
                className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
                {busy ? 'Saving…' : confirmText}
            </button>
        </div>
    );
}

function StatCard({ label, value, active, tone, icon, onClick }: {
    label: string; value: number; active: boolean; tone: 'blue' | 'green' | 'yellow' | 'red'; icon: ReactNode; onClick: () => void;
}) {
    // The redesign's tile, as a filter tab.
    const map = { blue: 'info', green: 'ok', yellow: 'warn', red: 'bad' } as const;

    return <StatTile label={label} value={value} tone={map[tone]} icon={icon} active={active} onClick={onClick} />;
}

export default function InventoryIndex({ tankTypes, maintenances, conditions, issues, rateBasisDays, lowStockThreshold = 10, movementDays = 30, fastMovingMin = 10 }: Props) {
    // Every guard on the server answers with a flash message.
    const { flash } = usePage<{ flash?: { success?: string; error?: string } }>().props;
    useEffect(() => {
        if (flash?.success) showAlert('Done', flash.success, 'success');
        if (flash?.error) showAlert('Could not continue', flash.error, 'error');
    }, [flash?.success, flash?.error]);

    const [filter, setFilter] = useState<Filter>(initialFilter);
    const [expanded, setExpanded] = useState<Record<number, boolean>>({});
    const [showRetired, setShowRetired] = useState(false);
    const [busy, setBusy] = useState(false);

    // Add / Edit Tank Type share one form.
    const [typeForm, setTypeForm] = useState<{ open: boolean; editing: TankType | null; name: string; rate: string; image: File | null }>({
        open: false, editing: null, name: '', rate: '', image: null,
    });
    // Register Product: an existing product, or 'new' with its name, price and picture typed here.
    const emptyUnits = { open: false, typeId: '', count: '1', name: '', rate: '', image: null as File | null };
    const [unitsForm, setUnitsForm] = useState(emptyUnits);
    const [maintenanceForm, setMaintenanceForm] = useState<{ open: boolean; typeId: string; tankIds: number[]; condition: string; issue: string; issueDetail: string }>({
        open: false, typeId: '', tankIds: [], condition: '', issue: '', issueDetail: '',
    });
    const [pending, setPending] = useState<{ kind: 'refill' | 'retire'; tank: Cylinder } | null>(null);

    const [showLowStockModal, setShowLowStockModal] = useState(false);
    const [purchaseRequestQuantities, setPurchaseRequestQuantities] = useState<Record<number, string>>({});
    const [purchaseRequestSubmitting, setPurchaseRequestSubmitting] = useState<Record<number, boolean>>({});

    const totals = useMemo(() => {
        const sum = (status: TankStatus) => tankTypes.reduce((n, type) => n + (type.counts[status] ?? 0), 0);
        const available = sum('available');
        const out = sum('reserved') + sum('rented');
        const maintenance = sum('maintenance');
        return { available, out, maintenance, total: available + out + maintenance };
    }, [tankTypes]);

    const visibleTypes = useMemo(() => {
        const ranked = [...tankTypes].sort((a, b) => b.rented_recently - a.rented_recently || a.name.localeCompare(b.name));

        if (filter === 'all') return ranked;
        if (isLabelFilter(filter)) return ranked.filter(type => type[filter]);
        return ranked.filter(type => FILTER_STATUSES[filter].some(status => (type.counts[status] ?? 0) > 0));
    }, [tankTypes, filter]);

    const labelFilters = useMemo(() => {
        const count = (filter: LabelFilter) => tankTypes.filter(type => type[filter]).length;
        const top = tankTypes.filter(type => type.most_rented);

        return [
            { key: 'out_of_stock', label: 'Out of Stock', value: count('out_of_stock'), icon: <PackageX className="w-4 h-4 text-red-500" /> },
            { key: 'non_moving', label: 'Non-Moving', value: count('non_moving'), icon: <ArrowDown className="w-4 h-4 text-red-500" /> },
            { key: 'fast_moving', label: 'Fast Moving', value: count('fast_moving'), icon: <ArrowUp className="w-4 h-4 text-green-500" /> },
            {
                key: 'most_rented',
                label: 'Most Rented',
                value: top.length > 0 ? `${top.map(type => type.name).join(', ')} (${top[0].rented_recently})` : 'None',
                icon: <Trophy className="w-4 h-4 text-blue-500" />,
            },
        ] satisfies { key: LabelFilter; label: string; value: ReactNode; icon: ReactNode }[];
    }, [tankTypes]);

    // Opening a filter from the dashboard should show the cylinders it counted.
    useEffect(() => {
        if (filter === 'all' || isLabelFilter(filter)) return;
        setExpanded(Object.fromEntries(visibleTypes.map(type => [type.id, true])));
    }, [filter, visibleTypes]);

    const lowStockItems = tankTypes.filter(type => (type.counts.available ?? 0) <= lowStockThreshold);
    const hasLowStock = lowStockItems.length > 0;
    useEffect(() => {
        if (hasLowStock) setShowLowStockModal(true);
    }, [hasLowStock]);

    const submit = (url: string, data: Record<string, unknown> | FormData, onDone: () => void) => {
        setBusy(true);
        router.post(url, data as never, {
            preserveScroll: true,
            onSuccess: onDone,
            onError: (errors) => {
                const first = Object.values(errors)[0];
                showAlert('Please check the form', typeof first === 'string' ? first : 'Something went wrong. Please try again.', 'error');
            },
            onFinish: () => setBusy(false),
        });
    };

    const openAddType = () => setTypeForm({ open: true, editing: null, name: '', rate: '', image: null });
    const openEditType = (type: TankType) =>
        setTypeForm({ open: true, editing: type, name: type.name, rate: String(type.rental_rate), image: null });
    const closeTypeForm = () => setTypeForm(prev => ({ ...prev, open: false }));

    const saveType = () => {
        if (!typeForm.name.trim() || typeForm.rate === '') {
            showAlert('Incomplete Details', 'Enter the tank type name and its rental rate.', 'warning');
            return;
        }
        const data = new FormData();
        data.append('name', typeForm.name.trim());
        data.append('rental_rate', typeForm.rate);
        if (typeForm.image) data.append('image', typeForm.image);
        if (typeForm.editing) {
            data.append('_method', 'PUT');
            submit(`/inventory/types/${typeForm.editing.id}`, data, closeTypeForm);
        } else {
            submit('/inventory/types', data, closeTypeForm);
        }
    };

    const saveUnits = () => {
        const count = parseInt(unitsForm.count, 10);
        const isNew = unitsForm.typeId === 'new';
        if (!unitsForm.typeId || !count || count < 1 || (isNew && (!unitsForm.name.trim() || unitsForm.rate === ''))) {
            showAlert(
                'Incomplete Details',
                isNew ? 'Enter the product name, its price and how many units to add.' : 'Pick a product and how many units to add.',
                'warning',
            );
            return;
        }
        const data = new FormData();
        if (isNew) {
            data.append('name', unitsForm.name.trim());
            data.append('rental_rate', unitsForm.rate);
            if (unitsForm.image) data.append('image', unitsForm.image);
        } else {
            data.append('tank_type_id', unitsForm.typeId);
        }
        data.append('count', String(count));
        submit('/inventory/units', data, () => setUnitsForm(emptyUnits));
    };

    const openMaintenance = (type?: TankType, tank?: Cylinder) =>
        setMaintenanceForm({
            open: true,
            typeId: type ? String(type.id) : '',
            tankIds: tank ? [tank.id] : [],
            condition: '',
            issue: '',
            issueDetail: '',
        });

    const maintenanceType = tankTypes.find(type => String(type.id) === maintenanceForm.typeId);
    const shelfCylinders = maintenanceType?.tanks.filter(tank => tank.status === 'available') ?? [];

    const saveMaintenance = () => {
        const issue = maintenanceForm.issue === 'Other'
            ? (maintenanceForm.issueDetail.trim() ? `Other — ${maintenanceForm.issueDetail.trim()}` : '')
            : maintenanceForm.issue;
        if (maintenanceForm.tankIds.length === 0 || !maintenanceForm.condition || !issue) {
            showAlert('Incomplete Details', 'Pick the cylinders, their condition and the issue.', 'warning');
            return;
        }
        submit('/inventory/maintenance', { tank_ids: maintenanceForm.tankIds, condition: maintenanceForm.condition, issue }, () =>
            setMaintenanceForm(prev => ({ ...prev, open: false })),
        );
    };

    const toggleCylinder = (id: number) =>
        setMaintenanceForm(prev => ({
            ...prev,
            tankIds: prev.tankIds.includes(id) ? prev.tankIds.filter(x => x !== id) : [...prev.tankIds, id],
        }));

    const confirmPending = () => {
        if (!pending) return;
        const url = pending.kind === 'refill' ? `/inventory/tanks/${pending.tank.id}/refill` : `/inventory/tanks/${pending.tank.id}/retire`;
        submit(url, {}, () => setPending(null));
    };

    const handleCreatePurchaseRequest = (item: TankType) => {
        const quantity = parseInt(purchaseRequestQuantities[item.id] ?? '10', 10);
        if (!quantity || quantity <= 0) {
            showAlert('Invalid Quantity', 'Please enter a valid quantity greater than 0.', 'warning');
            return;
        }
        setPurchaseRequestSubmitting(prev => ({ ...prev, [item.id]: true }));
        router.post('/purchase-requests', { tank_type: item.name, quantity_requested: quantity }, {
            preserveScroll: true,
            onSuccess: () => showAlert('Success', 'Purchase request created', 'success'),
            onError: (errors) => {
                const first = Object.values(errors)[0];
                showAlert('Error', typeof first === 'string' ? first : 'Failed to create purchase request. Please try again.', 'error');
            },
            onFinish: () => setPurchaseRequestSubmitting(prev => ({ ...prev, [item.id]: false })),
        });
    };

    const breadcrumbs: BreadcrumbItem[] = [
        { title: 'Dashboard', href: '/dashboard' },
        { title: 'Inventory', href: '/inventory' },
    ];

    const th = 'text-left py-3 px-4 font-semibold text-gray-700 dark:text-gray-300';
    const td = 'py-3 px-4 text-gray-800 dark:text-gray-100';
    const badge = 'px-2 py-0.5 text-xs rounded-full font-medium whitespace-nowrap';
    const linkButton = 'inline-flex items-center gap-1 font-medium disabled:opacity-40 disabled:cursor-not-allowed';

    return (
        <AppLayout>
            <Head title="Inventory - Admin" />
            <div className="min-h-screen bg-gray-50 dark:bg-gray-900 p-4 sm:p-6">
                <div className="flex items-center space-x-2 text-sm text-muted-foreground mb-6">
                    <Breadcrumbs breadcrumbs={breadcrumbs} />
                </div>

                {/* Header */}
                <div className="mb-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 animate-fadeInUp">
                    <div>
                        <h1 className="text-3xl font-bold text-gray-800 dark:text-gray-100 mb-2">Inventory</h1>
                        <p className="text-gray-600 dark:text-gray-400">Tank types and every physical cylinder, each with its own Tank ID</p>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-3 w-full sm:w-auto">
                        <button
                            onClick={openAddType}
                            className="w-full sm:w-auto justify-center px-4 py-2 bg-white text-blue-700 border border-blue-600 rounded-lg hover:bg-blue-50 dark:bg-gray-800 dark:text-blue-300 dark:hover:bg-gray-700 transition-colors flex items-center"
                        >
                            <Plus className="w-4 h-4 mr-2" />
                            Add Tank Type
                        </button>
                        <button
                            onClick={() => setUnitsForm({ ...emptyUnits, open: true, typeId: tankTypes.length === 0 ? 'new' : '' })}
                            className="w-full sm:w-auto justify-center px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors flex items-center disabled:opacity-50"
                        >
                            <Layers className="w-4 h-4 mr-2" />
                            Register Product
                        </button>
                    </div>
                </div>

                {/* Stats — counted from the cylinders, never stored */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
                    <StatCard label="Total Tanks" value={totals.total} tone="blue" active={filter === 'all'} onClick={() => setFilter('all')} icon={<Package className="w-6 h-6" />} />
                    <StatCard label="Available" value={totals.available} tone="green" active={filter === 'available'} onClick={() => setFilter('available')} icon={<Package className="w-6 h-6" />} />
                    <StatCard label="On Rental" value={totals.out} tone="yellow" active={filter === 'out'} onClick={() => setFilter('out')} icon={<Truck className="w-6 h-6" />} />
                    <StatCard label="In Maintenance" value={totals.maintenance} tone="red" active={filter === 'maintenance'} onClick={() => setFilter('maintenance')} icon={<Wrench className="w-6 h-6" />} />
                </div>

                {/* Tank types */}
                <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6 animate-fadeInUp">
                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-4">
                        <div>
                            <h2 className="text-xl font-bold text-gray-800 dark:text-gray-100">Tank Types</h2>
                            <p className="text-xs text-gray-500 dark:text-gray-400">
                                Rental rate is per cylinder for a {rateBasisDays}-day rental. Open a type to see its cylinders.
                                {' '}Most rented first. Fast Moving is {fastMovingMin}+ rented in {movementDays} days; Non-Moving is in stock with none rented.
                            </p>
                        </div>
                        <label className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-400">
                            <input type="checkbox" checked={showRetired} onChange={(e) => setShowRetired(e.target.checked)} className="rounded border-gray-300" />
                            Show retired cylinders
                        </label>
                    </div>

                    {/* Filters on the table below: pressing the active one clears it. */}
                    <div className="flex flex-wrap gap-2 mb-4">
                        {labelFilters.map((item) => {
                            const active = filter === item.key;

                            return (
                                <button
                                    key={item.key}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() => setFilter(active ? 'all' : item.key)}
                                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                                        active
                                            ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-400 dark:bg-blue-900/30 dark:text-blue-200'
                                            : 'border-gray-200 text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-700/50'
                                    }`}
                                >
                                    {item.icon}
                                    {item.label}
                                    <span className="font-semibold tabular-nums">{item.value}</span>
                                </button>
                            );
                        })}
                    </div>

                    <div className="overflow-x-auto">
                        <table className="min-w-max w-full text-sm">
                            <thead>
                                <tr className="border-b border-gray-200 dark:border-gray-700">
                                    <th className={th}></th>
                                    <th className={th}>Movement</th>
                                    <th className={th}>Image</th>
                                    <th className={th}>Tank Type</th>
                                    <th className={th}>Most Rented</th>
                                    <th className={th}>Rental Rate</th>
                                    <th className={th}>Available</th>
                                    <th className={th}>Reserved</th>
                                    <th className={th}>Rented</th>
                                    <th className={th}>Maintenance</th>
                                    <th className={th}>Rented ({movementDays} days)</th>
                                    <th className={th}>Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {visibleTypes.length === 0 && (
                                    <tr>
                                        <td colSpan={12} className="py-12 text-center text-gray-500 dark:text-gray-400">
                                            {tankTypes.length === 0 ? 'No tank types yet. Add one, then register its cylinders.' : 'No tank types match this filter.'}
                                        </td>
                                    </tr>
                                )}
                                {visibleTypes.map((type) => {
                                    const isOpen = !!expanded[type.id];
                                    const low = (type.counts.available ?? 0) <= lowStockThreshold;
                                    const statuses: TankStatus[] = [...FILTER_STATUSES[filter], ...(showRetired ? ['retired' as TankStatus] : [])];
                                    const cylinders = type.tanks.filter(tank => statuses.includes(tank.status));

                                    return (
                                        <FragmentRows key={type.id}>
                                            <tr className="border-b border-gray-100 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700/50">
                                                <td className="py-3 pl-4">
                                                    <button
                                                        onClick={() => setExpanded(prev => ({ ...prev, [type.id]: !isOpen }))}
                                                        className="text-gray-500 hover:text-blue-600"
                                                        aria-label={isOpen ? `Hide ${type.name} cylinders` : `Show ${type.name} cylinders`}
                                                    >
                                                        {isOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                    </button>
                                                </td>
                                                <td className="py-3 px-4">
                                                    {type.fast_moving && <ArrowUp className="w-5 h-5 text-green-500" role="img" aria-label="Fast Moving" />}
                                                    {type.non_moving && <ArrowDown className="w-5 h-5 text-red-500" role="img" aria-label="Non-Moving" />}
                                                </td>
                                                <td className="py-3 px-4">
                                                    <div className="w-12 h-12 flex items-center justify-center">
                                                        <TankArt src={type.image_url} fallbackSrc={type.artwork_url} alt={type.name} className="h-12" />
                                                    </div>
                                                </td>
                                                <td className={`${td} font-medium`}>{type.name}</td>
                                                <td className="py-3 px-4">
                                                    {type.most_rented && (
                                                        <span className={`${badge} inline-flex items-center gap-1 bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300`}>
                                                            <Trophy className="w-3 h-3" /> Most Rented
                                                        </span>
                                                    )}
                                                </td>
                                                <td className={td}>{type.rate_label}</td>
                                                <td className="py-3 px-4">
                                                    <div className="flex items-center gap-2">
                                                        <span className={`font-semibold ${low ? 'text-red-600 dark:text-red-400' : 'text-gray-800 dark:text-gray-100'}`}>
                                                            {type.counts.available}
                                                        </span>
                                                        {type.out_of_stock && (
                                                            <span className={`${badge} bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300`}>Out of Stock</span>
                                                        )}
                                                        {low && !type.out_of_stock && (
                                                            <span className="px-2 py-0.5 text-xs rounded-full bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300 font-medium">Low Stock</span>
                                                        )}
                                                    </div>
                                                </td>
                                                <td className={td}>{type.counts.reserved}</td>
                                                <td className={td}>{type.counts.rented}</td>
                                                <td className={td}>{type.counts.maintenance}</td>
                                                <td className={td}>{type.rented_recently}</td>
                                                <td className="py-3 px-4">
                                                    <div className="flex flex-wrap gap-3">
                                                        <button onClick={() => openEditType(type)} className={`${linkButton} text-blue-600 hover:text-blue-800 dark:text-blue-400`}>
                                                            <Pencil className="w-3.5 h-3.5" /> Edit Tank Type
                                                        </button>
                                                        <button
                                                            onClick={() => setUnitsForm({ ...emptyUnits, open: true, typeId: String(type.id) })}
                                                            className={`${linkButton} text-blue-600 hover:text-blue-800 dark:text-blue-400`}
                                                        >
                                                            <Layers className="w-3.5 h-3.5" /> Register Product
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                            {isOpen && (
                                                <tr className="border-b border-gray-100 dark:border-gray-700 bg-gray-50 dark:bg-gray-900/40">
                                                    <td colSpan={12} className="px-4 py-3">
                                                        {cylinders.length === 0 ? (
                                                            <p className="py-4 text-center text-gray-500 dark:text-gray-400">
                                                                No units to show. Use Register Product to add them.
                                                            </p>
                                                        ) : (
                                                            <table className="w-full text-sm">
                                                                <thead>
                                                                    <tr className="text-xs uppercase tracking-wide text-gray-500 dark:text-gray-400">
                                                                        <th className="text-left py-2 px-3">Tank ID</th>
                                                                        <th className="text-left py-2 px-3">Status</th>
                                                                        <th className="text-left py-2 px-3">Last Refilled</th>
                                                                        <th className="text-left py-2 px-3">Actions</th>
                                                                    </tr>
                                                                </thead>
                                                                <tbody>
                                                                    {cylinders.map((tank) => (
                                                                        <tr key={tank.id} className="border-t border-gray-200 dark:border-gray-700">
                                                                            <td className="py-2 px-3 font-mono font-medium text-gray-800 dark:text-gray-100">{tank.tank_id}</td>
                                                                            <td className="py-2 px-3">
                                                                                <span className={`px-2 py-1 text-xs rounded-full ${STATUS_STYLE[tank.status]}`}>{STATUS_LABEL[tank.status]}</span>
                                                                            </td>
                                                                            <td className="py-2 px-3 text-gray-700 dark:text-gray-300">{formatDate(tank.last_refilled_at)}</td>
                                                                            <td className="py-2 px-3">
                                                                                <div className="flex flex-wrap gap-3">
                                                                                    <button
                                                                                        onClick={() => setPending({ kind: 'refill', tank })}
                                                                                        disabled={tank.status !== 'available' && tank.status !== 'maintenance'}
                                                                                        className={`${linkButton} text-blue-600 hover:text-blue-800 dark:text-blue-400`}
                                                                                    >
                                                                                        <RefreshCw className="w-3.5 h-3.5" /> Record Refill
                                                                                    </button>
                                                                                    <button
                                                                                        onClick={() => openMaintenance(type, tank)}
                                                                                        disabled={tank.status !== 'available'}
                                                                                        className={`${linkButton} text-amber-600 hover:text-amber-800 dark:text-amber-400`}
                                                                                    >
                                                                                        <Wrench className="w-3.5 h-3.5" /> Send to Maintenance
                                                                                    </button>
                                                                                    <button
                                                                                        onClick={() => setPending({ kind: 'retire', tank })}
                                                                                        disabled={tank.status === 'reserved' || tank.status === 'rented' || tank.status === 'retired'}
                                                                                        className={`${linkButton} text-red-600 hover:text-red-800 dark:text-red-400`}
                                                                                    >
                                                                                        <Archive className="w-3.5 h-3.5" /> Retire
                                                                                    </button>
                                                                                </div>
                                                                            </td>
                                                                        </tr>
                                                                    ))}
                                                                </tbody>
                                                            </table>
                                                        )}
                                                    </td>
                                                </tr>
                                            )}
                                        </FragmentRows>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </div>

                {/* Maintenance */}
                <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6 mt-8 animate-fadeInUp">
                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-4">
                        <h2 className="text-xl font-bold text-gray-800 dark:text-gray-100">Maintenance</h2>
                        <button
                            onClick={() => openMaintenance()}
                            disabled={totals.available === 0}
                            className="w-full sm:w-auto justify-center px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors flex items-center disabled:opacity-50"
                        >
                            <Wrench className="w-4 h-4 mr-2" />
                            Send Tank to Maintenance
                        </button>
                    </div>

                    <div className="overflow-x-auto">
                        <table className="min-w-max w-full text-sm">
                            <thead>
                                <tr className="border-b border-gray-200 dark:border-gray-700">
                                    <th className={th}>Tank ID</th>
                                    <th className={th}>Tank Type</th>
                                    <th className={th}>Condition</th>
                                    <th className={th}>Issue</th>
                                    <th className={th}>Status</th>
                                    <th className={th}>Sent</th>
                                    <th className={th}>Completed</th>
                                    <th className={th}>Action</th>
                                </tr>
                            </thead>
                            <tbody>
                                {maintenances.length === 0 && (
                                    <tr>
                                        <td colSpan={8} className="py-12 text-center text-gray-500 dark:text-gray-400">No maintenance records yet.</td>
                                    </tr>
                                )}
                                {maintenances.map((record) => (
                                    <tr key={record.id} className="border-b border-gray-100 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700/50">
                                        <td className={`${td} font-mono font-medium`}>{record.tank_id ?? '—'}</td>
                                        <td className={td}>{record.tank_type}</td>
                                        <td className={td}>{record.condition}</td>
                                        <td className={td}>{record.issue ?? '—'}</td>
                                        <td className="py-3 px-4">
                                            {record.status === 'done' ? (
                                                <span className="px-2 py-1 text-xs rounded-full bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300">Done</span>
                                            ) : (
                                                <span className="px-2 py-1 text-xs rounded-full bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300">In Maintenance</span>
                                            )}
                                        </td>
                                        <td className={td}>{record.started_at ? formatDate(record.started_at) : '—'}</td>
                                        <td className={td}>{record.completed_at ? formatDate(record.completed_at) : '—'}</td>
                                        <td className="py-3 px-4">
                                            {record.status !== 'done' && (
                                                <button
                                                    onClick={() => submit(`/inventory/maintenance/${record.id}/complete`, {}, () => undefined)}
                                                    disabled={busy}
                                                    className={`${linkButton} text-green-600 hover:text-green-800 dark:text-green-400`}
                                                >
                                                    Complete — back to shelf
                                                </button>
                                            )}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>

                {/* Add / Edit Tank Type */}
                {typeForm.open && (
                    <Modal title={typeForm.editing ? 'Edit Tank Type' : 'Add Tank Type'} onClose={closeTypeForm}>
                        <div className="space-y-4">
                            <div>
                                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Tank Type Name</label>
                                <input value={typeForm.name} onChange={(e) => setTypeForm({ ...typeForm, name: e.target.value })} className={inputClass} placeholder="e.g. Acetylene" />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Rental Rate (₱ per cylinder / {rateBasisDays} days)</label>
                                <input type="number" min="0" step="0.01" value={typeForm.rate} onChange={(e) => setTypeForm({ ...typeForm, rate: e.target.value })} className={inputClass} placeholder="0.00" />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Tank Type Image</label>
                                <input type="file" accept="image/*" onChange={(e) => setTypeForm({ ...typeForm, image: e.target.files?.[0] ?? null })} className={inputClass} />
                                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">Optional. Without one, the catalogue drawing for this gas is shown.</p>
                            </div>
                            {typeForm.editing ? (
                                <p className="text-xs text-gray-500 dark:text-gray-400">
                                    Quantity, status and last refilled are not edited here — they come from the cylinders themselves.
                                </p>
                            ) : (
                                <p className="text-xs text-gray-500 dark:text-gray-400">After adding the type, use Register Product to add its units.</p>
                            )}
                        </div>
                        <ModalActions onCancel={closeTypeForm} onConfirm={saveType} confirmText={typeForm.editing ? 'Save Changes' : 'Add Tank Type'} busy={busy} />
                    </Modal>
                )}

                {/* Register Product */}
                {unitsForm.open && (
                    <Modal title="Register Product" onClose={() => setUnitsForm(emptyUnits)}>
                        <div className="space-y-4">
                            <div>
                                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Product</label>
                                <select value={unitsForm.typeId} onChange={(e) => setUnitsForm({ ...unitsForm, typeId: e.target.value })} className={inputClass}>
                                    <option value="">Select a product</option>
                                    {tankTypes.map((type) => (
                                        <option key={type.id} value={type.id}>{type.name}</option>
                                    ))}
                                    <option value="new">+ New product…</option>
                                </select>
                            </div>
                            {unitsForm.typeId === 'new' && (
                                <div className="space-y-4 rounded-lg border border-blue-200 bg-blue-50/50 p-3 dark:border-blue-800 dark:bg-blue-900/10">
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Product Name</label>
                                        <input value={unitsForm.name} onChange={(e) => setUnitsForm({ ...unitsForm, name: e.target.value })} className={inputClass} placeholder="e.g. Carbon Dioxide (CO2)" />
                                    </div>
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Price (₱ per unit / {rateBasisDays} days)</label>
                                        <input type="number" min="1" step="0.01" value={unitsForm.rate} onChange={(e) => setUnitsForm({ ...unitsForm, rate: e.target.value })} className={inputClass} placeholder="0.00" />
                                    </div>
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Picture</label>
                                        <input type="file" accept="image/*" onChange={(e) => setUnitsForm({ ...unitsForm, image: e.target.files?.[0] ?? null })} className={inputClass} />
                                        <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">Optional.</p>
                                    </div>
                                </div>
                            )}
                            <div>
                                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">How many units</label>
                                <input type="number" min="1" max="200" value={unitsForm.count} onChange={(e) => setUnitsForm({ ...unitsForm, count: e.target.value })} className={inputClass} />
                            </div>
                            <p className="text-xs text-gray-500 dark:text-gray-400">
                                Each unit gets its own ID, is marked Available and gets today as its first refill.
                            </p>
                        </div>
                        <ModalActions onCancel={() => setUnitsForm(emptyUnits)} onConfirm={saveUnits} confirmText="Register Product" busy={busy} />
                    </Modal>
                )}

                {/* Send Tank to Maintenance */}
                {maintenanceForm.open && (
                    <Modal title="Send Tank to Maintenance" onClose={() => setMaintenanceForm({ ...maintenanceForm, open: false })}>
                        <div className="space-y-4">
                            <div>
                                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Tank Type</label>
                                <select
                                    value={maintenanceForm.typeId}
                                    onChange={(e) => setMaintenanceForm({ ...maintenanceForm, typeId: e.target.value, tankIds: [] })}
                                    className={inputClass}
                                >
                                    <option value="">Select Tank Type</option>
                                    {tankTypes.map((type) => (
                                        <option key={type.id} value={type.id} disabled={(type.counts.available ?? 0) === 0}>
                                            {type.name} ({type.counts.available} on the shelf)
                                        </option>
                                    ))}
                                </select>
                            </div>

                            {maintenanceType && (
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                                        Tank IDs ({maintenanceForm.tankIds.length} selected)
                                    </label>
                                    {shelfCylinders.length === 0 ? (
                                        <p className="text-sm text-gray-500 dark:text-gray-400">No {maintenanceType.name} cylinders are on the shelf.</p>
                                    ) : (
                                        <div className="grid grid-cols-2 gap-2 max-h-48 overflow-y-auto border border-gray-200 dark:border-gray-700 rounded-lg p-2">
                                            {shelfCylinders.map((tank) => (
                                                <label key={tank.id} className="flex items-center gap-2 text-sm font-mono text-gray-800 dark:text-gray-100">
                                                    <input type="checkbox" checked={maintenanceForm.tankIds.includes(tank.id)} onChange={() => toggleCylinder(tank.id)} className="rounded border-gray-300" />
                                                    {tank.tank_id}
                                                </label>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}

                            <div>
                                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Condition</label>
                                <select value={maintenanceForm.condition} onChange={(e) => setMaintenanceForm({ ...maintenanceForm, condition: e.target.value })} className={inputClass}>
                                    <option value="">What state is it in?</option>
                                    {conditions.map((condition) => (
                                        <option key={condition} value={condition}>{condition}</option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Issue</label>
                                <select value={maintenanceForm.issue} onChange={(e) => setMaintenanceForm({ ...maintenanceForm, issue: e.target.value })} className={inputClass}>
                                    <option value="">Why is it being sent?</option>
                                    {issues.map((issue) => (
                                        <option key={issue} value={issue}>{issue}</option>
                                    ))}
                                </select>
                                {maintenanceForm.issue === 'Other' && (
                                    <input
                                        value={maintenanceForm.issueDetail}
                                        onChange={(e) => setMaintenanceForm({ ...maintenanceForm, issueDetail: e.target.value })}
                                        className={`${inputClass} mt-2`}
                                        placeholder="Describe the issue"
                                        maxLength={200}
                                    />
                                )}
                            </div>
                        </div>
                        <ModalActions onCancel={() => setMaintenanceForm({ ...maintenanceForm, open: false })} onConfirm={saveMaintenance} confirmText="Send to Maintenance" busy={busy} />
                    </Modal>
                )}

                <ConfirmModal
                    isOpen={pending !== null}
                    onClose={() => setPending(null)}
                    onConfirm={confirmPending}
                    title={pending?.kind === 'retire' ? 'Retire this cylinder?' : 'Record a refill?'}
                    message={
                        pending?.kind === 'retire'
                            ? `${pending.tank.tank_id} will be taken out of service for good. Its record and history are kept.`
                            : `Record that ${pending?.tank.tank_id ?? ''} was refilled today.`
                    }
                    confirmText={pending?.kind === 'retire' ? 'Retire' : 'Record Refill'}
                    type={pending?.kind === 'retire' ? 'danger' : 'info'}
                />

                {/* Low Stock Alert */}
                {showLowStockModal && hasLowStock && (
                    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
                        <div className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl p-6 w-full max-w-lg max-h-[90vh] overflow-y-auto">
                            <div className="flex items-start justify-between gap-3 mb-4">
                                <div className="flex items-center gap-3">
                                    <div className="w-10 h-10 bg-red-100 dark:bg-red-900/40 rounded-full flex items-center justify-center">
                                        <AlertTriangle className="w-6 h-6 text-red-600 dark:text-red-400" />
                                    </div>
                                    <h3 className="text-xl font-bold text-red-700 dark:text-red-400">Low Stock Alert!</h3>
                                </div>
                                <button onClick={() => setShowLowStockModal(false)} className="text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300">
                                    <X className="w-5 h-5" />
                                </button>
                            </div>

                            <p className="text-gray-600 dark:text-gray-400 mb-4">
                                The following items are running low on stock. Please contact your supplier to restock:
                            </p>

                            <div className="space-y-2 max-h-48 overflow-y-auto mb-4">
                                {lowStockItems.map((item) => (
                                    <div key={item.id} className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 bg-red-50 dark:bg-red-900/20 rounded-lg p-3">
                                        <div>
                                            <p className="font-semibold text-gray-800 dark:text-gray-100">{item.name}</p>
                                            <p className="text-sm text-red-600 dark:text-red-400">Only {item.counts.available} available</p>
                                        </div>
                                        <div className="flex items-center gap-2 w-full sm:w-auto">
                                            <input
                                                type="number"
                                                min="1"
                                                value={purchaseRequestQuantities[item.id] ?? '10'}
                                                onChange={(e) => setPurchaseRequestQuantities(prev => ({ ...prev, [item.id]: e.target.value }))}
                                                className="w-16 px-2 py-1.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-400 dark:bg-gray-900 dark:border-gray-600 dark:text-gray-100"
                                                aria-label={`Quantity to request for ${item.name}`}
                                            />
                                            <button
                                                onClick={() => handleCreatePurchaseRequest(item)}
                                                disabled={!!purchaseRequestSubmitting[item.id]}
                                                className="px-3 py-1.5 text-sm bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                                            >
                                                {purchaseRequestSubmitting[item.id] ? 'Requesting...' : 'Action'}
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                            <p className="text-xs text-gray-500 dark:text-gray-400 mb-4 -mt-2">
                                Click "Action" to create a purchase request for a tank type. An admin can convert it into a purchase order from the Purchase Order page.
                            </p>

                            <div className="bg-yellow-50 dark:bg-yellow-900/20 rounded-lg p-4 mb-4">
                                <div className="flex items-center gap-2 mb-2">
                                    <Phone className="w-5 h-5 text-yellow-600 dark:text-yellow-400" />
                                    <p className="font-semibold text-yellow-800 dark:text-yellow-300">Action Required</p>
                                </div>
                                <p className="text-sm text-yellow-700 dark:text-yellow-400">
                                    Contact your supplier immediately to restock these items to avoid running out of inventory.
                                </p>
                            </div>

                            <div className="flex flex-col-reverse sm:flex-row gap-3">
                                <button
                                    onClick={() => setShowLowStockModal(false)}
                                    className="flex-1 px-4 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 dark:bg-gray-700 dark:text-gray-200 dark:hover:bg-gray-600 transition-colors"
                                >
                                    Dismiss
                                </button>
                                <a href="/suppliers" className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-center">
                                    Contact Suppliers
                                </a>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </AppLayout>
    );
}

/** A type's row and its expanded cylinders share one key. */
function FragmentRows({ children }: { children: ReactNode }) {
    return <>{children}</>;
}
