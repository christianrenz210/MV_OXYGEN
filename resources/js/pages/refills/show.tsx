import { Breadcrumbs } from '@/components/breadcrumbs';
import { peso, refillStatusLabel, refillStatusStyle, shortDate } from '@/components/refills/refill-status';
import { PaymentDetailsCard, type BillingSummary, type PaymentDetails } from '@/components/rentals/payment-details-card';
import { type Collection } from '@/components/rentals/approve-request-modal';
import AppLayout from '@/layouts/app-layout';
import { type BreadcrumbItem } from '@/types';
import { Head, Link } from '@inertiajs/react';
import { ArrowLeft, ExternalLink, MapPin, Package, Phone, Truck, User } from 'lucide-react';
import { type ReactNode, useState } from 'react';

interface Refill extends PaymentDetails {
    id: number;
    tracking_number: string | null;
    status: string;
    fulfillment_method: 'delivery' | 'pickup' | null;
    address: string | null;
    recipient_name: string | null;
    contact_number: string | null;
    purpose: string | null;
    rental_charge: string | number | null;
    estimated_total: string | number | null;
    admin_notes: string | null;
    rejected_reason: string | null;
    created_at: string;
    customer: { id: number; name: string; email?: string | null; contact_number?: string | null } | null;
}

interface Props {
    refill: Refill;
    tank: { tank_id: string | null; tank_type: string; tank_size: string | null; image: string | null };
    sourceRental: { id: number; request_id: number; tracking_number: string | null; start_date: string | null; end_date: string | null; status: string } | null;
    task: { type: string; status: string; rider: string | null } | null;
    billing: BillingSummary;
    collection: Collection;
}

const card = 'rounded-xl bg-white p-5 shadow sm:p-6 dark:bg-gray-800';

function Row({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="flex justify-between gap-4 py-2 text-sm">
            <dt className="text-gray-500 dark:text-gray-400">{label}</dt>
            <dd className="text-right font-medium break-words text-gray-900 dark:text-gray-100">{children}</dd>
        </div>
    );
}

/** One refill request, read only. Its actions are on the Rentals page of the same request. */
export default function RefillShow({ refill, tank, sourceRental, task, billing, collection }: Props) {
    const delivery = refill.fulfillment_method === 'delivery';
    const [imageFailed, setImageFailed] = useState(false);
    const breadcrumbs: BreadcrumbItem[] = [
        { title: 'Refills', href: '/refills' },
        { title: refill.tracking_number ?? `#${refill.id}`, href: `/refills/${refill.id}` },
    ];

    return (
        <AppLayout>
            <Head title={`Refill ${refill.tracking_number ?? refill.id} - MV Oxygen Trading`} />

            <div className="space-y-6 p-4 sm:p-6">
                <div className="flex items-center space-x-2 text-sm text-muted-foreground">
                    <Breadcrumbs breadcrumbs={breadcrumbs} />
                </div>

                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                        <Link href="/refills" className="mb-2 inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200">
                            <ArrowLeft className="h-4 w-4" /> Back to Refills
                        </Link>
                        <div className="flex flex-wrap items-center gap-3">
                            <h1 className="text-2xl font-bold text-gray-900 sm:text-3xl dark:text-gray-100">Refill Details</h1>
                            <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${refillStatusStyle(refill.status)}`}>{refillStatusLabel(refill.status)}</span>
                        </div>
                        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                            <span className="font-mono">{refill.tracking_number}</span> · requested {shortDate(refill.created_at)}
                        </p>
                    </div>
                    <Link
                        href={`/rentals/${refill.id}`}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 sm:w-auto dark:bg-blue-500 dark:hover:bg-blue-600"
                    >
                        {refill.status === 'pending' ? 'Review in Rentals' : 'Manage in Rentals'}
                        <ExternalLink className="h-4 w-4" />
                    </Link>
                </div>

                {refill.status === 'rejected' && refill.rejected_reason && (
                    <p className="rounded-lg bg-red-50 p-4 text-sm text-red-800 dark:bg-red-900/30 dark:text-red-200">Declined: {refill.rejected_reason}</p>
                )}

                <div className="grid gap-6 lg:grid-cols-3">
                    <div className="space-y-6 lg:col-span-2">
                        {/* Tank to refill */}
                        <section className={card}>
                            <h2 className="mb-4 flex items-center gap-2 text-lg font-bold text-gray-800 dark:text-gray-100">
                                <Package className="h-5 w-5" /> Tank to Refill
                            </h2>
                            <div className="flex gap-4">
                                <div className="flex h-24 w-20 flex-none items-center justify-center overflow-hidden rounded-xl bg-gray-100 dark:bg-[#1C2D72]">
                                    {tank.image && !imageFailed ? (
                                        <img src={tank.image} alt="" className="h-full w-full object-contain" onError={() => setImageFailed(true)} />
                                    ) : (
                                        <Package className="h-8 w-8 text-gray-400" aria-hidden="true" />
                                    )}
                                </div>
                                <dl className="min-w-0 flex-1 divide-y divide-gray-100 dark:divide-gray-700">
                                    <Row label="Tank type">{tank.tank_type}</Row>
                                    <Row label="Tank ID">
                                        <span className="font-mono">{tank.tank_id ?? '—'}</span>
                                    </Row>
                                    {tank.tank_size && <Row label="Size">{tank.tank_size}</Row>}
                                    <Row label="Refill (content)">{peso(refill.rental_charge ?? refill.estimated_total)}</Row>
                                </dl>
                            </div>
                        </section>

                        {/* Delivery or pickup */}
                        <section className={card}>
                            <h2 className="mb-4 flex items-center gap-2 text-lg font-bold text-gray-800 dark:text-gray-100">
                                {delivery ? <Truck className="h-5 w-5" /> : <MapPin className="h-5 w-5" />} {delivery ? 'Delivery' : 'Store Pickup'}
                            </h2>
                            <dl className="divide-y divide-gray-100 dark:divide-gray-700">
                                <Row label="Method">{delivery ? 'Deliver to customer' : 'Customer picks up at the store'}</Row>
                                {delivery && <Row label="Address">{refill.address ?? '—'}</Row>}
                                <Row label="Recipient">{refill.recipient_name ?? '—'}</Row>
                                <Row label="Contact">{refill.contact_number ?? '—'}</Row>
                                {refill.purpose && <Row label="Purpose">{refill.purpose}</Row>}
                                {task && (
                                    <Row label="Rider">
                                        {task.rider ?? 'Not assigned'} <span className="text-gray-500 dark:text-gray-400">· {task.status.replaceAll('_', ' ')}</span>
                                    </Row>
                                )}
                            </dl>
                        </section>

                        <PaymentDetailsCard payment={refill} billing={billing} audience="staff" />
                    </div>

                    <div className="space-y-6">
                        {/* Customer */}
                        <section className={card}>
                            <h2 className="mb-4 flex items-center gap-2 text-lg font-bold text-gray-800 dark:text-gray-100">
                                <User className="h-5 w-5" /> Customer
                            </h2>
                            <p className="font-semibold text-gray-900 dark:text-gray-100">{refill.customer?.name ?? 'Unknown customer'}</p>
                            {refill.customer?.email && <p className="text-sm text-gray-500 dark:text-gray-400">{refill.customer.email}</p>}
                            {refill.customer?.contact_number && (
                                <p className="mt-1 flex items-center gap-1.5 text-sm text-gray-600 dark:text-gray-300">
                                    <Phone className="h-3.5 w-3.5" /> {refill.customer.contact_number}
                                </p>
                            )}
                        </section>

                        {/* The rental the tank belongs to */}
                        {sourceRental && (
                            <section className={card}>
                                <h2 className="mb-2 text-lg font-bold text-gray-800 dark:text-gray-100">Active Rental</h2>
                                <dl className="divide-y divide-gray-100 dark:divide-gray-700">
                                    <Row label="Tracking No.">
                                        <span className="font-mono">{sourceRental.tracking_number ?? `#${sourceRental.request_id}`}</span>
                                    </Row>
                                    <Row label="Period">
                                        {shortDate(sourceRental.start_date)} – {shortDate(sourceRental.end_date)}
                                    </Row>
                                </dl>
                                <Link
                                    href={`/rentals/${sourceRental.request_id}`}
                                    className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-blue-600 hover:underline dark:text-blue-400"
                                >
                                    Open rental <ExternalLink className="h-3.5 w-3.5" />
                                </Link>
                            </section>
                        )}

                        {/* What changes hands */}
                        <section className={card}>
                            <h2 className="mb-2 text-lg font-bold text-gray-800 dark:text-gray-100">To Collect</h2>
                            <p className="text-sm text-gray-600 dark:text-gray-300">
                                {collection.method === 'gcash' ? (
                                    'Paid via GCash, nothing to collect.'
                                ) : (
                                    <>
                                        Collect <span className="font-bold text-gray-900 dark:text-gray-100">{peso(collection.collect)}</span> cash{' '}
                                        {delivery ? 'on delivery' : 'at the counter'}
                                        {collection.cash_amount !== null && (
                                            <>
                                                {' '}
                                                · customer gives {peso(collection.cash_amount)} · change {peso(collection.change)}
                                            </>
                                        )}
                                    </>
                                )}
                            </p>
                        </section>

                        {refill.admin_notes && (
                            <section className={card}>
                                <h2 className="mb-2 text-lg font-bold text-gray-800 dark:text-gray-100">Notes</h2>
                                <p className="text-sm whitespace-pre-line text-gray-600 dark:text-gray-300">{refill.admin_notes}</p>
                            </section>
                        )}
                    </div>
                </div>
            </div>
        </AppLayout>
    );
}
