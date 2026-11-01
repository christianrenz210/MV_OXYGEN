import AppLayout from '@/layouts/app-layout';
import { type BreadcrumbItem } from '@/types';
import { Head, Link } from '@inertiajs/react';
import { ArrowLeft } from 'lucide-react';
import { Breadcrumbs } from '@/components/breadcrumbs';
import {
    RentalRequestForm,
    type TankSizeOption,
    type EditableRequest,
    type RentalFormPricing,
    type RentalFormProfile,
    type TankOption,
} from '@/components/rentals/rental-request-form';

interface Props {
    breadcrumbs: BreadcrumbItem[];
    rentalRequest: EditableRequest;
    tankTypes?: TankOption[];
    tankSizes?: TankSizeOption[];
    profile: RentalFormProfile;
    pricing: RentalFormPricing;
    today: string;
}

/** Edit a request still awaiting review; saving returns to the request page. */
export default function RentalRequestEdit({ breadcrumbs, rentalRequest, tankTypes = [], tankSizes = [], profile, pricing, today }: Props) {
    return (
        <AppLayout>
            <Head title={`Edit Rental Request #${rentalRequest.id}`} />
            <div className="min-h-screen bg-gray-50 dark:bg-gray-900 p-4 sm:p-6 w-full">
                <div className="flex items-center space-x-2 text-sm text-muted-foreground mb-6">
                    <Breadcrumbs breadcrumbs={breadcrumbs} />
                </div>

                <div className="mb-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                    <div>
                        <h1 className="text-3xl font-bold text-gray-800 dark:text-gray-100 mb-2">Edit Rental Request</h1>
                        <p className="text-gray-600 dark:text-gray-400">You can change a request until our team reviews it.</p>
                    </div>
                    <Link href={`/user/rentals/${rentalRequest.id}`} className="flex items-center text-gray-600 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200">
                        <ArrowLeft className="w-4 h-4 mr-2" />
                        Back to Request
                    </Link>
                </div>

                <RentalRequestForm tankTypes={tankTypes} tankSizes={tankSizes} profile={profile} pricing={pricing} today={today} request={rentalRequest} />
            </div>
        </AppLayout>
    );
}
