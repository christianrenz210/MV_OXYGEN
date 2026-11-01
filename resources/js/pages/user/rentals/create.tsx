import AppLayout from '@/layouts/app-layout';
import { type BreadcrumbItem } from '@/types';
import { Head, Link } from '@inertiajs/react';
import { ArrowLeft, CheckCircle, MapPin } from 'lucide-react';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { RentalRequestForm, type RentalFormPricing, type RentalFormProfile, type TankOption, type TankSizeOption } from '@/components/rentals/rental-request-form';
import { useEffect, useState } from 'react';

interface Props {
    breadcrumbs?: BreadcrumbItem[];
    tankTypes?: TankOption[];
    tankSizes?: TankSizeOption[];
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
    tankSizes = [],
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

    return (
        <AppLayout>
            <Head title="Request a Rental" />
            <div className="min-h-screen bg-gray-50 dark:bg-gray-900 p-4 sm:p-6 w-full">
                <div className="flex items-center space-x-2 text-sm text-muted-foreground mb-6">
                    <Breadcrumbs breadcrumbs={breadcrumbs} />
                </div>

                <div className="mb-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                    <div>
                        <h1 className="text-3xl font-bold text-gray-800 dark:text-gray-100 mb-2">Request a Rental</h1>
                        <p className="text-gray-600 dark:text-gray-400">Fill in the details below to request an oxygen tank rental.</p>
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
                        tankSizes={tankSizes}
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

                <Dialog open={showSuccess} onOpenChange={setShowSuccess}>
                    <DialogContent>
                        <DialogHeader>
                            <div className="flex flex-col items-center text-center">
                                <div className="w-16 h-16 bg-green-100 dark:bg-green-900/40 rounded-full flex items-center justify-center mb-4">
                                    <CheckCircle className="w-8 h-8 text-green-600 dark:text-green-300" />
                                </div>
                                <DialogTitle className="text-2xl">Rental Request Placed!</DialogTitle>
                                <DialogDescription className="text-base mt-2">
                                    {flash?.new_tracking_number ? (
                                        <>Your rental request <span className="font-semibold text-gray-800 dark:text-gray-100">#{flash.new_tracking_number}</span> has been submitted.</>
                                    ) : (
                                        'Your rental request has been submitted successfully.'
                                    )}
                                </DialogDescription>
                            </div>
                        </DialogHeader>
                        <div className="mt-2 rounded-lg border border-blue-100 bg-blue-50 p-4 text-sm text-blue-800 dark:bg-blue-900/20 dark:border-blue-800 dark:text-blue-300">
                            <p className="font-semibold">What happens next</p>
                            <p className="mt-1">Our team will review and confirm your rental request shortly. You'll be notified as it moves through Confirmed → Preparing → Out for Delivery.</p>
                        </div>
                        <div className="flex flex-col-reverse sm:flex-row gap-3 mt-6">
                            <Link href="/user/rentals" className="w-full sm:w-auto text-center px-6 py-3 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700">
                                View My Rentals
                            </Link>
                            {flash?.new_request_id ? (
                                <Link href={`/user/rentals/${flash.new_request_id}`} className="w-full sm:w-auto text-center px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700">
                                    Track Rental
                                </Link>
                            ) : (
                                <button onClick={() => setShowSuccess(false)} className="w-full sm:w-auto px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700">
                                    Close
                                </button>
                            )}
                        </div>
                    </DialogContent>
                </Dialog>
            </div>
        </AppLayout>
    );
}
