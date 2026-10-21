import { router } from '@inertiajs/react';
import { AlertTriangle, Calendar, Camera, CheckCircle2, MapPin, Navigation, Package, Phone, Play, StickyNote, User, X } from 'lucide-react';
import { lazy, Suspense, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { TaskStatusBadge, TaskTypeBadge } from './task-badges';
import { type RiderTask } from './types';

// Loaded only when a map is opened.
const RouteMap = lazy(() => import('./route-map'));

/**
 * Assigned Task Details — what the rider needs for one trip, all read-only and
 * filled in from the rental: service type, recipient, tank type, contact,
 * full address, schedule, Tank IDs and notes. Replaces the old New Rental
 * Request form: there is nothing for the rider to type except proof of
 * delivery or the reason a trip failed.
 */
export function TaskDetails({ task, failReasons, onClose }: { task: RiderTask | null; failReasons: string[]; onClose?: () => void }) {
    const [proofOpen, setProofOpen] = useState(false);
    const [failOpen, setFailOpen] = useState(false);
    const [mapOpen, setMapOpen] = useState(false);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        setProofOpen(false);
        setFailOpen(false);
    }, [task?.id]);

    if (!task) {
        return (
            <div className="flex h-full min-h-[280px] flex-col items-center justify-center gap-2 p-8 text-center text-sm text-gray-500 dark:text-gray-400">
                <Package className="h-10 w-10 text-gray-300 dark:text-gray-600" />
                Select a task to see its details.
            </div>
        );
    }

    const isDelivery = task.type === 'delivery';
    const open = task.status === 'assigned' || task.status === 'in_progress';

    const start = () => {
        setBusy(true);
        router.post(`/rider/tasks/${task.id}/start`, {}, { preserveScroll: true, onFinish: () => setBusy(false) });
    };

    return (
        <div className="flex flex-col">
            <div className="flex items-start justify-between gap-3 border-b border-gray-100 px-5 py-4 dark:border-gray-700">
                <div>
                    <p className="text-xs font-semibold tracking-wide text-gray-500 uppercase dark:text-gray-400">Task Details</p>
                    <h3 className="mt-1 text-lg font-bold text-gray-900 dark:text-gray-100">{task.code}</h3>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                        Rental No. {task.rental_no}
                        {task.tracking_number ? ` · ${task.tracking_number}` : ''}
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <TaskStatusBadge status={task.status} />
                    {onClose && (
                        <button type="button" onClick={onClose} aria-label="Close" className="rounded p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200">
                            <X className="h-5 w-5" />
                        </button>
                    )}
                </div>
            </div>

            <div className="space-y-4 px-5 py-4 text-sm">
                <Row icon={<Package className="h-4 w-4" />} label="Service Type">
                    <TaskTypeBadge type={task.type} />
                </Row>

                <Row icon={<User className="h-4 w-4" />} label="Customer / Recipient">
                    <div className="flex items-start justify-between gap-2">
                        <div>
                            <p className="font-medium text-gray-900 dark:text-gray-100">{task.recipient ?? '—'}</p>
                            {task.recipient && task.customer_name && task.recipient !== task.customer_name && (
                                <p className="text-xs text-gray-500">for {task.customer_name}</p>
                            )}
                            <p className="text-gray-600 dark:text-gray-300">{task.contact ?? 'No contact number'}</p>
                        </div>
                        {task.contact && (
                            <a
                                href={`tel:${task.contact}`}
                                className="inline-flex items-center gap-1 rounded-lg border border-blue-200 px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 dark:border-blue-800 dark:text-blue-300 dark:hover:bg-blue-900/30"
                            >
                                <Phone className="h-3.5 w-3.5" /> Call
                            </a>
                        )}
                    </div>
                </Row>

                <Row icon={<MapPin className="h-4 w-4" />} label={isDelivery ? 'Delivery Address' : 'Pickup Address'}>
                    <div className="flex items-start justify-between gap-2">
                        <p className="text-gray-800 dark:text-gray-100">{task.address ?? 'No address on file'}</p>
                        {task.address && (
                            <button
                                type="button"
                                onClick={() => setMapOpen(true)}
                                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-blue-200 px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 dark:border-blue-800 dark:text-blue-300 dark:hover:bg-blue-900/30"
                            >
                                <Navigation className="h-3.5 w-3.5" /> Show on Map
                            </button>
                        )}
                    </div>
                </Row>

                <Row icon={<Calendar className="h-4 w-4" />} label="Schedule">
                    <p className={task.overdue ? 'font-medium text-red-600 dark:text-red-400' : 'text-gray-800 dark:text-gray-100'}>
                        {task.scheduled_label}
                        {task.overdue ? ' · overdue' : ''}
                    </p>
                    {task.started_at && <p className="text-xs text-gray-500">Started {task.started_at}</p>}
                </Row>

                <Row icon={<Package className="h-4 w-4" />} label={isDelivery ? 'Assigned Tanks' : 'Tanks to Collect'}>
                    <div className="overflow-hidden rounded-lg border border-gray-100 dark:border-gray-700">
                        <table className="w-full text-xs">
                            <thead className="bg-gray-50 text-gray-500 dark:bg-gray-900/40 dark:text-gray-400">
                                <tr>
                                    <th className="px-3 py-1.5 text-left font-medium">Tank ID</th>
                                    <th className="px-3 py-1.5 text-left font-medium">Tank Type</th>
                                    <th className="px-3 py-1.5 text-right font-medium">Qty</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr className="text-gray-800 dark:text-gray-100">
                                    <td className="px-3 py-2 font-mono">{task.tank_ids.length ? task.tank_ids.join(', ') : '—'}</td>
                                    <td className="px-3 py-2">{task.tank_type}</td>
                                    <td className="px-3 py-2 text-right">{task.quantity}</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </Row>

                {task.notes && (
                    <Row icon={<StickyNote className="h-4 w-4" />} label={isDelivery ? 'Delivery Notes' : 'Notes'}>
                        <p className="rounded-lg bg-gray-50 px-3 py-2 text-gray-700 dark:bg-gray-900/40 dark:text-gray-200">{task.notes}</p>
                    </Row>
                )}

                {task.status === 'completed' && (
                    <Row icon={<CheckCircle2 className="h-4 w-4" />} label={isDelivery ? 'Proof of Delivery' : 'Proof of Pickup'}>
                        <p className="text-gray-800 dark:text-gray-100">
                            {isDelivery ? 'Received by' : 'Handed over by'} <strong>{task.pod_signed_by}</strong> · {task.completed_at}
                        </p>
                        {task.pod_notes && <p className="text-gray-600 dark:text-gray-300">{task.pod_notes}</p>}
                        {task.pod_photo_url && <img src={task.pod_photo_url} alt="Proof" className="mt-2 h-24 rounded-lg border object-cover" />}
                    </Row>
                )}

                {task.status === 'failed' && (
                    <Row icon={<AlertTriangle className="h-4 w-4" />} label="Failed">
                        <p className="font-medium text-red-700 dark:text-red-300">{task.failed_reason}</p>
                        {task.failed_note && <p className="text-gray-600 dark:text-gray-300">{task.failed_note}</p>}
                        <p className="text-xs text-gray-500">{task.failed_at} · the admin will reschedule it</p>
                    </Row>
                )}
            </div>

            {open && (
                <div className="flex flex-col gap-2 border-t border-gray-100 px-5 py-4 sm:flex-row dark:border-gray-700">
                    <button
                        type="button"
                        onClick={() => setFailOpen(true)}
                        disabled={busy}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-red-200 whitespace-nowrap px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-50 dark:border-red-800 dark:text-red-300 dark:hover:bg-red-900/30"
                    >
                        <X className="h-4 w-4" /> Mark as Failed
                    </button>
                    {task.status === 'assigned' ? (
                        <button
                            type="button"
                            onClick={start}
                            disabled={busy}
                            className="inline-flex flex-1 items-center whitespace-nowrap justify-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
                        >
                            <Play className="h-4 w-4" /> {isDelivery ? 'Start Delivery' : 'Start Pickup'}
                        </button>
                    ) : (
                        <button
                            type="button"
                            onClick={() => setProofOpen(true)}
                            disabled={busy}
                            className="inline-flex flex-1 items-center whitespace-nowrap justify-center gap-1.5 rounded-lg bg-green-600 px-3 py-2 text-sm font-semibold text-white shadow-sm hover:bg-green-700 disabled:opacity-50"
                        >
                            <CheckCircle2 className="h-4 w-4" /> {isDelivery ? 'Mark as Delivered' : 'Mark Picked Up'}
                        </button>
                    )}
                </div>
            )}

            {proofOpen && <ProofModal task={task} onClose={() => setProofOpen(false)} />}
            {mapOpen && <MapModal task={task} onClose={() => setMapOpen(false)} />}
            {failOpen && <FailModal task={task} reasons={failReasons} onClose={() => setFailOpen(false)} />}
        </div>
    );
}

/** A large map inside the app: the customer's pin and the road route from where the rider is. */
function MapModal({ task, onClose }: { task: RiderTask; onClose: () => void }) {
    const pinned = task.lat !== null && task.lng !== null;

    return createPortal(
        <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/50 p-2 sm:p-4" role="dialog" aria-modal="true" aria-label={`Map to ${task.recipient ?? task.code}`}>
            <div className="flex h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl dark:bg-gray-800">
                <div className="flex items-start justify-between gap-3 border-b border-gray-200 px-4 py-3 dark:border-gray-700">
                    <div className="min-w-0">
                        <p className="truncate font-semibold text-gray-900 dark:text-gray-100">
                            {task.code} · {task.recipient ?? task.customer_name}
                        </p>
                        <p className="truncate text-xs text-gray-500 dark:text-gray-400">{task.address}</p>
                    </div>
                    <button type="button" onClick={onClose} aria-label="Close map" className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300">
                        <X className="h-6 w-6" />
                    </button>
                </div>
                <div className="relative min-h-0 flex-1">
                    <Suspense fallback={<div className="flex h-full items-center justify-center text-sm text-gray-400">Loading map…</div>}>
                        <RouteMap stops={[{ ...task, sequence: task.sequence ?? 1 }]} routeTo={task} />
                    </Suspense>
                    {!pinned && (
                        <p className="absolute inset-x-3 top-3 z-[500] rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 shadow dark:bg-amber-900/80 dark:text-amber-100">
                            This address has no map pin yet, so only the area is shown. Follow the address above.
                        </p>
                    )}
                </div>
                <p className="border-t border-gray-200 px-4 py-2 text-xs text-gray-500 dark:border-gray-700 dark:text-gray-400">
                    The blue line is the road route from where you are (allow location on your phone).
                </p>
            </div>
        </div>,
        document.body,
    );
}

function Row({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
    return (
        <div className="flex gap-3">
            <span className="mt-0.5 text-gray-400 dark:text-gray-500">{icon}</span>
            <div className="min-w-0 flex-1">
                <p className="mb-1 text-xs font-medium text-gray-500 dark:text-gray-400">{label}</p>
                {children}
            </div>
        </div>
    );
}

/**
 * Rendered on document.body: the details panel is sticky, and a sticky element
 * keeps a fixed child in its own layer, so the route map further down the page
 * was painted over the dialog.
 */
function Modal({ title, icon, children, onClose }: { title: string; icon: React.ReactNode; children: React.ReactNode; onClose: () => void }) {
    return createPortal(
        <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
            <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl bg-white p-6 shadow-2xl dark:bg-gray-800">
                <div className="mb-4 flex items-start justify-between gap-3">
                    <h3 className="flex items-center gap-2 text-lg font-bold text-gray-900 dark:text-gray-100">
                        {icon}
                        {title}
                    </h3>
                    <button type="button" onClick={onClose} aria-label="Close" className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300">
                        <X className="h-5 w-5" />
                    </button>
                </div>
                {children}
            </div>
        </div>,
        document.body,
    );
}

const inputClass =
    'w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100';

function ProofModal({ task, onClose }: { task: RiderTask; onClose: () => void }) {
    const isDelivery = task.type === 'delivery';
    const [signedBy, setSignedBy] = useState(isDelivery ? (task.recipient ?? '') : '');
    const [notes, setNotes] = useState('');
    const [photo, setPhoto] = useState<File | null>(null);
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [busy, setBusy] = useState(false);

    const submit = () => {
        setBusy(true);
        const data = new FormData();
        data.append('pod_signed_by', signedBy.trim());
        if (notes.trim()) data.append('pod_notes', notes.trim());
        if (photo) data.append('pod_photo', photo);
        router.post(`/rider/tasks/${task.id}/complete`, data, {
            forceFormData: true,
            preserveScroll: true,
            onError: (e) => setErrors(e),
            onSuccess: onClose,
            onFinish: () => setBusy(false),
        });
    };

    return (
        <Modal title={isDelivery ? 'Proof of Delivery' : 'Proof of Pickup'} icon={<Camera className="h-5 w-5 text-green-600" />} onClose={onClose}>
            <p className="mb-4 text-sm text-gray-600 dark:text-gray-400">
                {task.code} · {task.quantity} × {task.tank_type}
            </p>
            <div className="space-y-4">
                <label className="block">
                    <span className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">
                        {isDelivery ? 'Received by' : 'Handed over by'} <span className="text-red-500">*</span>
                    </span>
                    <input value={signedBy} onChange={(e) => setSignedBy(e.target.value)} className={inputClass} placeholder="Full name" />
                    {errors.pod_signed_by && <span className="mt-1 block text-xs text-red-600">{errors.pod_signed_by}</span>}
                </label>
                <label className="block">
                    <span className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">
                        Photo <span className="text-gray-400">(optional)</span>
                    </span>
                    <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
                        className="block w-full text-sm text-gray-600 file:mr-3 file:rounded-lg file:border-0 file:bg-gray-100 file:px-3 file:py-2 file:text-sm file:font-medium dark:text-gray-300 dark:file:bg-gray-700 dark:file:text-gray-200"
                    />
                    {errors.pod_photo && <span className="mt-1 block text-xs text-red-600">{errors.pod_photo}</span>}
                </label>
                <label className="block">
                    <span className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">
                        Notes <span className="text-gray-400">(optional)</span>
                    </span>
                    <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} className={inputClass} />
                </label>
                <div className="flex flex-col-reverse gap-2 sm:flex-row">
                    <button type="button" onClick={onClose} className="flex-1 rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 dark:border-gray-600 dark:text-gray-200">
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={submit}
                        disabled={busy || !signedBy.trim()}
                        className="flex-1 rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-50"
                    >
                        {busy ? 'Saving…' : isDelivery ? 'Confirm Delivery' : 'Confirm Pickup'}
                    </button>
                </div>
            </div>
        </Modal>
    );
}

function FailModal({ task, reasons, onClose }: { task: RiderTask; reasons: string[]; onClose: () => void }) {
    const [reason, setReason] = useState('');
    const [note, setNote] = useState('');
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [busy, setBusy] = useState(false);

    const submit = () => {
        setBusy(true);
        router.post(
            `/rider/tasks/${task.id}/fail`,
            { reason, note },
            { preserveScroll: true, onError: (e) => setErrors(e), onSuccess: onClose, onFinish: () => setBusy(false) },
        );
    };

    return (
        <Modal title={task.type === 'delivery' ? 'Delivery Failed' : 'Pickup Failed'} icon={<AlertTriangle className="h-5 w-5 text-red-600" />} onClose={onClose}>
            <p className="mb-4 text-sm text-gray-600 dark:text-gray-400">
                {task.code} goes back to the admin to reschedule or reassign.
                {task.type === 'delivery' && task.status === 'in_progress' ? ' Bring the tanks back; they stay reserved for this rental.' : ''}
            </p>
            <div className="space-y-4">
                <fieldset>
                    <legend className="mb-2 text-sm font-medium text-gray-700 dark:text-gray-300">
                        Reason <span className="text-red-500">*</span>
                    </legend>
                    <div className="space-y-1.5">
                        {reasons.map((r) => (
                            <label key={r} className="flex items-center gap-2 text-sm text-gray-800 dark:text-gray-100">
                                <input type="radio" name="reason" value={r} checked={reason === r} onChange={() => setReason(r)} />
                                {r}
                            </label>
                        ))}
                    </div>
                    {errors.reason && <span className="mt-1 block text-xs text-red-600">{errors.reason}</span>}
                </fieldset>
                <label className="block">
                    <span className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">
                        Note {reason === 'Other' ? <span className="text-red-500">*</span> : <span className="text-gray-400">(optional)</span>}
                    </span>
                    <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} className={inputClass} />
                    {errors.note && <span className="mt-1 block text-xs text-red-600">{errors.note}</span>}
                </label>
                <div className="flex flex-col-reverse gap-2 sm:flex-row">
                    <button type="button" onClick={onClose} className="flex-1 rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 dark:border-gray-600 dark:text-gray-200">
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={submit}
                        disabled={busy || !reason || (reason === 'Other' && !note.trim())}
                        className="flex-1 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                    >
                        {busy ? 'Saving…' : 'Mark as Failed'}
                    </button>
                </div>
            </div>
        </Modal>
    );
}
