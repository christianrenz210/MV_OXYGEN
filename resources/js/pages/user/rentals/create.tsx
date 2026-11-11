import AppLayout from '@/layouts/app-layout';
import { type BreadcrumbItem } from '@/types';
import { Head, Link, router } from '@inertiajs/react';
import { ArrowLeft, MapPin } from 'lucide-react';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { alertDefaults } from '@/lib/toast';
import { RentalRequestForm, type RentalFormPricing, type RentalFormProfile, type TankOption } from '@/components/rentals/rental-request-form';
import { useEffect, useState } from 'react';
import Swal from 'sweetalert2';

interface Props {
    breadcrumbs?: BreadcrumbItem[];
    tankTypes?: TankOption[];
    /** Chosen with "Rent Now" on the home page. */
    selectedTank?: string | null;
    profile: RentalFormProfile;
    pricing: RentalFormPricing;
    today: string;
    flash?: { success?: string; error?: string; new_request_id?: number; new_tracking_number?: string };
}

export default function RentalRequestCreate({
    breadcrumbs = [{ title: 'Dashboard', href: '/user/dashboard' }],
    tankTypes = [],
    selectedTank = null,
    profile,
    pricing,
    today,
    flash,
}: Props) {
    const [showSuccess, setShowSuccess] = useState(false);

    useEffect(() => {
        if (flash?.success) setShowSuccess(true);
    }, [flash]);

    useEffect(() => {
        if (!showSuccess) return;
        const requestId = flash?.new_request_id;

        // Built as elements so the tracking number stays plain text.
        const body = document.createElement('div');
        const lead = body.appendChild(document.createElement('p'));
        lead.textContent = flash?.new_tracking_number
            ? `Your rental request #${flash.new_tracking_number} has been submitted.`
            : 'Your rental request has been submitted successfully.';
        const next = body.appendChild(document.createElement('div'));
        next.className = 'app-alert-note';
        next.appendChild(document.createElement('strong')).textContent = 'What happens next';
        next.appendChild(document.createElement('p')).textContent =
            "Our team will review and confirm your rental request shortly. You'll be notified as it moves through Confirmed → Preparing → Out for Delivery.";

        Swal.fire({
            ...alertDefaults,
            icon: 'success',
            title: 'Rental Request Placed!',
            html: body,
            showDenyButton: true,
            reverseButtons: true,
            denyButtonText: 'View My Rentals',
            confirmButtonText: requestId ? 'Track Rental' : 'Close',
        }).then((result) => {
            setShowSuccess(false);
            if (result.isDenied) router.visit('/user/rentals');
            else if (result.isConfirmed && requestId) router.visit(`/user/rentals/${requestId}`);
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [showSuccess]);

    return (
        <AppLayout>
            <Head title="Request a Rental" />
            <div className="min-h-screen bg-gray-50 dark:bg-gray-900 p-3 sm:p-4 w-full">
                <div className="flex items-center space-x-2 text-sm text-muted-foreground mb-3">
                    <Breadcrumbs breadcrumbs={breadcrumbs} />
                </div>

                <div className="mb-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                    <div>
                        <h1 className="text-2xl sm:text-3xl font-bold text-gray-800 dark:text-gray-100 mb-1">Request a Rental</h1>
                        <p className="text-sm text-gray-600 dark:text-gray-400">Fill in the details below to request an oxygen tank rental.</p>
                    </div>
                    <Link href="/user/dashboard" className="flex items-center text-gray-600 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200">
                        <ArrowLeft className="w-4 h-4 mr-2" />
                        Back to Dashboard
                    </Link>
                </div>

                {/* No default address yet: it is set in Settings before a rental can be requested. */}
                {profile.saved_address ? (
                    <RentalRequestForm
                        tankTypes={tankTypes}
                        initialTank={selectedTank}
                        profile={profile}
                        pricing={pricing}
                        today={today}
                        onSubmitted={() => setShowSuccess(true)}
                    />
                ) : (
                    <div role="alert" className="mx-auto max-w-xl rounded-xl border border-amber-200 bg-amber-50 p-6 text-center dark:border-amber-800 dark:bg-amber-900/20">
                        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 dark:bg-amber-900/40">
                            <MapPin className="h-6 w-6 text-amber-600 dark:text-amber-300" />
                        </div>
                        <p className="font-semibold text-gray-900 dark:text-gray-100">Set your default address first</p>
                        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
                            You need a default address on your profile before you can request a rental.
                        </p>
                        <Link href="/user/settings" className="mt-4 inline-block rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700">
                            Go to Settings
                        </Link>
                    </div>
                )}

            </div>
        </AppLayout>
    );
}
