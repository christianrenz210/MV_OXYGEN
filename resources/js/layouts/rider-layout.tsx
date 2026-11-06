import { AppContent } from '@/components/app-content';
import { AppShell } from '@/components/app-shell';
import { AppSidebarHeader } from '@/components/app-sidebar-header';
import { RiderSidebar } from '@/components/rider-sidebar';
import { WelcomeModal } from '@/components/welcome-modal';
import { usePage } from '@inertiajs/react';
import { ReactNode, useEffect } from 'react';
import { showAlert } from '@/lib/toast';

interface RiderLayoutProps {
    children: ReactNode;
}

/** The rider's pages, in the same shell as the admin's: full-height sidebar and the shared top bar. */
export default function RiderLayout({ children }: RiderLayoutProps) {
    // Start, delivered, failed… every rider action answers with a flash message.
    const flash = usePage<{ flash?: { success?: string | null; error?: string | null } }>().props.flash;
    useEffect(() => {
        if (flash?.success) showAlert('Done', flash.success, 'success');
        if (flash?.error) showAlert('Could not continue', flash.error, 'error');
    }, [flash?.success, flash?.error]);

    return (
        <AppShell variant="sidebar">
            <RiderSidebar />
            <AppContent variant="sidebar">
                <AppSidebarHeader />
                <div className="min-w-0 flex-1 overflow-x-hidden bg-gray-50/60 p-3 sm:p-6 dark:bg-transparent">{children}</div>
            </AppContent>
            <WelcomeModal />
        </AppShell>
    );
}
