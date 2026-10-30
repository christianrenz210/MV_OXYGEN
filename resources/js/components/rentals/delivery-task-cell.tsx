import { router } from '@inertiajs/react';
import { AlertTriangle, CalendarClock, CheckCircle2, PackageCheck, Store, Truck, UserPlus, X } from 'lucide-react';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { type TravelEta } from '@/components/rider/types';

/**
 * Section K on the admin's Rentals list and in Status & Actions on a rental:
 * who is delivering or collecting, and the next step — Assign Rider (or
 * Release at Store) once approved, Reschedule / Reassign after a failed
 * attempt, Assign Pickup on a delivered rental, Confirm Received once the
 * rider has collected the tanks.
 */

export interface AdminTask {
    id: number;
    code: string;
    type: 'delivery' | 'pickup';
    status: 'assigned' | 'in_progress' | 'completed' | 'failed' | 'cancelled';
    scheduled_date: string;
    failed_reason: string | null;
    failed_note: string | null;
    rider?: { id: number; name: string } | null;
    /** An open delivery: the drive from the store (TravelEstimate). */
    eta?: TravelEta | null;
}

/** A rider in the picker; one without a verified valid ID cannot be chosen. */
export interface RiderOption {
    id: number;
    name: string;
    id_verified?: boolean;
}

interface Props {
    request: { id: number; status: string; delivery_tasks?: AdminTask[]; fulfillment_method?: string | null; address?: string | null; recipient_name?: string | null; customer?: { name?: string } | null };
    riders: RiderOption[];
    today: string;
    onConfirmReceived: (id: number) => void;
    /** 'lg': full-width buttons, for Status & Actions on the rental page. */
    size?: 'sm' | 'lg';
}

const latest = (tasks: AdminTask[] | undefined, type: AdminTask['type']) => [...(tasks ?? [])].reverse().find((t) => t.type === type) ?? null;

const fmt = (d: string) => new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' });

const STATUS_LABEL: Record<AdminTask['status'], string> = {
    assigned: 'Assigned',
    in_progress: 'In Progress',
    completed: 'Completed',
    failed: 'Failed',
    cancelled: 'Cancelled',
};

function Chip({ task }: { task: AdminTask }) {
    const tone =
        task.status === 'failed'
            ? 'border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-900/30 dark:text-red-300'
            : task.status === 'completed'
              ? 'border-green-200 bg-green-50 text-green-700 dark:border-green-800 dark:bg-green-900/30 dark:text-green-300'
              : task.status === 'in_progress'
                ? 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-900/30 dark:text-amber-300'
                : 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-900/30 dark:text-blue-300';
    return (
        <span className={`inline-flex flex-col rounded-md border px-2 py-1 text-[11px] leading-tight ${tone}`} title={task.failed_note ?? undefined}>
            <span className="font-semibold">
                {task.code} · {STATUS_LABEL[task.status]}
            </span>
            <span>
                {task.status === 'failed' ? task.failed_reason : `${task.rider?.name ?? 'Rider'} · ${fmt(task.scheduled_date)}`}
            </span>
            {task.eta && <span className="opacity-80">{task.eta.arrival ? `ETA ${task.eta.arrival} · ${task.eta.label.replace('≈ ', '')}` : task.eta.label}</span>}
        </span>
    );
}

// The customer collects a Store Pickup order at the counter: no rider goes out.
export const isStorePickup = (r: Props['request']) => r.fulfillment_method === 'pickup' || ['Pickup at Store', 'Pickup'].includes((r.address ?? '').trim());

export function DeliveryTaskCell({ request, riders, today, onConfirmReceived, size = 'sm' }: Props) {
    const [dialog, setDialog] = useState<null | { kind: 'delivery' | 'pickup'; title: string; riderId: number | '' }>(null);
    const [releasing, setReleasing] = useState(false);
    const storePickup = isStorePickup(request);
    const delivery = latest(request.delivery_tasks, 'delivery');
    const pickup = latest(request.delivery_tasks, 'pickup');
    const deliveryOpen = delivery && (delivery.status === 'assigned' || delivery.status === 'in_progress');
    const pickupOpen = pickup && (pickup.status === 'assigned' || pickup.status === 'in_progress');

    // Approved or preparing: the tank is ready to go out (the dispatch accepts both).
    const ready = request.status === 'approved' || request.status === 'preparing';
    const lg = size === 'lg';
    const button = lg
        ? 'flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium text-white transition-colors'
        : 'inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium text-white transition-colors';
    const icon = lg ? 'h-4 w-4' : 'h-3 w-3';
    const group = lg ? 'flex flex-col items-stretch gap-2' : 'inline-flex flex-wrap items-center gap-1.5';

    if (storePickup) {
        return (
            <>
                {ready && (
                    <button type="button" onClick={() => setReleasing(true)} className={`${button} bg-teal-600 hover:bg-teal-700`}>
                        <Store className={icon} /> Release at Store
                    </button>
                )}
                {request.status === 'delivered' && (
                    <button type="button" onClick={() => onConfirmReceived(request.id)} className={`${button} bg-green-600 hover:bg-green-700`}>
                        <PackageCheck className={icon} /> Returned at Store
                    </button>
                )}
                {releasing && (
                    <ReleaseDialog
                        requestId={request.id}
                        defaultName={request.recipient_name || request.customer?.name || ''}
                        onClose={() => setReleasing(false)}
                    />
                )}
            </>
        );
    }

    return (
        <>
            {ready &&
                (delivery && deliveryOpen ? (
                    <Chip task={delivery} />
                ) : delivery?.status === 'failed' ? (
                    <span className={group}>
                        <Chip task={delivery} />
                        <button
                            type="button"
                            onClick={() => setDialog({ kind: 'delivery', title: `Reschedule or Reassign ${delivery.code}`, riderId: delivery.rider?.id ?? '' })}
                            className={`${button} bg-amber-600 hover:bg-amber-700`}
                        >
                            <CalendarClock className={icon} /> Reschedule / Reassign
                        </button>
                    </span>
                ) : (
                    <button type="button" onClick={() => setDialog({ kind: 'delivery', title: 'Assign Rider', riderId: '' })} className={`${button} bg-blue-600 hover:bg-blue-700`}>
                        <UserPlus className={icon} /> Assign Rider
                    </button>
                ))}

            {request.status === 'in_transit' && delivery && <Chip task={delivery} />}

            {request.status === 'delivered' &&
                (pickup && pickupOpen ? (
                    <Chip task={pickup} />
                ) : pickup?.status === 'completed' ? (
                    <span className={group}>
                        <span className="inline-flex items-center gap-1 rounded-md border border-green-200 bg-green-50 px-2 py-1 text-[11px] font-semibold text-green-700 dark:border-green-800 dark:bg-green-900/30 dark:text-green-300">
                            <CheckCircle2 className="h-3 w-3" /> Picked up — confirm received
                        </span>
                        <button type="button" onClick={() => onConfirmReceived(request.id)} className={`${button} bg-green-600 hover:bg-green-700`}>
                            <PackageCheck className={icon} /> Confirm Received
                        </button>
                    </span>
                ) : (
                    <span className={group}>
                        {pickup?.status === 'failed' && <Chip task={pickup} />}
                        <button
                            type="button"
                            onClick={() =>
                                setDialog({
                                    kind: 'pickup',
                                    title: pickup?.status === 'failed' ? `Reschedule or Reassign ${pickup.code}` : 'Assign Return Pickup',
                                    riderId: pickup?.rider?.id ?? '',
                                })
                            }
                            className={`${button} bg-violet-600 hover:bg-violet-700`}
                        >
                            <Truck className={icon} /> {pickup?.status === 'failed' ? 'Reschedule Pickup' : 'Assign Pickup'}
                        </button>
                    </span>
                ))}

            {dialog && (
                <AssignDialog
                    title={dialog.title}
                    kind={dialog.kind}
                    riders={riders}
                    today={today}
                    initialRider={dialog.riderId}
                    requestId={request.id}
                    onClose={() => setDialog(null)}
                />
            )}
        </>
    );
}

/** Store Pickup handed over at the counter: who took the tanks. */
function ReleaseDialog({ requestId, defaultName, onClose }: { requestId: number; defaultName: string; onClose: () => void }) {
    const [name, setName] = useState(defaultName);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);

    const submit = () => {
        setBusy(true);
        router.post(
            `/rentals/${requestId}/release-at-store`,
            { received_by: name },
            {
                preserveScroll: true,
                onError: (e) => setError(e.received_by ?? 'Could not release.'),
                onSuccess: (page) => {
                    const refused = (page.props as { flash?: { error?: string | null } }).flash?.error;
                    if (refused) setError(refused);
                    else onClose();
                },
                onFinish: () => setBusy(false),
            },
        );
    };

    return createPortal(
        <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
            <div className="w-full max-w-sm rounded-xl bg-white p-6 text-left shadow-2xl dark:bg-gray-800">
                <div className="mb-4 flex items-start justify-between gap-3">
                    <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">Release at Store</h3>
                    <button type="button" onClick={onClose} aria-label="Close" className="text-gray-400 hover:text-gray-600">
                        <X className="h-5 w-5" />
                    </button>
                </div>
                <p className="mb-4 text-sm text-gray-600 dark:text-gray-400">
                    A Store Pickup: the customer takes the tanks at the counter, so no rider is sent. Releasing starts the rental.
                </p>
                <label className="block">
                    <span className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">Received by</span>
                    <input
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100"
                    />
                    {error && <span className="mt-1 block text-xs text-red-600">{error}</span>}
                </label>
                <div className="mt-4 flex gap-2">
                    <button type="button" onClick={onClose} className="flex-1 rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 dark:border-gray-600 dark:text-gray-200">
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={submit}
                        disabled={busy || !name.trim()}
                        className="flex-1 rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
                    >
                        {busy ? 'Releasing…' : 'Release'}
                    </button>
                </div>
            </div>
        </div>,
        document.body,
    );
}

function AssignDialog({
    title,
    kind,
    riders,
    today,
    initialRider,
    requestId,
    onClose,
}: {
    title: string;
    kind: 'delivery' | 'pickup';
    riders: RiderOption[];
    today: string;
    initialRider: number | '';
    requestId: number;
    onClose: () => void;
}) {
    const [riderId, setRiderId] = useState<number | ''>(initialRider);
    const [date, setDate] = useState(today);
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [busy, setBusy] = useState(false);

    const submit = () => {
        setBusy(true);
        router.post(
            `/rentals/${requestId}/${kind === 'delivery' ? 'assign-rider' : 'assign-pickup'}`,
            { rider_id: riderId, scheduled_date: date },
            {
                preserveScroll: true,
                onError: (e) => setErrors(e),
                // A refusal (no verified ID, Store Pickup…) comes back as a flash error: keep the dialog open and say why.
                onSuccess: (page) => {
                    const refused = (page.props as { flash?: { error?: string | null } }).flash?.error;
                    if (refused) setErrors({ rider_id: refused });
                    else onClose();
                },
                onFinish: () => setBusy(false),
            },
        );
    };

    const field =
        'w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100';

    // On document.body: a table cell is no place for a fixed dialog.
    return createPortal(
        <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
            <div className="w-full max-w-sm rounded-xl bg-white p-6 text-left shadow-2xl dark:bg-gray-800">
                <div className="mb-4 flex items-start justify-between gap-3">
                    <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">{title}</h3>
                    <button type="button" onClick={onClose} aria-label="Close" className="text-gray-400 hover:text-gray-600">
                        <X className="h-5 w-5" />
                    </button>
                </div>
                <p className="mb-4 text-sm text-gray-600 dark:text-gray-400">
                    {kind === 'delivery'
                        ? 'The rider sees it under Assigned Tasks and presses Start Delivery when leaving with the tanks.'
                        : 'The rider collects the tanks; you confirm when they are received, which puts them back on the shelf.'}
                </p>
                {riders.length === 0 ? (
                    <p className="flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-900/30 dark:text-amber-200">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> There is no active delivery rider account yet.
                    </p>
                ) : (
                    <div className="space-y-4">
                        <label className="block">
                            <span className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">Rider</span>
                            <select value={riderId} onChange={(e) => setRiderId(e.target.value ? Number(e.target.value) : '')} className={field}>
                                <option value="">Choose a rider…</option>
                                {riders.map((r) => (
                                    <option key={r.id} value={r.id} disabled={r.id_verified === false}>
                                        {r.name}
                                        {r.id_verified === false ? ' — valid ID not verified' : ''}
                                    </option>
                                ))}
                            </select>
                            {errors.rider_id && <span className="mt-1 block text-xs text-red-600">{errors.rider_id}</span>}
                            {riders.some((r) => r.id_verified === false) && (
                                <span className="mt-1 block text-xs text-gray-500 dark:text-gray-400">Riders are assigned once their valid ID is verified on Admin → Staff.</span>
                            )}
                        </label>
                        <label className="block">
                            <span className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">{kind === 'delivery' ? 'Delivery date' : 'Pickup date'}</span>
                            <input type="date" min={today} value={date} onChange={(e) => setDate(e.target.value)} className={field} />
                            {errors.scheduled_date && <span className="mt-1 block text-xs text-red-600">{errors.scheduled_date}</span>}
                        </label>
                        <div className="flex gap-2">
                            <button type="button" onClick={onClose} className="flex-1 rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 dark:border-gray-600 dark:text-gray-200">
                                Cancel
                            </button>
                            <button
                                type="button"
                                onClick={submit}
                                disabled={busy || !riderId || !date}
                                className="flex-1 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                            >
                                {busy ? 'Assigning…' : 'Assign'}
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </div>,
        document.body,
    );
}
